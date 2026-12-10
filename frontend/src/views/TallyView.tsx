import { useState } from 'react';
import dayjs from 'dayjs';
import { Alert, Button, Col, DatePicker, Empty, Form, Popconfirm, Row, Select, Space, Table, Tag, Typography, Upload } from 'antd';
import { DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import { apiDownload, apiUpload } from '../api';
import { Panel, Stat } from '../ui';
import type { Shell } from '../types';

type LedgerPlan = {
  ledgerName: string; tallyGroup?: string | null; primaryGroup?: string | null; action: string; accountCode?: string | null;
  accountName?: string | null; accountType?: string | null; partyName?: string | null; partyType?: string | null;
  voucherCount: number; reason?: string | null; warnings?: string[];
};
type Problem = { code: string; message: string; ledgerName?: string; voucher?: string };
type Preview = {
  fileName: string;
  summary: { ledgers: number; partiesToCreate: number; vouchers: number; importable: number; alreadyImported: number; skipped: number; failed: number };
  ledgers: LedgerPlan[];
  vouchers: { total: number; from?: string | null; to?: string | null; byType: { voucherType: string; count: number; importable: number; skipped: number; failed: number }[] };
  openingBalances: { note: string; totalDebit: number; totalCredit: number; ledgers: unknown[] };
  problems: Problem[]; problemCount: number; warnings: string[];
};
type Result = { accountsCreated: number; partiesCreated: number; journalsCreated: number; skipped: number; failed: number; note: string; problems: Problem[] };

const ACTION_LABEL: Record<string, string> = {
  MATCHED_ACCOUNT: 'Existing account', NEW_ACCOUNT: 'New account', MATCHED_PARTY: 'Existing party', NEW_PARTY: 'New party', UNMAPPED: 'Needs mapping',
};
const CHOICES = ['', 'ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE', 'CUSTOMER', 'VENDOR'];
const today = () => new Date().toISOString().slice(0, 10);
const yearStart = () => `${new Date().getFullYear() - (new Date().getMonth() < 3 ? 1 : 0)}-04-01`;

export default function TallyView({ companyId, shell }: { companyId: number | ''; shell: Shell }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [from, setFrom] = useState(yearStart());
  const [to, setTo] = useState(today());
  const base = `/api/v1/companies/${companyId}/tally`;

  const form = (f: File) => {
    const data = new FormData();
    data.append('file', f);
    const chosen = Object.fromEntries(Object.entries(overrides).filter(([, v]) => v));
    if (Object.keys(chosen).length) data.append('mapping', JSON.stringify(chosen));
    return data;
  };

  const runPreview = (f: File | null = file) => f && shell.run(async () => {
    setResult(null);
    setPreview(await apiUpload<Preview>(`${base}/import/preview`, form(f)));
  });

  const pick = (f: File | undefined) => {
    if (!f) return;
    setFile(f); setPreview(null); setResult(null); setOverrides({});
    runPreview(f);
  };

  const runImport = () => file && shell.run(async () => {
    const res = await apiUpload<Result>(`${base}/import`, form(file));
    setResult(res);
    shell.notify(`Imported ${res.journalsCreated} draft journals, ${res.accountsCreated} accounts and ${res.partiesCreated} parties.`);
    setPreview(await apiUpload<Preview>(`${base}/import/preview`, form(file)));
  });

  const exportXml = () => shell.run(async () => {
    if (from > to) throw Error('The start date must be on or before the end date.');
    await apiDownload(`${base}/export?from=${from}&to=${to}`, `finora-vouchers-${from}-to-${to}.xml`);
  });

  if (companyId === '') return <Empty description="Select or create a company first." />;
  const unmapped = preview?.ledgers.filter(l => l.action === 'UNMAPPED') ?? [];
  const dateItem = {
    getValueProps: (v?: string) => ({ value: v ? dayjs(v) : null }),
    normalize: (v?: dayjs.Dayjs | null) => (v ? v.format('YYYY-MM-DD') : ''),
  };

  return <>
    <Panel title="Import from Tally" description="Upload a TallyPrime Day Book or vouchers export (XML). You can review exactly what will be created before anything is written. Imported vouchers become draft journals that need normal approval; opening balances are reported but never posted."
      aside={<Tag>XML · up to 10 MB</Tag>}>
      <Space>
        <Upload accept=".xml,text/xml,application/xml" showUploadList={false} disabled={shell.busy}
          beforeUpload={f => { pick(f); return false; }}>
          <Button icon={<UploadOutlined />} disabled={shell.busy}>Choose Tally XML file</Button>
        </Upload>
        {file && <Typography.Text type="secondary">{file.name}</Typography.Text>}
      </Space>
    </Panel>

    {preview && <>
      <Row gutter={[16, 16]} style={{ marginBlockStart: 16 }}>
        <Col xs={24} sm={12} lg={6}><Stat label="Vouchers" value={preview.summary.vouchers} note={`${preview.vouchers.from ?? '—'} to ${preview.vouchers.to ?? '—'}`} /></Col>
        <Col xs={24} sm={12} lg={6}><Stat label="Will import" value={preview.summary.importable} note={`${preview.summary.alreadyImported} already imported`} /></Col>
        <Col xs={24} sm={12} lg={6}><Stat label="Skipped / failed" value={`${preview.summary.skipped} / ${preview.summary.failed}`} note="See problems below" /></Col>
        <Col xs={24} sm={12} lg={6}><Stat label="New parties" value={preview.summary.partiesToCreate} note={`${preview.summary.ledgers} ledgers in file`} /></Col>
      </Row>

      {preview.problemCount > 0 && <Alert type="error" showIcon style={{ marginBlockStart: 16 }}
        message={<strong>{preview.problemCount} problem{preview.problemCount === 1 ? '' : 's'} found</strong>}
        description={<>
          <ul>{preview.problems.slice(0, 15).map((p, i) => <li key={i}>{p.message}</li>)}</ul>
          {preview.problemCount > 15 && <Typography.Text type="secondary">Showing the first 15.</Typography.Text>}
        </>} />}

      {unmapped.length > 0 && <Panel title="Ledgers that need a decision" description="Tally groups such as Suspense or custom top-level groups cannot be mapped automatically. Choose what each should become, then preview again.">
        <Table<LedgerPlan> size="small" rowKey="ledgerName" dataSource={unmapped} pagination={{ pageSize: 10, hideOnSinglePage: true }}
          columns={[
            { title: 'Ledger', dataIndex: 'ledgerName' },
            { title: 'Tally group', dataIndex: 'tallyGroup', render: (v?: string | null) => v || '—' },
            { title: 'Treat as', render: (_: unknown, l: LedgerPlan) => <Select aria-label={`Treat ${l.ledgerName} as`}
              value={overrides[l.ledgerName] ?? ''} style={{ minWidth: 160 }}
              onChange={v => setOverrides({ ...overrides, [l.ledgerName]: v })}
              options={CHOICES.map(c => ({ value: c, label: c || 'Not mapped' }))} /> },
          ]} />
        <Button type="primary" size="small" style={{ marginBlockStart: 12 }} disabled={shell.busy} onClick={() => runPreview()}>Preview again</Button>
      </Panel>}

      <Panel title="How ledgers will be mapped" aside={<Tag>{preview.ledgers.length} ledgers</Tag>}>
        <Table<LedgerPlan> size="small" rowKey="ledgerName" dataSource={preview.ledgers} pagination={{ pageSize: 10, hideOnSinglePage: true }}
          locale={{ emptyText: 'No ledgers in this file.' }}
          columns={[
            { title: 'Tally ledger', dataIndex: 'ledgerName' },
            { title: 'Tally group', render: (_: unknown, l: LedgerPlan) => l.primaryGroup || l.tallyGroup || '—' },
            { title: 'Becomes', render: (_: unknown, l: LedgerPlan) => <Space size={4} wrap>
              <Tag color={l.action === 'UNMAPPED' ? 'red' : undefined}>{ACTION_LABEL[l.action] ?? l.action}</Tag>
              <span>{l.accountCode ? `${l.accountCode} ${l.accountName ?? ''}` : l.partyName ?? ''}</span>
            </Space> },
            { title: 'Vouchers', dataIndex: 'voucherCount', align: 'right' },
            { title: 'Notes', render: (_: unknown, l: LedgerPlan) => [l.reason, ...(l.warnings ?? [])].filter(Boolean).join(' · ') || '—' },
          ]} />
      </Panel>

      <Panel title="Vouchers by type">
        <Table<Preview['vouchers']['byType'][number]> size="small" rowKey="voucherType" dataSource={preview.vouchers.byType}
          pagination={{ pageSize: 10, hideOnSinglePage: true }} locale={{ emptyText: 'No vouchers.' }}
          columns={[
            { title: 'Type', dataIndex: 'voucherType' },
            { title: 'Total', dataIndex: 'count', align: 'right' },
            { title: 'Will import', dataIndex: 'importable', align: 'right' },
            { title: 'Skipped', dataIndex: 'skipped', align: 'right' },
            { title: 'Failed', dataIndex: 'failed', align: 'right' },
          ]} />
        <Typography.Paragraph type="secondary" style={{ marginBlockStart: 12 }}>{preview.openingBalances.note}</Typography.Paragraph>
        <Popconfirm title="Create the accounts and parties listed and one draft journal per voucher? Journals still need approval before they reach the ledger."
          onConfirm={runImport} disabled={shell.busy || preview.summary.importable === 0}>
          <Button type="primary" disabled={shell.busy || preview.summary.importable === 0}>
            Import {preview.summary.importable} vouchers as drafts</Button>
        </Popconfirm>
      </Panel>
    </>}

    {result && <Alert type="success" showIcon style={{ marginBlockStart: 16 }}
      message={<><strong>Import finished.</strong> {result.journalsCreated} draft journals, {result.accountsCreated} accounts and {result.partiesCreated} parties created; {result.skipped} skipped, {result.failed} failed. {result.note}</>} />}

    <Panel title="Export to Tally" description="Posted journals for a period as a Tally Import Data XML (ledger masters plus Journal vouchers). In Tally, use Import Data and choose Vouchers.">
      <Form layout="inline" initialValues={{ from, to }}
        onValuesChange={(c: { from?: string; to?: string }) => {
          if (c.from !== undefined) setFrom(c.from);
          if (c.to !== undefined) setTo(c.to);
        }}
        onFinish={() => { exportXml(); }}>
        <Form.Item label="From" name="from" rules={[{ required: true }]} {...dateItem}>
          <DatePicker allowClear={false} />
        </Form.Item>
        <Form.Item label="To" name="to" rules={[{ required: true }]} {...dateItem}>
          <DatePicker allowClear={false} />
        </Form.Item>
        <Form.Item>
          <Button type="primary" htmlType="submit" icon={<DownloadOutlined />} disabled={shell.busy}>Download XML</Button>
        </Form.Item>
      </Form>
    </Panel>
  </>;
}
