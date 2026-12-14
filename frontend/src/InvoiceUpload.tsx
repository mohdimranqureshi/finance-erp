import { useEffect, useState } from 'react';
import { Check, Upload, X } from 'lucide-react';
import { api, apiUpload, money } from './api';
import { Alert, Badge, Button, Code, DateInput, FilePicker, Form, FormItem, Input, Modal, Muted, Select, Table, useForm } from './components/ui';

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
  const uploadForm = useForm();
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
    <Button icon={<Upload className="size-4" />} className="mb-3.5" onClick={() => setOpen(true)}>{title}</Button>
    <Modal open={open} onCancel={close} footer={null} width={860} maskClosable={!busy} closable={!busy}
      title={<><Upload className="size-5" />{title}</>}>
      <p className="mb-4 text-theme-sm text-gray-500 dark:text-gray-400">{vision ? 'PDF (scanned or text), PNG or JPEG photos, TXT or CSV, up to 5 MB. Images are sent to your AI provider as cleaned PNG pages, and the result must be checked against the original.' : 'PDF with selectable text, TXT or CSV, up to 1 MB. Photos and scanned PDFs need image reading to be enabled by your administrator.'} Nothing is posted until you create the draft and a different person approves it.</p>
      {!proposal && <>
        <Form form={uploadForm} onFinish={upload}>
          <FormItem label="File">
            <FilePicker accept={vision ? '.pdf,.txt,.csv,.png,.jpg,.jpeg' : '.pdf,.txt,.csv'} icon={<Upload className="size-4" />}
              file={file} onSelect={setFile} onClear={() => setFile(null)}>Choose file</FilePicker>
          </FormItem>
          <Button variant="primary" type="submit" icon={<Upload className="size-4" />} loading={busy} disabled={busy || !file || !enabled}>{busy ? 'Extracting…' : 'Extract details'}</Button>
        </Form>
        {!enabled && <Alert className="mt-3.5" type="info" message={`Upload needs the AI provider to be configured. You can still enter the ${sale ? 'invoice' : 'bill'} manually in the form.`} />}
      </>}
      {proposal && p && <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="text-gray-800 dark:text-white/90">{sale ? 'Sales invoice' : `Purchase bill ${p.vendorInvoiceNumber || '(no number)'}`}</strong>
          {proposal.sourceFile && <Muted>· {proposal.sourceFile}</Muted>}
          {proposal.confidence != null && <Badge>confidence {Math.round(Number(proposal.confidence) * 100)}%</Badge>}
        </div>
        <div className="text-sm text-gray-700 dark:text-gray-400">{(sale ? p.customerName : p.vendorName) || (sale ? 'Unknown customer' : 'Unknown vendor')}{(sale ? p.customerGstin : p.vendorGstin) ? ` (${sale ? p.customerGstin : p.vendorGstin})` : ''} · {(sale ? p.invoiceDate : p.billDate) || 'no date'}{p.dueDate ? ` · due ${p.dueDate}` : ''} · computed total {money(p.computedTotal)}{!sale && p.tdsSection ? ` · TDS ${p.tdsSection} @ ${p.tdsRate}% (verify)` : ''}</div>
        <Table size="small" pagination={false} rowKey={(_, i) => String(i)} dataSource={p.lines as any[]}
          columns={[
            { title: 'Description', dataIndex: 'description' },
            { title: 'HSN/SAC', dataIndex: 'hsnSac', render: (v: string) => <Code>{v}</Code> },
            { title: 'Qty', dataIndex: 'quantity', align: 'right' },
            { title: 'Price', dataIndex: 'unitPrice', align: 'right', render: (v: number) => money(v) },
            { title: 'GST %', dataIndex: 'gstRate', align: 'right' }
          ]} />
        {proposal.warnings.map((w, i) => <Alert key={`w${i}`} type="warning" message={`Check: ${w.message}`} />)}
        {proposal.blockers.map((b, i) => <Alert key={`b${i}`} type="error" message={<><strong>Fix: </strong>{b.message}</>} />)}
        <div className="space-y-4">
          {(codes.includes('VENDOR') || codes.includes('CUSTOMER')) && <FormItem label={sale ? 'Customer' : 'Vendor'}>
            <Select value={fix.partyId || undefined} placeholder="Select" onChange={v => setFix(f => ({ ...f, partyId: v }))}
              options={parties.map(x => ({ label: x.name, value: String(x.id) }))} />
          </FormItem>}
          {codes.includes('INVOICE_NUMBER') && <FormItem label="Invoice number">
            <Input value={fix.number || ''} onChange={v => setFix(f => ({ ...f, number: v }))} />
          </FormItem>}
          {codes.includes('INVOICE_DATE') && <FormItem label="Invoice date">
            <DateInput value={fix.date || ''} onChange={v => setFix(f => ({ ...f, date: v }))} />
          </FormItem>}
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" icon={<Check className="size-4" />} disabled={busy} onClick={accept}>Create draft {sale ? 'invoice' : 'bill'}</Button>
            <Button icon={<X className="size-4" />} disabled={busy} onClick={reject}>Discard</Button>
          </div>
        </div>
        <Muted className="block">Closing this window keeps the extraction under "Awaiting your review" on the AI assistant page.</Muted>
      </div>}
    </Modal>
  </>;
}
