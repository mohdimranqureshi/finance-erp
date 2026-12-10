import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import dayjs from 'dayjs';
import { Button, Space, Table, Tag, Typography } from 'antd';
import { AccountBookOutlined, BankOutlined, BulbOutlined, EditOutlined, FileTextOutlined, PlusOutlined, TeamOutlined } from '@ant-design/icons';
import { ProForm, ProFormDatePicker, ProFormDigit, ProFormSelect, ProFormSwitch, ProFormText, ProTable } from '@ant-design/pro-components';
import type { ProColumns } from '@ant-design/pro-components';
import { api, money } from './api';
import { useToastFeed } from './toast';
import { Alert, Panel } from './ui';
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

const today = () => new Date().toISOString().slice(0, 10);
const fyStart = () => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-04-01`; };
const upper = (v?: string) => v?.toUpperCase();
const col = { xs: 24, md: 12, xl: 6 };
const hsnRule = { pattern: /^(\d{4}|\d{6}|\d{8})$/, message: 'Enter a 4, 6 or 8 digit HSN/SAC code' };
const pinRule = { pattern: /^[1-9][0-9]{5}$/, message: 'Enter a valid 6 digit PIN code' };

function StatementTable({ title, rows, footer }: { title: string; rows: StatementRow[]; footer: { label: ReactNode; amount: ReactNode } }) {
  return <Table<StatementRow> style={{ marginBlockEnd: 16 }} size="small" bordered pagination={false} rowKey="key" dataSource={rows}
    title={() => <Typography.Text strong>{title}</Typography.Text>}
    columns={[
      { title: 'Code', dataIndex: 'code', width: 120, render: (v: string | undefined) => v ? <Typography.Text code>{v}</Typography.Text> : null },
      { title: 'Account', dataIndex: 'name', render: (v: ReactNode, r: StatementRow) => r.strong ? <Typography.Text strong>{v}</Typography.Text> : v },
      { title: 'Amount', dataIndex: 'amount', align: 'right', render: (v: ReactNode, r: StatementRow) => r.strong ? <Typography.Text strong>{v}</Typography.Text> : v }
    ]}
    summary={() => <Table.Summary.Row>
      <Table.Summary.Cell index={0} colSpan={2}><Typography.Text strong>{footer.label}</Typography.Text></Table.Summary.Cell>
      <Table.Summary.Cell index={2} align="right"><Typography.Text strong>{footer.amount}</Typography.Text></Table.Summary.Cell>
    </Table.Summary.Row>} />;
}

export default function IndiaModule({ companyId, accounts, onLedgerChanged }: { companyId: number; accounts: Account[]; onLedgerChanged: () => Promise<void> }) {
  const base = `/api/v1/companies/${companyId}`;
  const [ref, setRef] = useState<Reference | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [parties, setParties] = useState<Party[]>([]), [invoices, setInvoices] = useState<Doc[]>([]), [bills, setBills] = useState<Doc[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [gst, setGst] = useState<GstSummary | null>(null), [pnl, setPnl] = useState<Pnl | null>(null), [sheet, setSheet] = useState<Sheet | null>(null);
  const [profileForm] = ProForm.useForm(), [partyForm] = ProForm.useForm(), [invoiceForm] = ProForm.useForm(), [billForm] = ProForm.useForm();
  const tcsSection = ProForm.useWatch('tcsSection', invoiceForm) as string | undefined;
  const tdsSection = ProForm.useWatch('tdsSection', billForm) as string | undefined;
  const billDesc = ProForm.useWatch('description', billForm) as string | undefined;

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
  const createInvoice = (v: any) => run(async () => {
    await post(`${base}/sales-invoices`, { customerId: Number(v.customerId), invoiceDate: v.invoiceDate, tcsSection: v.tcsSection || null, tcsRate: v.tcsSection ? Number(v.tcsRate ?? 0) : null, lines: [{ description: v.description, hsnSac: v.hsnSac, quantity: Number(v.quantity), unitPrice: Number(v.unitPrice), gstRate: Number(v.gstRate) }] });
    invoiceForm.setFieldsValue({ description: '', unitPrice: undefined, tcsSection: '', tcsRate: undefined }); await load(); setMessage('Draft invoice created with GST computed by place of supply.');
  });
  const issueInvoice = (id: number) => run(async () => {
    const d = await post(`${base}/sales-invoices/${id}/issue`);
    await load(); await onLedgerChanged(); setMessage(`Issued ${d.invoiceNumber}. A draft journal #${d.journalEntryId} now needs independent approval.`);
  });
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
    const vendor = parties.find(p => String(p.id) === String(billForm.getFieldValue('vendorId') ?? ''));
    const s = await api<Suggestion>(`${base}/ai/suggest-bill-coding`, { method: 'POST', body: JSON.stringify({ description: billForm.getFieldValue('description'), vendorName: vendor?.name }) });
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

  const docColumns = (kind: 'sale' | 'bill'): ProColumns<Doc>[] => [
    { title: kind === 'sale' ? 'Invoice' : 'Vendor invoice', key: 'number', render: (_, d) => <Typography.Text code>{kind === 'sale' ? d.invoiceNumber || `Draft #${d.id}` : d.vendorInvoiceNumber}</Typography.Text> },
    { title: 'Date', key: 'date', render: (_, d) => kind === 'sale' ? d.invoiceDate : d.billDate },
    { title: kind === 'sale' ? 'Customer' : 'Vendor', key: 'party', render: (_, d) => kind === 'sale' ? d.customerName : d.vendorName },
    {
      title: 'Tax', key: 'tax', render: (_, d) => <Space size={4} wrap>
        <Tag>{d.supplyType === 'INTER_STATE' ? 'IGST' : 'CGST+SGST'}</Tag>
        {d.reverseCharge && <Tag>RCM</Tag>}
        {!!Number(d.tcsAmount) && <Tag>TCS {money(Number(d.tcsAmount))}</Tag>}
      </Space>
    },
    { title: 'Taxable', key: 'taxable', align: 'right', render: (_, d) => money(d.taxableAmount) },
    { title: 'GST', key: 'gst', align: 'right', render: (_, d) => money(Number(d.cgstAmount) + Number(d.sgstAmount) + Number(d.igstAmount)) },
    ...(kind === 'bill' ? [{ title: 'TDS', key: 'tds', align: 'right' as const, render: (_: ReactNode, d: Doc) => money(d.tdsAmount || 0) }] : []),
    { title: 'Total', key: 'total', align: 'right', render: (_, d) => money(d.totalAmount) },
    {
      title: 'Action', key: 'action', render: (_, d) => d.status === 'DRAFT'
        ? <Button size="small" type="primary" disabled={busy} onClick={() => kind === 'sale' ? issueInvoice(d.id) : bookBill(d.id)}>{kind === 'sale' ? 'Issue' : 'Book'}</Button>
        : <Typography.Text type="secondary">Journal #{d.journalEntryId} {d.journalStatus}</Typography.Text>
    }
  ];
  const partyColumns: ProColumns<Party>[] = [
    { title: 'Name', dataIndex: 'name' },
    { title: 'Type', key: 'type', render: (_, p) => <Tag>{p.partyType}</Tag> },
    { title: 'GSTIN', key: 'gstin', render: (_, p) => p.gstin ? <Typography.Text code>{p.gstin}</Typography.Text> : <Typography.Text code>Unregistered</Typography.Text> },
    { title: 'State', key: 'state', render: (_, p) => stateName(p.stateCode) },
    { title: 'Action', key: 'action', render: (_, p) => <Button size="small" icon={<EditOutlined />} disabled={busy} onClick={() => editParty(p)}>Edit</Button> }
  ];
  const tableProps = { search: false as const, options: false as const, toolBarRender: false as const, pagination: { pageSize: 10, hideOnSinglePage: true } };
  const submitBar = (buttons: ReactNode) => ({ render: () => <Space wrap>{buttons}</Space> });

  const statementRows = (rows: Row[], prefix: string, negate = false): StatementRow[] =>
    rows.map(r => ({ key: `${prefix}-${r.accountId}`, code: r.code, name: r.name, amount: negate ? `(${money(r.amount)})` : money(r.amount) }));

  useToastFeed(error, message);
  return <>
    <Typography.Text strong type="secondary" style={{ display: 'block', marginBlockStart: 24 }}>INDIA · GST · TDS</Typography.Text>
    <Panel title="India GST profile" description="GSTIN is validated with its checksum; the state drives CGST/SGST vs IGST" aside={<Tag>GST</Tag>}>
      <ProForm form={profileForm} layout="vertical" grid rowProps={{ gutter: 16 }} onFinish={async v => { await saveProfile(v); }}
        submitter={submitBar(<>
          <Button type="primary" htmlType="submit" disabled={busy}>Save profile</Button>
          <Button icon={<BankOutlined />} disabled={busy} onClick={seedChart}>Set up Indian chart of accounts</Button>
        </>)}>
        <ProFormText name="gstin" label="GSTIN (blank if unregistered)" colProps={col} normalize={upper} placeholder="27AAPFU0939F1ZV" fieldProps={{ maxLength: 15 }} />
        <ProFormText name="pan" label="PAN" colProps={col} normalize={upper} fieldProps={{ maxLength: 10 }} />
        <ProFormText name="tan" label="TAN (for TDS returns)" colProps={col} normalize={upper} placeholder="MUMA12345B" fieldProps={{ maxLength: 10 }}
          rules={[{ pattern: /^[A-Z]{4}[0-9]{5}[A-Z]$/, message: 'Enter a valid TAN' }]} />
        <ProFormSelect name="stateCode" label="State" colProps={col} placeholder="Select state" options={stateOptions} fieldProps={{ showSearch: true, optionFilterProp: 'label' }}
          rules={[{ required: true, message: 'Select a state' }]} />
        <ProFormText name="addressLine" label="Address" colProps={col} fieldProps={{ maxLength: 200 }} />
        <ProFormText name="city" label="City" colProps={col} fieldProps={{ maxLength: 100 }} />
        <ProFormText name="pincode" label="PIN code" colProps={col} fieldProps={{ maxLength: 6 }} rules={[pinRule]} />
      </ProForm>
    </Panel>

    <Panel title={<Space><TeamOutlined />Customers and vendors</Space>} description={`${customers.length} customers · ${vendors.length} vendors`}>
      <ProForm form={partyForm} layout="vertical" grid rowProps={{ gutter: 16 }} initialValues={{ partyType: 'CUSTOMER' }} onFinish={async v => { await addParty(v); }}
        submitter={submitBar(<>
          <Button type="primary" htmlType="submit" disabled={busy} icon={editingId === null ? <PlusOutlined /> : <EditOutlined />}>{editingId === null ? 'Add party' : 'Update party'}</Button>
          {editingId !== null && <Button disabled={busy} onClick={resetPartyForm}>Cancel</Button>}
        </>)}>
        <ProFormSelect name="partyType" label="Type" colProps={col} allowClear={false} disabled={editingId !== null} options={['CUSTOMER', 'VENDOR']} />
        <ProFormText name="name" label="Name" colProps={col} rules={[{ required: true, message: 'Enter a name' }]} />
        <ProFormText name="gstin" label="GSTIN" colProps={col} normalize={upper} fieldProps={{ maxLength: 15 }} />
        <ProFormSelect name="stateCode" label="State" colProps={col} placeholder="Select state" options={stateOptions} fieldProps={{ showSearch: true, optionFilterProp: 'label' }}
          rules={[{ required: true, message: 'Select a state' }]} />
        <ProFormText name="email" label="Email" colProps={col} fieldProps={{ maxLength: 254 }} rules={[{ type: 'email', message: 'Enter a valid email' }]} />
        <ProFormText name="addressLine" label="Address" colProps={col} fieldProps={{ maxLength: 200 }} />
        <ProFormText name="city" label="City" colProps={col} fieldProps={{ maxLength: 100 }} />
        <ProFormText name="pincode" label="PIN code" colProps={col} fieldProps={{ maxLength: 6 }} rules={[pinRule]} />
      </ProForm>
      <ProTable<Party> {...tableProps} rowKey="id" columns={partyColumns} dataSource={parties} />
    </Panel>

    <Panel title={<Space><FileTextOutlined />GST sales invoices</Space>} description="Issuing assigns a gapless number and creates a draft journal for maker-checker approval" aside={<Tag>{invoices.length}</Tag>}>
      <InvoiceUpload companyId={companyId} kind="sale" parties={customers} busy={busy} run={run} onCreated={afterUpload} />
      <ProForm form={invoiceForm} layout="vertical" grid rowProps={{ gutter: 16 }} onFinish={async v => { await createInvoice(v); }}
        initialValues={{ invoiceDate: dayjs(today()), hsnSac: '998314', quantity: 1, gstRate: 18, tcsSection: '' }}
        submitter={submitBar(<Button type="primary" htmlType="submit" icon={<PlusOutlined />} disabled={busy || !customers.length}>Create draft invoice</Button>)}>
        <ProFormSelect name="customerId" label="Customer" colProps={col} placeholder="Select" options={partyOptions(customers)} rules={[{ required: true, message: 'Select a customer' }]} fieldProps={{ showSearch: true, optionFilterProp: 'label' }} />
        <ProFormDatePicker name="invoiceDate" label="Date" colProps={col} rules={[{ required: true, message: 'Select a date' }]} />
        <ProFormText name="description" label="Description" colProps={col} rules={[{ required: true, message: 'Enter a description' }]} />
        <ProFormText name="hsnSac" label="HSN/SAC" colProps={col} rules={[{ required: true, message: 'Enter HSN/SAC' }, hsnRule]} />
        <ProFormDigit name="quantity" label="Qty" colProps={col} min={0.0001} fieldProps={{ step: 1, precision: undefined }} rules={[{ required: true, message: 'Enter a quantity' }]} />
        <ProFormDigit name="unitPrice" label="Unit price" colProps={col} min={0.01} fieldProps={{ step: 1, precision: undefined }} rules={[{ required: true, message: 'Enter a unit price' }]} />
        <ProFormSelect name="gstRate" label="GST %" colProps={col} allowClear={false} options={rateOptions} />
        <ProFormSelect name="tcsSection" label="TCS (206C)" colProps={col} allowClear={false}
          options={[{ label: 'None', value: '' }, ...(ref?.tcsSections || []).map(t => ({ label: t.description, value: t.section }))]}
          fieldProps={{ onChange: (v: string) => invoiceForm.setFieldValue('tcsRate', ref?.tcsSections?.find(t => t.section === v)?.indicativeRate) }} />
        <ProFormDigit name="tcsRate" label="TCS % (verify)" colProps={col} min={0.001} max={20} fieldProps={{ step: 0.001, precision: undefined, disabled: !tcsSection }} />
      </ProForm>
      <ProTable<Doc> {...tableProps} rowKey="id" columns={docColumns('sale')} dataSource={invoices} />
    </Panel>

    <Panel title={<Space><AccountBookOutlined />Purchase bills (ITC and TDS)</Space>} description="Duplicate vendor invoice numbers are rejected" aside={<Tag>{bills.length}</Tag>}>
      <InvoiceUpload companyId={companyId} kind="bill" parties={vendors} busy={busy} run={run} onCreated={afterUpload} />
      <ProForm form={billForm} layout="vertical" grid rowProps={{ gutter: 16 }} onFinish={async v => { await createBill(v); }}
        initialValues={{ billDate: dayjs(today()), hsnSac: '998311', gstRate: 18, expenseAccountId: '', tdsSection: '', itcEligible: true, reverseCharge: false }}
        submitter={submitBar(<>
          <Button type="primary" htmlType="submit" icon={<PlusOutlined />} disabled={busy || !vendors.length}>Create draft bill</Button>
          <Button icon={<BulbOutlined />} disabled={busy || !billDesc} onClick={suggest}>Suggest coding</Button>
        </>)}>
        <ProFormSelect name="vendorId" label="Vendor" colProps={col} placeholder="Select" options={partyOptions(vendors)} rules={[{ required: true, message: 'Select a vendor' }]} fieldProps={{ showSearch: true, optionFilterProp: 'label' }} />
        <ProFormText name="vendorInvoiceNumber" label="Vendor invoice no." colProps={col} rules={[{ required: true, message: 'Enter the vendor invoice number' }]} />
        <ProFormDatePicker name="billDate" label="Date" colProps={col} rules={[{ required: true, message: 'Select a date' }]} />
        <ProFormText name="description" label="Description" colProps={col} rules={[{ required: true, message: 'Enter a description' }]} />
        <ProFormText name="hsnSac" label="HSN/SAC" colProps={col} rules={[{ required: true, message: 'Enter HSN/SAC' }, hsnRule]} />
        <ProFormDigit name="unitPrice" label="Amount before GST" colProps={col} min={0.01} fieldProps={{ step: 1, precision: undefined }} rules={[{ required: true, message: 'Enter an amount' }]} />
        <ProFormSelect name="gstRate" label="GST %" colProps={col} allowClear={false} options={rateOptions} />
        <ProFormSelect name="expenseAccountId" label="Expense account" colProps={col} allowClear={false} fieldProps={{ showSearch: true, optionFilterProp: 'label' }}
          options={[{ label: 'Default purchases', value: '' }, ...expenseAccounts.map(a => ({ label: `${a.code} — ${a.name}`, value: String(a.id) }))]} />
        <ProFormSelect name="tdsSection" label="TDS section" colProps={col} allowClear={false}
          options={[{ label: 'None', value: '' }, ...(ref?.tdsSections || []).map(t => ({ label: `${t.section} — ${t.description}`, value: t.section }))]}
          fieldProps={{ onChange: (v: string) => billForm.setFieldValue('tdsRate', ref?.tdsSections.find(t => t.section === v)?.indicativeRate) }} />
        <ProFormDigit name="tdsRate" label="TDS % (verify)" colProps={col} min={0.01} max={30} fieldProps={{ step: 0.01, precision: undefined, disabled: !tdsSection }} />
        <ProFormSwitch name="itcEligible" label="Claim ITC" colProps={col} />
        <ProFormSwitch name="reverseCharge" label="Reverse charge" colProps={col}
          tooltip="Tick when the supplier's invoice carries no GST and you pay the tax yourself (for example an unregistered advocate). Pick the GST % that applies." />
      </ProForm>
      {suggestion && <Alert kind="info">{suggestion.reason}{suggestion.matched && suggestion.caveat ? ` ${suggestion.caveat}` : ''} Review before saving.</Alert>}
      <ProTable<Doc> {...tableProps} rowKey="id" columns={docColumns('bill')} dataSource={bills} />
    </Panel>

    <Panel title="GST summary and financial statements" description="Posted journals only · current financial year to date"
      aside={<Button type="primary" disabled={busy} onClick={loadReports}>Load reports</Button>}>
      {gst && <>
        <Table<{ key: string; label: ReactNode; h?: Heads | { cgst: number; sgst: number; igst: number } }> style={{ marginBlockEnd: 8 }} size="small" bordered pagination={false} rowKey="key"
          dataSource={[
            { key: 'out', label: 'Outward supplies', h: gst.outwardSupplies },
            { key: 'itc', label: 'Eligible ITC', h: gst.eligibleItc },
            { key: 'net', label: <Typography.Text strong>Net by head</Typography.Text>, h: gst.netByHead }
          ]}
          columns={[
            { title: 'GST (indicative)', dataIndex: 'label' },
            { title: 'Taxable value', key: 'tv', align: 'right', render: (_, r) => r.h && 'taxableValue' in r.h ? money(r.h.taxableValue) : null },
            { title: 'CGST', key: 'cgst', align: 'right', render: (_, r) => r.h ? money(r.h.cgst) : null },
            { title: 'SGST', key: 'sgst', align: 'right', render: (_, r) => r.h ? money(r.h.sgst) : null },
            { title: 'IGST', key: 'igst', align: 'right', render: (_, r) => r.h ? money(r.h.igst) : null }
          ]} />
        <Typography.Paragraph type="secondary">{gst.note}</Typography.Paragraph>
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
