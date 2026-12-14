import { useEffect, useState } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { BookOpen, FileText, Landmark, Lightbulb, Pencil, Plus, Receipt, Users } from 'lucide-react';
import { api, money } from './api';
import { Alert, Badge, Button, Code, DateInput, Form, FormItem, Input, InputNumber, Muted, Panel, Select, Switch, Table, useForm, useToastFeed } from './components/ui';
import type { Column } from './components/ui';
import InvoiceUpload from './InvoiceUpload';

type Account = { id: number; code: string; name: string; accountType: string };
type State = { code: string; name: string };
type Reference = { states: State[]; gstRates: number[]; tdsSections: { section: string; description: string; indicativeRate: number }[]; tcsSections?: { section: string; description: string; indicativeRate: number }[] };
type Party = { id: number; partyType: string; name: string; gstin?: string | null; stateCode: string; email?: string | null; addressLine?: string | null; city?: string | null; pincode?: string | null };
type Doc = { id: number; invoiceNumber?: string; vendorInvoiceNumber?: string; invoiceDate?: string; billDate?: string; customerName?: string; vendorName?: string; supplyType: string; taxableAmount: number; cgstAmount: number; sgstAmount: number; igstAmount: number; totalAmount: number; tdsAmount?: number; tcsAmount?: number; reverseCharge?: boolean; status: string; journalEntryId?: number | null; journalStatus?: string | null };
type Heads = { taxableValue: number; cgst: number; sgst: number; igst: number };
type GstSummary = { outwardSupplies: Heads; eligibleItc: Heads; netByHead: { cgst: number; sgst: number; igst: number; total: number }; note: string };
type Row = { accountId: number; code: string; name: string; amount: number };
type Pnl = { income: Row[]; expenses: Row[]; totalIncome: number; totalExpenses: number; netProfit: number };
type Sheet = { assets: Row[]; liabilities: Row[]; equity: Row[]; accumulatedProfit: number; totalAssets: number; totalLiabilities: number; totalEquity: number; balanced: boolean };
type Suggestion = { matched: boolean; reason: string; expenseAccount?: { id: number; code: string; name: string } | null; tdsSection?: string | null; indicativeTdsRate?: number | null; caveat?: string };
type StatementRow = { key: string; code?: string; name: ReactNode; amount: ReactNode; strong?: boolean };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type FormValues = Record<string, any>;
type GstRow = { key: string; label: ReactNode; h?: Heads | { cgst: number; sgst: number; igst: number } };

const today = () => new Date().toISOString().slice(0, 10);
const fyStart = () => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-04-01`; };
const GRID4 = 'grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4 [&>*]:m-0';
const hsnRule = { pattern: /^(\d{4}|\d{6}|\d{8})$/, message: 'Enter a 4, 6 or 8 digit HSN/SAC code' };
const pinRule = { pattern: /^[1-9][0-9]{5}$/, message: 'Enter a valid 6 digit PIN code' };
const numRule = (min: number, max?: number) => ({
  validator: (v: unknown) => {
    const n = Number(v);
    if (n < min) return `Enter ${min} or more`;
    if (max !== undefined && n > max) return `Enter ${max} or less`;
    return undefined;
  }
});

const SubmitBar = ({ children }: { children: ReactNode }) => <div className="col-span-full flex flex-wrap items-center gap-3">{children}</div>;
const UpperInput = ({ onChange, ...rest }: ComponentProps<typeof Input>) => <Input {...rest} onChange={v => onChange?.(v.toUpperCase())} />;
const Strong = ({ children }: { children: ReactNode }) => <strong>{children}</strong>;

function StatementTable({ title, rows, footer }: { title: string; rows: StatementRow[]; footer: { label: ReactNode; amount: ReactNode } }) {
  return <div className="mb-4">
    <h4 className="mb-2 text-sm font-semibold text-gray-800 dark:text-white/90">{title}</h4>
    <Table<StatementRow> size="small" pagination={false} rowKey="key" dataSource={rows}
      columns={[
        { title: 'Code', dataIndex: 'code', width: 120, render: (v: string | undefined) => v ? <Code>{v}</Code> : null },
        { title: 'Account', dataIndex: 'name', render: (v: ReactNode, r: StatementRow) => r.strong ? <Strong>{v}</Strong> : v },
        { title: 'Amount', dataIndex: 'amount', align: 'right', render: (v: ReactNode, r: StatementRow) => r.strong ? <Strong>{v}</Strong> : v }
      ]}
      summary={() => <Table.Summary.Row>
        <Table.Summary.Cell index={0} colSpan={2}><Strong>{footer.label}</Strong></Table.Summary.Cell>
        <Table.Summary.Cell index={2} align="right"><Strong>{footer.amount}</Strong></Table.Summary.Cell>
      </Table.Summary.Row>} />
  </div>;
}

export default function IndiaModule({ companyId, accounts, onLedgerChanged }: { companyId: number; accounts: Account[]; onLedgerChanged: () => Promise<void> }) {
  const base = `/api/v1/companies/${companyId}`;
  const [ref, setRef] = useState<Reference | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [parties, setParties] = useState<Party[]>([]), [invoices, setInvoices] = useState<Doc[]>([]), [bills, setBills] = useState<Doc[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [gst, setGst] = useState<GstSummary | null>(null), [pnl, setPnl] = useState<Pnl | null>(null), [sheet, setSheet] = useState<Sheet | null>(null);
  const profileForm = useForm(), partyForm = useForm<FormValues>({ partyType: 'CUSTOMER' });
  const invoiceForm = useForm<FormValues>({ invoiceDate: today(), hsnSac: '998314', quantity: 1, gstRate: 18, tcsSection: '' });
  const billForm = useForm<FormValues>({ billDate: today(), hsnSac: '998311', gstRate: 18, expenseAccountId: '', tdsSection: '', itcEligible: true, reverseCharge: false });
  const tcsSection = invoiceForm.values.tcsSection as string | undefined;
  const tdsSection = billForm.values.tdsSection as string | undefined;
  const billDesc = billForm.values.description as string | undefined;

  async function load() {
    const [p, i, b, prof] = await Promise.all([
      api<Party[]>(`${base}/parties`), api<Doc[]>(`${base}/sales-invoices`), api<Doc[]>(`${base}/purchase-bills`),
      api<{ gstin?: string; pan?: string; tan?: string; stateCode?: string; addressLine?: string; city?: string; pincode?: string }>(`${base}/india/profile`)]);
    setParties(p); setInvoices(i); setBills(b);
    profileForm.setFieldsValue({
      gstin: prof.gstin || '', pan: prof.pan || '', tan: prof.tan || '', stateCode: prof.stateCode || undefined,
      addressLine: prof.addressLine || '', city: prof.city || '', pincode: prof.pincode || ''
    });
  }
  useEffect(() => {
    api<Reference>('/api/v1/india/reference').then(setRef).catch(() => undefined);
    load().catch(e => setError(e.message));
  }, [companyId]);

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(''); setMessage('');
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : 'Unexpected error'); } finally { setBusy(false); }
  }
  const post = (url: string, body?: unknown) => api<Doc>(url, { method: 'POST', body: JSON.stringify(body ?? {}) });

  const saveProfile = (v: Record<string, string | undefined>) => run(async () => {
    await api(`${base}/india/profile`, { method: 'PUT', body: JSON.stringify({ gstin: v.gstin ?? '', pan: v.pan ?? '', tan: v.tan ?? '', stateCode: v.stateCode ?? '', addressLine: v.addressLine ?? '', city: v.city ?? '', pincode: v.pincode ?? '' }) });
    setMessage('India GST profile saved.');
  });
  const seedChart = () => run(async () => {
    const r = await api<{ created: number }>(`${base}/india/chart-of-accounts`, { method: 'POST' });
    await onLedgerChanged(); setMessage(`Indian chart of accounts ready (${r.created} new accounts).`);
  });
  const resetPartyForm = () => { setEditingId(null); partyForm.resetFields(); };
  const editParty = (p: Party) => {
    setEditingId(p.id);
    partyForm.setFieldsValue({
      partyType: p.partyType, name: p.name, gstin: p.gstin || '', stateCode: p.stateCode.trim(),
      email: p.email || '', addressLine: p.addressLine || '', city: p.city || '', pincode: p.pincode || ''
    });
    setError(''); setMessage('');
  };
  const addParty = (v: Record<string, string | undefined>) => run(async () => {
    const body = { name: v.name ?? '', gstin: v.gstin ?? '', stateCode: v.stateCode ?? '', email: v.email ?? '', addressLine: v.addressLine ?? '', city: v.city ?? '', pincode: v.pincode ?? '' };
    if (editingId === null) await api(`${base}/parties`, { method: 'POST', body: JSON.stringify({ partyType: v.partyType, ...body }) });
    else await api(`${base}/parties/${editingId}`, { method: 'PUT', body: JSON.stringify(body) });
    const updated = editingId !== null;
    resetPartyForm(); await load(); setMessage(updated ? 'Party updated.' : 'Party added.');
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const createInvoice = (v: any) => run(async () => {
    await post(`${base}/sales-invoices`, { customerId: Number(v.customerId), invoiceDate: v.invoiceDate, tcsSection: v.tcsSection || null, tcsRate: v.tcsSection ? Number(v.tcsRate ?? 0) : null, lines: [{ description: v.description, hsnSac: v.hsnSac, quantity: Number(v.quantity), unitPrice: Number(v.unitPrice), gstRate: Number(v.gstRate) }] });
    invoiceForm.setFieldsValue({ description: '', unitPrice: undefined, tcsSection: '', tcsRate: undefined }); await load(); setMessage('Draft invoice created with GST computed by place of supply.');
  });
  const issueInvoice = (id: number) => run(async () => {
    const d = await post(`${base}/sales-invoices/${id}/issue`);
    await load(); await onLedgerChanged(); setMessage(`Issued ${d.invoiceNumber}. A draft journal #${d.journalEntryId} now needs independent approval.`);
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const createBill = (v: any) => run(async () => {
    await post(`${base}/purchase-bills`, {
      vendorId: Number(v.vendorId), vendorInvoiceNumber: v.vendorInvoiceNumber, billDate: v.billDate, itcEligible: !!v.itcEligible, reverseCharge: !!v.reverseCharge,
      tdsSection: v.tdsSection || null, tdsRate: v.tdsSection ? Number(v.tdsRate ?? 0) : null,
      lines: [{ description: v.description, hsnSac: v.hsnSac, quantity: 1, unitPrice: Number(v.unitPrice), gstRate: Number(v.gstRate), expenseAccountId: v.expenseAccountId ? Number(v.expenseAccountId) : null }]
    });
    billForm.setFieldsValue({ vendorInvoiceNumber: '', description: '', unitPrice: undefined, reverseCharge: false }); await load(); setMessage('Draft purchase bill created.');
  });
  const bookBill = (id: number) => run(async () => {
    const d = await post(`${base}/purchase-bills/${id}/book`);
    await load(); await onLedgerChanged(); setMessage(`Bill booked. Draft journal #${d.journalEntryId} now needs independent approval.`);
  });
  const afterUpload = async (msg: string) => { await load(); setMessage(msg); };
  const suggest = () => run(async () => {
    const current = billForm.getFieldsValue();
    const vendor = parties.find(p => String(p.id) === String(current.vendorId ?? ''));
    const s = await api<Suggestion>(`${base}/ai/suggest-bill-coding`, { method: 'POST', body: JSON.stringify({ description: current.description, vendorName: vendor?.name }) });
    setSuggestion(s);
    if (s.matched && s.expenseAccount) billForm.setFieldValue('expenseAccountId', String(s.expenseAccount.id));
    if (s.matched && s.tdsSection) { billForm.setFieldValue('tdsSection', s.tdsSection); billForm.setFieldValue('tdsRate', s.indicativeTdsRate ?? undefined); }
  });
  const loadReports = () => run(async () => {
    const q = `from=${fyStart()}&to=${today()}`;
    const [g, p, s] = await Promise.all([api<GstSummary>(`${base}/reports/gst-summary?${q}`), api<Pnl>(`${base}/reports/profit-and-loss?${q}`), api<Sheet>(`${base}/reports/balance-sheet?asOf=${today()}`)]);
    setGst(g); setPnl(p); setSheet(s);
  });

  const customers = parties.filter(p => p.partyType === 'CUSTOMER'), vendors = parties.filter(p => p.partyType === 'VENDOR');
  const expenseAccounts = accounts.filter(a => a.accountType === 'EXPENSE');
  const stateName = (c: string) => ref?.states.find(s => s.code === c)?.name || c;
  const stateOptions = (ref?.states || []).map(s => ({ label: `${s.code} - ${s.name}`, value: s.code }));
  const rateOptions = (ref?.gstRates || [0, 5, 18]).map(r => ({ label: String(r), value: r }));
  const partyOptions = (list: Party[]) => list.map(c => ({ label: c.name, value: c.id }));

  const docColumns = (kind: 'sale' | 'bill'): Column<Doc>[] => [
    { title: kind === 'sale' ? 'Invoice' : 'Vendor invoice', key: 'number', render: (_, d) => <Code>{kind === 'sale' ? d.invoiceNumber || `Draft #${d.id}` : d.vendorInvoiceNumber}</Code> },
    { title: 'Date', key: 'date', render: (_, d) => kind === 'sale' ? d.invoiceDate : d.billDate },
    { title: kind === 'sale' ? 'Customer' : 'Vendor', key: 'party', render: (_, d) => kind === 'sale' ? d.customerName : d.vendorName },
    {
      title: 'Tax', key: 'tax', render: (_, d) => <div className="flex flex-wrap gap-1">
        <Badge>{d.supplyType === 'INTER_STATE' ? 'IGST' : 'CGST+SGST'}</Badge>
        {d.reverseCharge && <Badge>RCM</Badge>}
        {!!Number(d.tcsAmount) && <Badge>TCS {money(Number(d.tcsAmount))}</Badge>}
      </div>
    },
    { title: 'Taxable', key: 'taxable', align: 'right', render: (_, d) => money(d.taxableAmount) },
    { title: 'GST', key: 'gst', align: 'right', render: (_, d) => money(Number(d.cgstAmount) + Number(d.sgstAmount) + Number(d.igstAmount)) },
    ...(kind === 'bill' ? [{ title: 'TDS', key: 'tds', align: 'right' as const, render: (_: ReactNode, d: Doc) => money(d.tdsAmount || 0) }] : []),
    { title: 'Total', key: 'total', align: 'right', render: (_, d) => money(d.totalAmount) },
    {
      title: 'Action', key: 'action', render: (_, d) => d.status === 'DRAFT'
        ? <Button size="sm" variant="primary" disabled={busy} onClick={() => kind === 'sale' ? issueInvoice(d.id) : bookBill(d.id)}>{kind === 'sale' ? 'Issue' : 'Book'}</Button>
        : <Muted>Journal #{d.journalEntryId} {d.journalStatus}</Muted>
    }
  ];
  const partyColumns: Column<Party>[] = [
    { title: 'Name', dataIndex: 'name' },
    { title: 'Type', key: 'type', render: (_, p) => <Badge>{p.partyType}</Badge> },
    { title: 'GSTIN', key: 'gstin', render: (_, p) => p.gstin ? <Code>{p.gstin}</Code> : <Code>Unregistered</Code> },
    { title: 'State', key: 'state', render: (_, p) => stateName(p.stateCode) },
    { title: 'Action', key: 'action', render: (_, p) => <Button size="sm" icon={<Pencil className="size-4" />} disabled={busy} onClick={() => editParty(p)}>Edit</Button> }
  ];
  const tableProps = { pagination: { pageSize: 10, hideOnSinglePage: true } };

  const statementRows = (rows: Row[], prefix: string, negate = false): StatementRow[] =>
    rows.map(r => ({ key: `${prefix}-${r.accountId}`, code: r.code, name: r.name, amount: negate ? `(${money(r.amount)})` : money(r.amount) }));

  useToastFeed(error, message);
  return <>
    <p className="mt-6 text-sm font-semibold text-gray-500 dark:text-gray-400">INDIA · GST · TDS</p>
    <Panel title="India GST profile" description="GSTIN is validated with its checksum; the state drives CGST/SGST vs IGST" aside={<Badge>GST</Badge>}>
      <Form form={profileForm} onFinish={saveProfile} className={GRID4}>
        <FormItem name="gstin" label="GSTIN (blank if unregistered)"><UpperInput placeholder="27AAPFU0939F1ZV" maxLength={15} /></FormItem>
        <FormItem name="pan" label="PAN"><UpperInput maxLength={10} /></FormItem>
        <FormItem name="tan" label="TAN (for TDS returns)" rules={[{ pattern: /^[A-Z]{4}[0-9]{5}[A-Z]$/, message: 'Enter a valid TAN' }]}><UpperInput placeholder="MUMA12345B" maxLength={10} /></FormItem>
        <FormItem name="stateCode" label="State" rules={[{ required: true, message: 'Select a state' }]}><Select placeholder="Select state" options={stateOptions} /></FormItem>
        <FormItem name="addressLine" label="Address"><Input maxLength={200} /></FormItem>
        <FormItem name="city" label="City"><Input maxLength={100} /></FormItem>
        <FormItem name="pincode" label="PIN code" rules={[pinRule]}><Input maxLength={6} /></FormItem>
        <SubmitBar>
          <Button variant="primary" type="submit" disabled={busy}>Save profile</Button>
          <Button icon={<Landmark className="size-4" />} disabled={busy} onClick={seedChart}>Set up Indian chart of accounts</Button>
        </SubmitBar>
      </Form>
    </Panel>

    <Panel title={<><Users className="size-4" />Customers and vendors</>} description={`${customers.length} customers · ${vendors.length} vendors`}>
      <Form form={partyForm} onFinish={addParty} className={GRID4}>
        <FormItem name="partyType" label="Type"><Select disabled={editingId !== null} options={['CUSTOMER', 'VENDOR'].map(t => ({ label: t, value: t }))} /></FormItem>
        <FormItem name="name" label="Name" rules={[{ required: true, message: 'Enter a name' }]}><Input /></FormItem>
        <FormItem name="gstin" label="GSTIN"><UpperInput maxLength={15} /></FormItem>
        <FormItem name="stateCode" label="State" rules={[{ required: true, message: 'Select a state' }]}><Select placeholder="Select state" options={stateOptions} /></FormItem>
        <FormItem name="email" label="Email" rules={[{ type: 'email', message: 'Enter a valid email' }]}><Input maxLength={254} /></FormItem>
        <FormItem name="addressLine" label="Address"><Input maxLength={200} /></FormItem>
        <FormItem name="city" label="City"><Input maxLength={100} /></FormItem>
        <FormItem name="pincode" label="PIN code" rules={[pinRule]}><Input maxLength={6} /></FormItem>
        <SubmitBar>
          <Button variant="primary" type="submit" disabled={busy} icon={editingId === null ? <Plus className="size-4" /> : <Pencil className="size-4" />}>{editingId === null ? 'Add party' : 'Update party'}</Button>
          {editingId !== null && <Button disabled={busy} onClick={resetPartyForm}>Cancel</Button>}
        </SubmitBar>
      </Form>
      <Table<Party> {...tableProps} className="mt-4" rowKey="id" columns={partyColumns} dataSource={parties} />
    </Panel>

    <Panel title={<><FileText className="size-4" />GST sales invoices</>} description="Issuing assigns a gapless number and creates a draft journal for maker-checker approval" aside={<Badge>{invoices.length}</Badge>}>
      <InvoiceUpload companyId={companyId} kind="sale" parties={customers} busy={busy} run={run} onCreated={afterUpload} />
      <Form form={invoiceForm} onFinish={createInvoice} className={GRID4}>
        <FormItem name="customerId" label="Customer" rules={[{ required: true, message: 'Select a customer' }]}><Select placeholder="Select" options={partyOptions(customers)} /></FormItem>
        <FormItem name="invoiceDate" label="Date" rules={[{ required: true, message: 'Select a date' }]}><DateInput /></FormItem>
        <FormItem name="description" label="Description" rules={[{ required: true, message: 'Enter a description' }]}><Input /></FormItem>
        <FormItem name="hsnSac" label="HSN/SAC" rules={[{ required: true, message: 'Enter HSN/SAC' }, hsnRule]}><Input /></FormItem>
        <FormItem name="quantity" label="Qty" rules={[{ required: true, message: 'Enter a quantity' }, numRule(0.0001)]}><InputNumber step={1} /></FormItem>
        <FormItem name="unitPrice" label="Unit price" rules={[{ required: true, message: 'Enter a unit price' }, numRule(0.01)]}><InputNumber step={1} /></FormItem>
        <FormItem name="gstRate" label="GST %"><Select options={rateOptions} /></FormItem>
        <FormItem label="TCS (206C)">
          <Select placeholder="None" value={tcsSection} options={(ref?.tcsSections || []).map(t => ({ label: t.description, value: t.section }))}
            onChange={v => invoiceForm.setFieldsValue({ tcsSection: v ?? '', tcsRate: ref?.tcsSections?.find(t => t.section === v)?.indicativeRate })} />
        </FormItem>
        <FormItem name="tcsRate" label="TCS % (verify)" rules={[numRule(0.001, 20)]}><InputNumber step={0.001} disabled={!tcsSection} /></FormItem>
        <SubmitBar><Button variant="primary" type="submit" icon={<Plus className="size-4" />} disabled={busy || !customers.length}>Create draft invoice</Button></SubmitBar>
      </Form>
      <Table<Doc> {...tableProps} className="mt-4" rowKey="id" columns={docColumns('sale')} dataSource={invoices} />
    </Panel>

    <Panel title={<><Receipt className="size-4" />Purchase bills (ITC and TDS)</>} description="Duplicate vendor invoice numbers are rejected" aside={<Badge>{bills.length}</Badge>}>
      <InvoiceUpload companyId={companyId} kind="bill" parties={vendors} busy={busy} run={run} onCreated={afterUpload} />
      <Form form={billForm} onFinish={createBill} className={GRID4}>
        <FormItem name="vendorId" label="Vendor" rules={[{ required: true, message: 'Select a vendor' }]}><Select placeholder="Select" options={partyOptions(vendors)} /></FormItem>
        <FormItem name="vendorInvoiceNumber" label="Vendor invoice no." rules={[{ required: true, message: 'Enter the vendor invoice number' }]}><Input /></FormItem>
        <FormItem name="billDate" label="Date" rules={[{ required: true, message: 'Select a date' }]}><DateInput /></FormItem>
        <FormItem name="description" label="Description" rules={[{ required: true, message: 'Enter a description' }]}><Input /></FormItem>
        <FormItem name="hsnSac" label="HSN/SAC" rules={[{ required: true, message: 'Enter HSN/SAC' }, hsnRule]}><Input /></FormItem>
        <FormItem name="unitPrice" label="Amount before GST" rules={[{ required: true, message: 'Enter an amount' }, numRule(0.01)]}><InputNumber step={1} /></FormItem>
        <FormItem name="gstRate" label="GST %"><Select options={rateOptions} /></FormItem>
        <FormItem name="expenseAccountId" label="Expense account">
          <Select placeholder="Default purchases" options={expenseAccounts.map(a => ({ label: `${a.code} — ${a.name}`, value: String(a.id) }))} />
        </FormItem>
        <FormItem label="TDS section">
          <Select placeholder="None" value={tdsSection} options={(ref?.tdsSections || []).map(t => ({ label: `${t.section} — ${t.description}`, value: t.section }))}
            onChange={v => billForm.setFieldsValue({ tdsSection: v ?? '', tdsRate: ref?.tdsSections.find(t => t.section === v)?.indicativeRate })} />
        </FormItem>
        <FormItem name="tdsRate" label="TDS % (verify)" rules={[numRule(0.01, 30)]}><InputNumber step={0.01} disabled={!tdsSection} /></FormItem>
        <FormItem name="itcEligible" label="Claim ITC" valuePropName="checked"><Switch /></FormItem>
        <FormItem name="reverseCharge" label="Reverse charge" valuePropName="checked"
          tooltip="Tick when the supplier's invoice carries no GST and you pay the tax yourself (for example an unregistered advocate). Pick the GST % that applies."><Switch /></FormItem>
        <SubmitBar>
          <Button variant="primary" type="submit" icon={<Plus className="size-4" />} disabled={busy || !vendors.length}>Create draft bill</Button>
          <Button icon={<Lightbulb className="size-4" />} disabled={busy || !billDesc} onClick={suggest}>Suggest coding</Button>
        </SubmitBar>
      </Form>
      {suggestion && <Alert type="info" className="my-4">{suggestion.reason}{suggestion.matched && suggestion.caveat ? ` ${suggestion.caveat}` : ''} Review before saving.</Alert>}
      <Table<Doc> {...tableProps} className="mt-4" rowKey="id" columns={docColumns('bill')} dataSource={bills} />
    </Panel>

    <Panel title={<><BookOpen className="size-4" />GST summary and financial statements</>} description="Posted journals only · current financial year to date"
      aside={<Button variant="primary" disabled={busy} onClick={loadReports}>Load reports</Button>}>
      {gst && <>
        <Table<GstRow> className="mb-2" size="small" pagination={false} rowKey="key"
          dataSource={[
            { key: 'out', label: 'Outward supplies', h: gst.outwardSupplies },
            { key: 'itc', label: 'Eligible ITC', h: gst.eligibleItc },
            { key: 'net', label: <Strong>Net by head</Strong>, h: gst.netByHead }
          ]}
          columns={[
            { title: 'GST (indicative)', dataIndex: 'label' },
            { title: 'Taxable value', key: 'tv', align: 'right', render: (_, r) => r.h && 'taxableValue' in r.h ? money(r.h.taxableValue) : null },
            { title: 'CGST', key: 'cgst', align: 'right', render: (_, r) => r.h ? money(r.h.cgst) : null },
            { title: 'SGST', key: 'sgst', align: 'right', render: (_, r) => r.h ? money(r.h.sgst) : null },
            { title: 'IGST', key: 'igst', align: 'right', render: (_, r) => r.h ? money(r.h.igst) : null }
          ]} />
        <p className="mb-4 mt-2 text-sm text-gray-500 dark:text-gray-400">{gst.note}</p>
      </>}
      {pnl && <StatementTable title="Profit and loss" rows={[...statementRows(pnl.income, 'i'), ...statementRows(pnl.expenses, 'e', true)]}
        footer={{ label: 'Net profit', amount: money(pnl.netProfit) }} />}
      {sheet && <StatementTable title="Balance sheet"
        rows={[
          ...statementRows(sheet.assets, 'a'),
          { key: 'ta', name: 'Total assets', amount: money(sheet.totalAssets), strong: true },
          ...statementRows(sheet.liabilities, 'l'),
          ...statementRows(sheet.equity, 'q'),
          { key: 'ap', name: 'Accumulated profit (no year-end close yet)', amount: money(sheet.accumulatedProfit) }
        ]}
        footer={{ label: `Liabilities and equity ${sheet.balanced ? '' : '(OUT OF BALANCE)'}`, amount: money(Number(sheet.totalLiabilities) + Number(sheet.totalEquity)) }} />}
    </Panel>
  </>;
}
