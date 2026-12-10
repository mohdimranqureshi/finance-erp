import { useEffect, useState } from 'react';
import dayjs from 'dayjs';
import { Alert, Button, DatePicker, Form, Input, Modal, Select, Space, Table, Tag, Typography, Upload } from 'antd';
import { CheckOutlined, CloseOutlined, UploadOutlined } from '@ant-design/icons';
import { api, apiUpload, money } from './api';

type Issue = { code: string; message: string };
type Proposal = { id: number; payload: any; warnings: Issue[]; blockers: Issue[]; confidence?: number | null; sourceFile?: string };
type Party = { id: number; name: string };
type Fix = { partyId?: string; number?: string; date?: string };

export default function InvoiceUpload({ companyId, kind, parties, busy, run, onCreated }: {
  companyId: number; kind: 'sale' | 'bill'; parties: Party[]; busy: boolean;
  run: (fn: () => Promise<void>) => Promise<void>; onCreated: (message: string) => Promise<void>;
}) {
  const base = `/api/v1/companies/${companyId}`;
  const sale = kind === 'sale';
  const title = sale ? 'Upload GST sales invoice' : 'Upload purchase bill';
  const [open, setOpen] = useState(false), [enabled, setEnabled] = useState(false), [vision, setVision] = useState(false), [file, setFile] = useState<File | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null), [fix, setFix] = useState<Fix>({});

  useEffect(() => { api<{ enabled: boolean; visionEnabled?: boolean }>('/api/v1/ai/status').then(s => { setEnabled(s.enabled); setVision(!!s.visionEnabled); }).catch(() => undefined); }, []);
  useEffect(() => { close(); }, [companyId]);

  function close() { setOpen(false); setProposal(null); setFile(null); setFix({}); }

  const upload = () => run(async () => {
    if (!file) throw new Error(vision ? 'Choose a PDF, PNG, JPEG, TXT or CSV file first.' : 'Choose a PDF, TXT or CSV file first.');
    const form = new FormData();
    form.append('file', file);
    setProposal(await apiUpload<Proposal>(`${base}/ai/${sale ? 'extract-invoice-file' : 'extract-bill-file'}`, form));
    setFix({}); setFile(null);
  });
  const accept = () => run(async () => {
    if (!proposal) return;
    const partyId = fix.partyId ? Number(fix.partyId) : undefined;
    await api(`${base}/ai/proposals/${proposal.id}/accept`, {
      method: 'POST',
      body: JSON.stringify({ [sale ? 'customerId' : 'vendorId']: partyId, vendorInvoiceNumber: fix.number || undefined, billDate: fix.date || undefined })
    });
    close();
    await onCreated(sale ? 'Draft invoice created from the upload. Check it below, then issue it.' : 'Draft purchase bill created from the upload. Check it below, then book it.');
  });
  const reject = () => run(async () => {
    if (!proposal) return;
    await api(`${base}/ai/proposals/${proposal.id}/reject`, { method: 'POST', body: '{}' });
    setProposal(null);
  });

  const p = proposal?.payload;
  const codes = proposal?.blockers.map(b => b.code) ?? [];
  return <>
    <Button icon={<UploadOutlined />} style={{ marginBlockEnd: 14 }} onClick={() => setOpen(true)}>{title}</Button>
    <Modal open={open} onCancel={close} footer={null} width={860} maskClosable={!busy} closable={!busy}
      title={<Space><UploadOutlined />{title}</Space>}>
      <Typography.Paragraph type="secondary">{vision ? 'PDF (scanned or text), PNG or JPEG photos, TXT or CSV, up to 5 MB. Images are sent to your AI provider as cleaned PNG pages, and the result must be checked against the original.' : 'PDF with selectable text, TXT or CSV, up to 1 MB. Photos and scanned PDFs need image reading to be enabled by your administrator.'} Nothing is posted until you create the draft and a different person approves it.</Typography.Paragraph>
      {!proposal && <>
        <Form layout="vertical" onFinish={upload}>
          <Form.Item label="File">
            <Upload maxCount={1} accept={vision ? '.pdf,.txt,.csv,.png,.jpg,.jpeg' : '.pdf,.txt,.csv'}
              fileList={file ? [{ uid: file.name, name: file.name, status: 'done' }] : []}
              beforeUpload={f => { setFile(f); return false; }} onRemove={() => setFile(null)}>
              <Button icon={<UploadOutlined />}>Choose file</Button>
            </Upload>
          </Form.Item>
          <Button type="primary" htmlType="submit" icon={<UploadOutlined />} loading={busy} disabled={busy || !file || !enabled}>{busy ? 'Extracting…' : 'Extract details'}</Button>
        </Form>
        {!enabled && <Alert style={{ marginBlockStart: 14 }} type="info" showIcon message={`Upload needs the AI provider to be configured. You can still enter the ${sale ? 'invoice' : 'bill'} manually in the form.`} />}
      </>}
      {proposal && p && <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <Space wrap>
          <Typography.Text strong>{sale ? 'Sales invoice' : `Purchase bill ${p.vendorInvoiceNumber || '(no number)'}`}</Typography.Text>
          {proposal.sourceFile && <Typography.Text type="secondary">· {proposal.sourceFile}</Typography.Text>}
          {proposal.confidence != null && <Tag>confidence {Math.round(Number(proposal.confidence) * 100)}%</Tag>}
        </Space>
        <Typography.Text>{(sale ? p.customerName : p.vendorName) || (sale ? 'Unknown customer' : 'Unknown vendor')}{(sale ? p.customerGstin : p.vendorGstin) ? ` (${sale ? p.customerGstin : p.vendorGstin})` : ''} · {(sale ? p.invoiceDate : p.billDate) || 'no date'}{p.dueDate ? ` · due ${p.dueDate}` : ''} · computed total {money(p.computedTotal)}{!sale && p.tdsSection ? ` · TDS ${p.tdsSection} @ ${p.tdsRate}% (verify)` : ''}</Typography.Text>
        <Table size="small" bordered pagination={false} rowKey={(_, i) => String(i)} dataSource={p.lines as any[]}
          columns={[
            { title: 'Description', dataIndex: 'description' },
            { title: 'HSN/SAC', dataIndex: 'hsnSac', render: (v: string) => <Typography.Text code>{v}</Typography.Text> },
            { title: 'Qty', dataIndex: 'quantity', align: 'right' },
            { title: 'Price', dataIndex: 'unitPrice', align: 'right', render: (v: number) => money(v) },
            { title: 'GST %', dataIndex: 'gstRate', align: 'right' }
          ]} />
        {proposal.warnings.map((w, i) => <Alert key={`w${i}`} type="warning" showIcon message={`Check: ${w.message}`} />)}
        {proposal.blockers.map((b, i) => <Alert key={`b${i}`} type="error" showIcon message={<><strong>Fix: </strong>{b.message}</>} />)}
        <Form layout="vertical">
          {(codes.includes('VENDOR') || codes.includes('CUSTOMER')) && <Form.Item label={sale ? 'Customer' : 'Vendor'}>
            <Select value={fix.partyId || undefined} placeholder="Select" showSearch optionFilterProp="label" onChange={v => setFix(f => ({ ...f, partyId: v }))}
              options={parties.map(x => ({ label: x.name, value: String(x.id) }))} />
          </Form.Item>}
          {codes.includes('INVOICE_NUMBER') && <Form.Item label="Invoice number">
            <Input value={fix.number || ''} onChange={e => setFix(f => ({ ...f, number: e.target.value }))} />
          </Form.Item>}
          {codes.includes('INVOICE_DATE') && <Form.Item label="Invoice date">
            <DatePicker value={fix.date ? dayjs(fix.date) : null} onChange={(_, s) => setFix(f => ({ ...f, date: typeof s === 'string' ? s : '' }))} />
          </Form.Item>}
          <Space wrap>
            <Button type="primary" icon={<CheckOutlined />} disabled={busy} onClick={accept}>Create draft {sale ? 'invoice' : 'bill'}</Button>
            <Button icon={<CloseOutlined />} disabled={busy} onClick={reject}>Discard</Button>
          </Space>
        </Form>
        <Typography.Text type="secondary">Closing this window keeps the extraction under "Awaiting your review" on the AI assistant page.</Typography.Text>
      </Space>}
    </Modal>
  </>;
}
