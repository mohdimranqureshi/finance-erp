import { useCallback, useEffect, useState } from 'react';
import { Alert, App, Button, Col, Empty, Input, Popconfirm, Row, Select, Space, Table, Tag, Typography, Upload } from 'antd';
import { DeleteOutlined, MailOutlined, UploadOutlined } from '@ant-design/icons';
import { api, money } from '../api';
import { Panel, Stat } from '../ui';
import type { Shell } from '../types';

type ImportRow = { id: number; returnPeriod: string; lineCount: number; skippedDocuments: number; importedAt: string };
type Summary = ImportRow & {
  counts: Record<string, number>; itcMatched: number; itcAtRisk: number; itcNotRecordedInBooks: number;
  itcToReverse: number; openExceptions: number;
};
type Item = {
  id: number; status: string; reasons: string; resolution?: string | null; resolutionNote?: string | null;
  docType?: string | null; supplierName?: string | null; supplierGstin?: string | null; portalNumber?: string | null;
  portalTax?: number | null; billInvoiceNumber?: string | null; billTax?: number | null; noteNumber?: string | null;
  noteTax?: number | null; vendorName?: string | null;
};
type FollowUp = { vendorId: number; vendorName: string; gstin: string; email?: string | null; documents: number; itcAtRisk: number; documentNumbers: string };
type Email = { to?: string | null; subject: string; body: string; generatedBy: string };
type Proposal = { id: number; blockers: { code: string; message: string }[]; warnings: { code: string; message: string }[] };

const STATUS_LABEL: Record<string, string> = {
  MATCHED: 'Matched', MISMATCH: 'Mismatch', MISSING_IN_BOOKS: 'In 2B, not in books', MISSING_IN_2B: 'In books, not in 2B',
  ITC_NOT_AVAILABLE: 'ITC not available', REVERSE_CHARGE: 'Reverse charge', AMENDMENT_REVIEW: 'Amendment',
};
const FILTERS = ['', 'MISMATCH', 'MISSING_IN_BOOKS', 'MISSING_IN_2B', 'ITC_NOT_AVAILABLE', 'AMENDMENT_REVIEW', 'MATCHED'];
const periodLabel = (p: string) => `${p.slice(0, 2)}/${p.slice(2)}`;

export default function Gstr2bView({ companyId, shell }: { companyId: number | ''; shell: Shell }) {
  const { modal } = App.useApp();
  const [imports, setImports] = useState<ImportRow[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [filter, setFilter] = useState('');
  const [email, setEmail] = useState<Email | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const base = `/api/v1/companies/${companyId}/gstr2b`;

  const loadImports = useCallback(async () => {
    if (companyId === '') return;
    const rows = await api<ImportRow[]>(`${base}/imports`);
    setImports(rows);
    setSelectedId(prev => (prev && rows.some(r => r.id === prev) ? prev : rows[0]?.id ?? null));
  }, [base, companyId]);

  const loadDetail = useCallback(async (id: number, status: string) => {
    const [s, i, f] = await Promise.all([
      api<Summary>(`${base}/imports/${id}`),
      api<Item[]>(`${base}/imports/${id}/items${status ? `?status=${status}` : ''}`),
      api<FollowUp[]>(`${base}/imports/${id}/vendor-follow-ups`),
    ]);
    setSummary(s); setItems(i); setFollowUps(f);
  }, [base]);

  useEffect(() => { loadImports().catch(e => shell.notify(e.message)); }, [loadImports]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (selectedId === null) { setSummary(null); setItems([]); setFollowUps([]); return; }
    loadDetail(selectedId, filter).catch(e => shell.notify(e.message));
  }, [selectedId, filter, loadDetail]); // eslint-disable-line react-hooks/exhaustive-deps

  const upload = (file: File | undefined) => file && shell.run(async () => {
    if (file.size > 20 * 1024 * 1024) throw Error('That file is too large for a GSTR-2B JSON.');
    let json: unknown;
    try { json = JSON.parse(await file.text()); } catch { throw Error('That file is not valid JSON. Download the GSTR-2B JSON from the GST portal.'); }
    const created = await api<Summary>(`${base}/imports`, { method: 'POST', body: JSON.stringify(json) });
    await loadImports(); setSelectedId(created.id);
    shell.notify(`Imported GSTR-2B for ${periodLabel(created.returnPeriod)} and reconciled it with your purchase bills.`);
  });

  const rerun = () => shell.run(async () => {
    if (selectedId === null) return;
    await api(`${base}/imports/${selectedId}/reconcile`, { method: 'POST' });
    await loadDetail(selectedId, filter);
    shell.notify('Reconciled again with the latest bills. Your resolutions were kept.');
  });

  const remove = () => shell.run(async () => {
    if (selectedId === null) return;
    await api(`${base}/imports/${selectedId}`, { method: 'DELETE' });
    await loadImports();
  });

  const resolve = (item: Item, resolution: string, note?: string) => shell.run(async () => {
    await api(`${base}/items/${item.id}/resolve`, { method: 'POST', body: JSON.stringify({ resolution, note }) });
    if (selectedId !== null) await loadDetail(selectedId, filter);
  });

  const ignore = (item: Item) => {
    let note = '';
    modal.confirm({
      title: 'Why is this ignored? (optional)',
      content: <Input autoFocus onChange={e => { note = e.target.value; }} />,
      okText: 'Ignore',
      onOk: () => resolve(item, 'IGNORED', note),
    });
  };

  const draftBill = (item: Item) => shell.run(async () => {
    const p = await api<Proposal>(`${base}/items/${item.id}/draft-bill`, { method: 'POST' });
    setProposal(p);
    shell.notify('Bill proposal created. Review it under AI assistant → proposals, then accept it to create a draft bill.');
  });

  const draftEmail = (f: FollowUp, ai: boolean) => shell.run(async () => {
    if (selectedId === null) return;
    setEmail(await api<Email>(`${base}/imports/${selectedId}/vendor-follow-ups/${f.vendorId}/email${ai ? '?ai=true' : ''}`, { method: 'POST' }));
  });

  if (companyId === '') return <Empty description="Select or create a company first." />;

  return <>
    <Panel title="GSTR-2B reconciliation"
      description="Upload the GSTR-2B JSON from the GST portal. It is matched to your purchase bills by supplier GSTIN and invoice number, so you can see ITC at risk before you file. Nothing is posted to the ledger."
      aside={<Tag>{imports.length} returns imported</Tag>}>
      <Space wrap>
        <Upload accept=".json,application/json" showUploadList={false} disabled={shell.busy}
          beforeUpload={file => { upload(file); return false; }}>
          <Button icon={<UploadOutlined />} disabled={shell.busy}>Upload GSTR-2B JSON</Button>
        </Upload>
        {imports.length > 0 && <Space>
          <Typography.Text>Return period</Typography.Text>
          <Select value={selectedId ?? undefined} onChange={v => setSelectedId(Number(v))} style={{ minWidth: 120 }}
            options={imports.map(i => ({ value: i.id, label: periodLabel(i.returnPeriod) }))} />
        </Space>}
        {selectedId !== null && <>
          <Button size="small" disabled={shell.busy} onClick={rerun}>Reconcile again</Button>
          <Popconfirm title="Delete this import so it can be uploaded again? Resolutions on its items are lost."
            onConfirm={remove}>
            <Button size="small" danger icon={<DeleteOutlined />} disabled={shell.busy}>Delete import</Button>
          </Popconfirm></>}
      </Space>
    </Panel>

    {summary && <>
      <Row gutter={[16, 16]} style={{ marginBlockStart: 16 }}>
        <Col xs={24} sm={12} lg={6}><Stat label="ITC matched" value={money(summary.itcMatched)} note="Claimable, backed by GSTR-2B" /></Col>
        <Col xs={24} sm={12} lg={6}><Stat label="ITC at risk" value={money(summary.itcAtRisk)} note="In your books but not (fully) in 2B" /></Col>
        <Col xs={24} sm={12} lg={6}><Stat label="Not recorded in books" value={money(summary.itcNotRecordedInBooks)} note="In 2B, no bill entered yet" /></Col>
        <Col xs={24} sm={12} lg={6}><Stat label="ITC to reverse" value={money(summary.itcToReverse)} note="Supplier credit notes you have not recorded" /></Col>
      </Row>
      <Typography.Paragraph type="secondary" style={{ marginBlockStart: 12 }}>
        {summary.openExceptions} open exception{summary.openExceptions === 1 ? '' : 's'}
        {summary.skippedDocuments > 0 && ` · ${summary.skippedDocuments} documents in sections this app does not reconcile were skipped (for example ISD and imports)`}
      </Typography.Paragraph>

      <Panel title="Exceptions" aside={<Select aria-label="Filter by status" value={filter} onChange={setFilter}
        style={{ minWidth: 200 }}
        options={FILTERS.map(f => ({ value: f, label: f ? STATUS_LABEL[f] + ` (${summary.counts[f] ?? 0})` : 'All' }))} />}>
        <Table<Item> size="small" rowKey="id" dataSource={items} pagination={{ pageSize: 10, hideOnSinglePage: true }}
          locale={{ emptyText: 'Nothing to show for this filter.' }}
          columns={[
            { title: 'Status', render: (_: unknown, i: Item) => <>
              <Tag color={i.status === 'MATCHED' ? 'green' : 'orange'}>{STATUS_LABEL[i.status] ?? i.status}</Tag>
              {i.resolution && <div><Typography.Text type="secondary">{i.resolution.replace(/_/g, ' ').toLowerCase()}</Typography.Text></div>}
            </> },
            { title: 'Supplier', render: (_: unknown, i: Item) => <>
              {i.supplierName || i.vendorName || '—'}
              <div><Typography.Text type="secondary" code>{i.supplierGstin}</Typography.Text></div>
            </> },
            { title: 'Document', render: (_: unknown, i: Item) => <Space size={4} wrap>
              <Typography.Text code>{i.portalNumber || i.billInvoiceNumber || i.noteNumber}</Typography.Text>
              {i.docType && i.docType !== 'INVOICE' && <Tag>{i.docType.replace('_', ' ').toLowerCase()}</Tag>}
            </Space> },
            { title: 'Tax: books / 2B', align: 'right',
              render: (_: unknown, i: Item) => `${money(i.billTax ?? i.noteTax ?? 0)} / ${money(i.portalTax ?? 0)}` },
            { title: 'Why', dataIndex: 'reasons', render: (v?: string) => v || '—' },
            { title: 'Action', render: (_: unknown, i: Item) => i.status !== 'MATCHED' && <Space size={4} wrap>
              {(i.status === 'MISSING_IN_BOOKS' || i.status === 'AMENDMENT_REVIEW') && i.docType !== 'CREDIT_NOTE' &&
                <Button size="small" type="primary" disabled={shell.busy} onClick={() => draftBill(i)}>Draft bill</Button>}
              <Button size="small" disabled={shell.busy} onClick={() => resolve(i, 'ACCEPTED')}>Accept</Button>
              {i.status === 'MISSING_IN_2B' && <Button size="small" disabled={shell.busy} onClick={() => resolve(i, 'FOLLOW_UP_VENDOR')}>Following up</Button>}
              <Button size="small" disabled={shell.busy} onClick={() => ignore(i)}>Ignore</Button>
            </Space> },
          ]} />
        {proposal && <Alert type="info" showIcon style={{ marginBlockStart: 12 }}
          message={<strong>Bill proposal #{proposal.id} created.</strong>}
          description={<>
            {proposal.blockers.map(b => <div key={b.code}>Needs attention: {b.message}</div>)}
            {proposal.warnings.map(w => <div key={w.code}><Typography.Text type="secondary">{w.message}</Typography.Text></div>)}
          </>} />}
      </Panel>

      <Panel title="Suppliers to chase" description="Suppliers whose invoices are in your books but missing from this GSTR-2B, ranked by ITC at risk. Emails are drafts to copy; nothing is sent."
        aside={<Tag>{followUps.length} suppliers</Tag>}>
        <Table<FollowUp> size="small" rowKey="vendorId" dataSource={followUps} pagination={{ pageSize: 10, hideOnSinglePage: true }}
          locale={{ emptyText: 'No suppliers to follow up.' }}
          columns={[
            { title: 'Supplier', render: (_: unknown, f: FollowUp) => <>
              {f.vendorName}<div><Typography.Text type="secondary" code>{f.gstin}</Typography.Text></div>
            </> },
            { title: 'Documents', dataIndex: 'documents' },
            { title: 'ITC at risk', dataIndex: 'itcAtRisk', align: 'right', render: (v: number) => money(v) },
            { title: 'Invoice numbers', dataIndex: 'documentNumbers' },
            { title: 'Action', render: (_: unknown, f: FollowUp) => <Space size={4} wrap>
              <Button size="small" type="primary" icon={<MailOutlined />} disabled={shell.busy} onClick={() => draftEmail(f, false)}>Draft email</Button>
              <Button size="small" disabled={shell.busy} onClick={() => draftEmail(f, true)}>With AI wording</Button>
            </Space> },
          ]} />
        {email && <Alert type="info" style={{ marginBlockStart: 12 }}
          message={<>
            <strong>To:</strong> {email.to || 'no email on file'} · <strong>Subject:</strong> {email.subject}{' '}
            <Typography.Text type="secondary">({email.generatedBy})</Typography.Text>
          </>}
          description={<Space direction="vertical" style={{ width: '100%' }}>
            <Typography.Paragraph code style={{ whiteSpace: 'pre-wrap', marginBottom: 0 }}>{email.body}</Typography.Paragraph>
            <Space>
              <Button size="small" onClick={() => navigator.clipboard.writeText(`Subject: ${email.subject}\n\n${email.body}`).then(() => shell.notify('Email copied.'))}>Copy</Button>
              <Button size="small" onClick={() => setEmail(null)}>Close</Button>
            </Space>
          </Space>} />}
      </Panel>
    </>}
  </>;
}
