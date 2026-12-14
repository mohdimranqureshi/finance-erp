import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { api, money } from './api';
import { Badge, Button, Code, DateInput, Form, FormItem, Input, InputNumber, Muted, Panel, Select, TextArea, Table, useForm, useToastFeed } from './components/ui';
import type { Column } from './components/ui';

type Account = { id: number; code: string; name: string; accountType: string };
type Item = { id: number | null; documentType?: 'INVOICE' | 'BILL' | 'OPENING_BALANCE'; openingItemId?: number | null; number: string; party: string; date: string; dueDate?: string | null; totalAmount: number; outstanding: number; daysOverdue: number; bucket: string };
type OpenItems = { receivables: Item[]; payables: Item[]; totalReceivable: number; totalPayable: number };
type Invoice = { id: number; invoiceNumber?: string; customerName: string; status: string; irn?: string | null };
type Suggestion = { paymentId: number; direction: string; paymentDate: string; amount: number };
type BankLine = { id: number; txnDate: string; description: string; amount: number; matchedPaymentId?: number | null; suggestions?: Suggestion[] };
type Recon = { bookBalance: number; statementBalance: number; difference: number; unmatchedStatementLines: { count: number; total: number }; unmatchedPayments: { count: number; total: number } };
type Period = { id: number; name: string; status: string };
type Schedule = { id: number; invoiceNumber?: string; description: string; totalAmount: number; startDate: string; months: number; recognized: number; remaining: number; deferralJournalStatus: string };
type Sel = { kind: 'receipt' | 'payment'; item: Item };

const today = () => new Date().toISOString().slice(0, 10);
const fyStart = () => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-04-01`; };
const post = <T,>(url: string, body?: unknown) => api<T>(url, { method: 'POST', body: JSON.stringify(body ?? {}) });
const GRID2 = 'grid grid-cols-1 gap-4 md:grid-cols-2 [&>*]:m-0';
const GRID3 = 'grid grid-cols-1 gap-4 md:grid-cols-3 [&>*]:m-0';
const GRID4 = 'grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4 [&>*]:m-0';
const hsnRule = { pattern: /^(\d{4}|\d{6}|\d{8})$/, message: 'Enter a 4, 6 or 8 digit HSN/SAC code' };
const numRule = (min: number, max?: number, whole = false) => ({
  validator: (v: unknown) => {
    const n = Number(v);
    if (whole && !Number.isInteger(n)) return 'Enter a whole number';
    if (n < min) return `Enter ${min} or more`;
    if (max !== undefined && n > max) return `Enter ${max} or less`;
    return undefined;
  }
});

const SubmitBar = ({ children }: { children: ReactNode }) => <div className="col-span-full flex flex-wrap items-center gap-3">{children}</div>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function SettleForm({ sel, busy, onSubmit, onCancel }: { sel: Sel; busy: boolean; onSubmit: (v: any) => unknown; onCancel: () => void }) {
  const form = useForm({ amount: sel.item.outstanding, paymentDate: today() });
  return <Form form={form} onFinish={onSubmit} className={GRID4}>
    <FormItem name="amount" label={`${sel.kind === 'receipt' ? 'Receipt' : 'Payment'} for ${sel.item.number}`} rules={[{ required: true, message: 'Enter an amount' }, numRule(0.01)]}>
      <InputNumber step={1} />
    </FormItem>
    {sel.kind === 'receipt' && <FormItem name="tdsAmount" label="TDS deducted by customer" rules={[numRule(0)]}><InputNumber step={1} /></FormItem>}
    <FormItem name="paymentDate" label="Date" rules={[{ required: true, message: 'Select a date' }]}><DateInput /></FormItem>
    <FormItem name="reference" label="Reference"><Input /></FormItem>
    <SubmitBar>
      <Button variant="primary" type="submit" disabled={busy}>Save</Button>
      <Button onClick={onCancel}>Cancel</Button>
    </SubmitBar>
  </Form>;
}

export default function IndiaOps({ companyId, accounts, onLedgerChanged }: { companyId: number; accounts: Account[]; onLedgerChanged: () => Promise<void> }) {
  const base = `/api/v1/companies/${companyId}`;
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [open, setOpen] = useState<OpenItems | null>(null), [invoices, setInvoices] = useState<Invoice[]>([]), [periods, setPeriods] = useState<Period[]>([]);
  const [sel, setSel] = useState<Sel | null>(null);
  const [lines, setLines] = useState<BankLine[]>([]), [recon, setRecon] = useState<Recon | null>(null);
  const [docInvoice, setDocInvoice] = useState<string | undefined>(), [json, setJson] = useState(''), [irn, setIrn] = useState('');
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const creditForm = useForm<Record<string, any>>({ hsnSac: '998314', gstRate: 18 }), bankForm = useForm(), scheduleForm = useForm({ startDate: today(), months: 12 }), closeForm = useForm();
  const bankId = bankForm.values.bankId as string | undefined;

  const banks = accounts.filter(a => a.accountType === 'ASSET'), equity = accounts.filter(a => a.accountType === 'EQUITY');
  const issued = invoices.filter(i => i.status === 'ISSUED');
  const issuedOptions = issued.map(i => ({ label: `${i.invoiceNumber} — ${i.customerName}`, value: String(i.id) }));
  const accountOptions = (list: Account[]) => list.map(a => ({ label: `${a.code} — ${a.name}`, value: String(a.id) }));

  async function load() {
    const [o, i, p, s] = await Promise.all([api<OpenItems>(`${base}/open-items`), api<Invoice[]>(`${base}/sales-invoices`), api<Period[]>(`${base}/periods`), api<Schedule[]>(`${base}/revenue-schedules`)]);
    setOpen(o); setInvoices(i); setPeriods(p); setSchedules(s);
  }
  useEffect(() => { load().catch(e => setError(e.message)); }, [companyId]);
  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(''); setMessage('');
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : 'Unexpected error'); } finally { setBusy(false); }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const settle = (v: any) => run(async () => {
    if (!sel) return;
    const body = { paymentDate: v.paymentDate, amount: Number(v.amount), tdsAmount: sel.kind === 'receipt' && v.tdsAmount ? Number(v.tdsAmount) : undefined, reference: v.reference || undefined };
    const suffix = sel.kind === 'receipt' ? 'receipts' : 'payments';
    // Opening-balance rows have no invoice/bill id; they are settled through the opening item itself.
    const path = sel.item.documentType === 'OPENING_BALANCE'
      ? `opening-balances/items/${sel.item.openingItemId}/${suffix}`
      : `${sel.kind === 'receipt' ? 'sales-invoices' : 'purchase-bills'}/${sel.item.id}/${suffix}`;
    await post(`${base}/${path}`, body);
    setSel(null); await load(); await onLedgerChanged();
    setMessage('Recorded. A draft journal now needs independent approval before it reaches the ledger.');
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const creditNote = (v: any) => run(async () => {
    await post(`${base}/sales-invoices/${v.invoiceId}/credit-notes`, { noteDate: today(), reason: v.reason, lines: [{ description: v.description, hsnSac: v.hsnSac, quantity: 1, unitPrice: Number(v.unitPrice), gstRate: Number(v.gstRate) }] });
    creditForm.setFieldsValue({ reason: '', description: '', unitPrice: undefined }); await load(); await onLedgerChanged(); setMessage('Credit note created with a draft journal for approval.');
  });
  const refreshBank = async () => {
    if (!bankId) return;
    setLines(await api<BankLine[]>(`${base}/bank/statement-lines?bankAccountId=${bankId}&unmatchedOnly=true`));
    setRecon(await api<Recon>(`${base}/bank/reconciliation?bankAccountId=${bankId}&asOf=${today()}`));
  };
  const importCsv = (v: { rows?: string }) => run(async () => {
    const rows = (v.rows ?? '').split('\n').map(r => r.trim()).filter(Boolean).map(r => {
      const [date, description, amt, reference] = r.split(',').map(s => s.trim());
      const amountNum = Number(amt);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(amountNum) || amountNum === 0) throw new Error(`Bad row: ${r}`);
      return { date, description, amount: amountNum, reference: reference || undefined };
    });
    const r = await post<{ imported: number }>(`${base}/bank/statement-lines`, { bankAccountId: Number(bankId), lines: rows });
    bankForm.setFieldValue('rows', ''); await refreshBank(); setMessage(`${r.imported} statement lines imported.`);
  });
  const match = (lineId: number, paymentId: number) => run(async () => { await post(`${base}/bank/statement-lines/${lineId}/match`, { paymentId }); await refreshBank(); setMessage('Matched.'); });
  const gstr1 = () => run(async () => setJson(JSON.stringify(await api(`${base}/gst/gstr1?from=${fyStart()}&to=${today()}`), null, 2)));
  const eInvoice = () => run(async () => setJson(JSON.stringify(await api(`${base}/sales-invoices/${docInvoice}/e-invoice-payload`), null, 2)));
  const recordIrn = () => run(async () => { await post(`${base}/sales-invoices/${docInvoice}/irn`, { irn: irn.trim() }); setIrn(''); await load(); setMessage('IRN recorded.'); });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const createSchedule = (v: any) => run(async () => {
    await post(`${base}/sales-invoices/${v.invoiceId}/revenue-schedule`, { startDate: v.startDate, months: Number(v.months) });
    await load(); await onLedgerChanged(); setMessage('Schedule created. Approve and post the deferral journal before recognition can run.');
  });
  const recognise = () => run(async () => {
    const r = await post<{ draftJournalsCreated: number; skipped: number }>(`${base}/revenue-schedules/recognize`, { asOf: today() });
    await load(); await onLedgerChanged(); setMessage(`${r.draftJournalsCreated} recognition journals drafted, ${r.skipped} skipped (closed period).`);
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const closeYear = (v: any) => run(async () => {
    const r = await post<{ journalId: number; netProfit: number }>(`${base}/year-end/closing-journal`, { periodId: Number(v.periodId), reservesAccountId: Number(v.reservesAccountId) });
    await onLedgerChanged(); setMessage(`Closing journal #${r.journalId} drafted (net ${money(r.netProfit)}). Approve and post it, then close the period.`);
  });

  const tableProps = { pagination: { pageSize: 10, hideOnSinglePage: true } };
  const itemColumns = (title: string, kind: 'receipt' | 'payment'): Column<Item>[] => [
    { title, key: 'number', render: (_, r) => <Code>{r.number}</Code> },
    { title: 'Party', dataIndex: 'party' },
    { title: 'Due', key: 'due', render: (_, r) => r.dueDate || r.date },
    { title: 'Ageing', key: 'bucket', render: (_, r) => <Badge>{r.bucket}</Badge> },
    { title: 'Outstanding', key: 'outstanding', align: 'right', render: (_, r) => money(r.outstanding) },
    { title: 'Action', key: 'action', render: (_, r) => <Button size="sm" variant="primary" disabled={busy} onClick={() => setSel({ kind, item: r })}>{kind === 'receipt' ? 'Record receipt' : 'Record payment'}</Button> }
  ];
  const itemTable = (title: string, rows: Item[], kind: 'receipt' | 'payment') =>
    <Table<Item> {...tableProps} className="mt-4" rowKey={r => r.documentType === 'OPENING_BALANCE' ? `ob-${r.openingItemId}` : String(r.id)} columns={itemColumns(title, kind)} dataSource={rows} />;
  const bankColumns: Column<BankLine>[] = [
    { title: 'Date', dataIndex: 'txnDate' },
    { title: 'Description', dataIndex: 'description' },
    { title: 'Amount', key: 'amount', align: 'right', render: (_, l) => money(l.amount) },
    {
      title: 'Suggested match', key: 'match', render: (_, l) => l.suggestions?.length
        ? <div className="flex flex-wrap gap-2">{l.suggestions.map(s => <Button key={s.paymentId} size="sm" variant="primary" disabled={busy} onClick={() => match(l.id, s.paymentId)}>Match {s.direction.toLowerCase()} #{s.paymentId}</Button>)}</div>
        : <Muted>No posted payment with this amount within 5 days</Muted>
    }
  ];
  const scheduleColumns: Column<Schedule>[] = [
    { title: 'Invoice', key: 'invoice', render: (_, s) => <Code>{s.invoiceNumber}</Code> },
    { title: 'Description', dataIndex: 'description' },
    { title: 'Term', key: 'term', render: (_, s) => `${s.months} mo from ${s.startDate}` },
    { title: 'Total', key: 'total', align: 'right', render: (_, s) => money(s.totalAmount) },
    { title: 'Recognised', key: 'recognized', align: 'right', render: (_, s) => money(s.recognized) },
    { title: 'Deferred balance', key: 'remaining', align: 'right', render: (_, s) => money(s.remaining) },
    { title: 'Deferral journal', key: 'journal', render: (_, s) => <Badge>{s.deferralJournalStatus}</Badge> }
  ];

  useToastFeed(error, message);
  return <>
    <p className="mt-6 text-sm font-semibold text-gray-500 dark:text-gray-400">INDIA · SETTLEMENT · RECONCILIATION · COMPLIANCE DATA</p>
    <Panel title="Receivables and payables" description="Receipts support TDS deducted by the customer; payments post as drafts for approval"
      aside={open ? <Badge>{`${money(open.totalReceivable)} due / ${money(open.totalPayable)} payable`}</Badge> : null}>
      {sel && <SettleForm key={`${sel.kind}-${sel.item.documentType}-${sel.item.openingItemId ?? sel.item.id}`} sel={sel} busy={busy} onSubmit={settle} onCancel={() => setSel(null)} />}
      {open && itemTable('Invoice', open.receivables, 'receipt')}{open && itemTable('Vendor bill', open.payables, 'payment')}
    </Panel>

    <Panel title="Credit note" description="Reverses revenue and GST against an issued invoice">
      <Form form={creditForm} onFinish={creditNote} className={GRID4}>
        <FormItem name="invoiceId" label="Invoice" rules={[{ required: true, message: 'Select an invoice' }]}><Select placeholder="Select" options={issuedOptions} /></FormItem>
        <FormItem name="reason" label="Reason" rules={[{ required: true, message: 'Enter a reason' }]}><Input /></FormItem>
        <FormItem name="description" label="Description" rules={[{ required: true, message: 'Enter a description' }]}><Input /></FormItem>
        <FormItem name="hsnSac" label="HSN/SAC" rules={[{ required: true, message: 'Enter HSN/SAC' }, hsnRule]}><Input /></FormItem>
        <FormItem name="unitPrice" label="Amount before GST" rules={[{ required: true, message: 'Enter an amount' }, numRule(0.01)]}><InputNumber step={1} /></FormItem>
        <FormItem name="gstRate" label="GST %" rules={[{ required: true, message: 'Enter a GST rate' }, numRule(0)]}><InputNumber step={1} /></FormItem>
        <SubmitBar><Button variant="primary" type="submit" disabled={busy}>Create credit note</Button></SubmitBar>
      </Form>
    </Panel>

    <Panel title="Bank reconciliation" description={<>Paste statement rows as <Code>YYYY-MM-DD,description,amount,reference</Code> (deposits positive, withdrawals negative)</>}>
      <Form form={bankForm} onFinish={importCsv} className={GRID3}>
        <FormItem name="bankId" label="Bank account" rules={[{ required: true, message: 'Select a bank account' }]}><Select placeholder="Select" options={accountOptions(banks)} /></FormItem>
        <FormItem name="rows" label="Statement rows" className="md:col-span-2" rules={[{ required: true, message: 'Paste statement rows' }]}><TextArea rows={3} /></FormItem>
        <SubmitBar>
          <Button variant="primary" type="submit" disabled={busy}>Import rows</Button>
          <Button disabled={busy || !bankId} onClick={() => run(refreshBank)}>Load unmatched</Button>
        </SubmitBar>
      </Form>
      {recon && <p className="my-4 text-sm text-gray-500 dark:text-gray-400">Book {money(recon.bookBalance)} · Statement {money(recon.statementBalance)} · Difference {money(recon.difference)} · {recon.unmatchedStatementLines.count} unmatched statement lines · {recon.unmatchedPayments.count} unmatched ledger payments. Opening balance is not tracked.</p>}
      <Table<BankLine> {...tableProps} className="mt-4" rowKey="id" columns={bankColumns} dataSource={lines} />
    </Panel>

    <Panel title="GST filing data, e-invoice and e-way bill" description="Payloads are generated for review; nothing is sent to the government portals">
      <div className="flex flex-wrap items-end gap-4">
        <Button disabled={busy} onClick={gstr1} variant="primary">GSTR-1 working data (FY to date)</Button>
        <FormItem label="Invoice" className="w-full sm:w-60">
          <Select placeholder="Select" value={docInvoice} onChange={setDocInvoice} allowClear
            options={issued.map(i => ({ label: `${i.invoiceNumber} — ${i.customerName}${i.irn ? ' (IRN recorded)' : ''}`, value: String(i.id) }))} />
        </FormItem>
        <Button disabled={busy || !docInvoice} onClick={eInvoice}>E-invoice payload</Button>
        <FormItem label="IRN from the portal" className="w-full sm:w-72">
          <Input value={irn} maxLength={64} onChange={setIrn} />
        </FormItem>
        <Button disabled={busy || !docInvoice || irn.length !== 64} onClick={recordIrn}>Record IRN</Button>
      </div>
      {json && <pre className="mt-4 max-h-80 overflow-auto rounded-lg bg-gray-50 p-4 text-theme-xs text-gray-800 dark:bg-white/[0.03] dark:text-gray-300">{json}</pre>}
    </Panel>

    <Panel title="Revenue recognition" description="Defers an invoice's taxable value, then recognises it monthly (straight-line, full month from the start month)"
      aside={<Button variant="primary" disabled={busy} onClick={recognise}>Recognise due revenue</Button>}>
      <Form form={scheduleForm} onFinish={createSchedule} className={GRID3}>
        <FormItem name="invoiceId" label="Invoice" rules={[{ required: true, message: 'Select an invoice' }]}><Select placeholder="Select" options={issuedOptions} /></FormItem>
        <FormItem name="startDate" label="Start date" rules={[{ required: true, message: 'Select a date' }]}><DateInput /></FormItem>
        <FormItem name="months" label="Months" rules={[{ required: true, message: 'Enter the number of months' }, numRule(1, 120, true)]}><InputNumber step={1} min={1} max={120} /></FormItem>
        <SubmitBar><Button variant="primary" type="submit" disabled={busy}>Create schedule</Button></SubmitBar>
      </Form>
      <Table<Schedule> {...tableProps} className="mt-4" rowKey="id" columns={scheduleColumns} dataSource={schedules} />
    </Panel>

    <Panel title="Year-end close" description="Drafts the entry moving profit or loss to reserves. Approve and post it, then close the period.">
      <Form form={closeForm} onFinish={closeYear} className={GRID2}>
        <FormItem name="periodId" label="Period" rules={[{ required: true, message: 'Select a period' }]}>
          <Select placeholder="Select" options={periods.filter(p => p.status === 'OPEN').map(p => ({ label: p.name, value: String(p.id) }))} />
        </FormItem>
        <FormItem name="reservesAccountId" label="Reserves account" rules={[{ required: true, message: 'Select a reserves account' }]}><Select placeholder="Select" options={accountOptions(equity)} /></FormItem>
        <SubmitBar><Button variant="primary" type="submit" disabled={busy}>Draft closing journal</Button></SubmitBar>
      </Form>
    </Panel>
  </>;
}
