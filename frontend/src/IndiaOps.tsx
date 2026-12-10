import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import dayjs from 'dayjs';
import { Button, Form, Input, Select, Space, Tag, Typography } from 'antd';
import { ProForm, ProFormDatePicker, ProFormDigit, ProFormSelect, ProFormText, ProFormTextArea, ProTable } from '@ant-design/pro-components';
import type { ProColumns } from '@ant-design/pro-components';
import { api, money } from './api';
import { useToastFeed } from './toast';
import { Panel } from './ui';

type Account = { id: number; code: string; name: string; accountType: string };
type Item = { id: number | null; documentType?: 'INVOICE' | 'BILL' | 'OPENING_BALANCE'; openingItemId?: number | null; number: string; party: string; date: string; dueDate?: string | null; totalAmount: number; outstanding: number; daysOverdue: number; bucket: string };
type OpenItems = { receivables: Item[]; payables: Item[]; totalReceivable: number; totalPayable: number };
type Invoice = { id: number; invoiceNumber?: string; customerName: string; status: string; irn?: string | null };
type Suggestion = { paymentId: number; direction: string; paymentDate: string; amount: number };
type BankLine = { id: number; txnDate: string; description: string; amount: number; matchedPaymentId?: number | null; suggestions?: Suggestion[] };
type Recon = { bookBalance: number; statementBalance: number; difference: number; unmatchedStatementLines: { count: number; total: number }; unmatchedPayments: { count: number; total: number } };
type Period = { id: number; name: string; status: string };
type Schedule = { id: number; invoiceNumber?: string; description: string; totalAmount: number; startDate: string; months: number; recognized: number; remaining: number; deferralJournalStatus: string };

const today = () => new Date().toISOString().slice(0, 10);
const fyStart = () => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-04-01`; };
const post = <T,>(url: string, body?: unknown) => api<T>(url, { method: 'POST', body: JSON.stringify(body ?? {}) });
const col = { xs: 24, md: 12, xl: 6 };
const hsnRule = { pattern: /^(\d{4}|\d{6}|\d{8})$/, message: 'Enter a 4, 6 or 8 digit HSN/SAC code' };

export default function IndiaOps({ companyId, accounts, onLedgerChanged }: { companyId: number; accounts: Account[]; onLedgerChanged: () => Promise<void> }) {
  const base = `/api/v1/companies/${companyId}`;
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [open, setOpen] = useState<OpenItems | null>(null), [invoices, setInvoices] = useState<Invoice[]>([]), [periods, setPeriods] = useState<Period[]>([]);
  const [sel, setSel] = useState<{ kind: 'receipt' | 'payment'; item: Item } | null>(null);
  const [lines, setLines] = useState<BankLine[]>([]), [recon, setRecon] = useState<Recon | null>(null);
  const [docInvoice, setDocInvoice] = useState<string | undefined>(), [json, setJson] = useState(''), [irn, setIrn] = useState('');
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [creditForm] = ProForm.useForm(), [bankForm] = ProForm.useForm(), [scheduleForm] = ProForm.useForm(), [closeForm] = ProForm.useForm();
  const bankId = ProForm.useWatch('bankId', bankForm) as string | undefined;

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
  const createSchedule = (v: any) => run(async () => {
    await post(`${base}/sales-invoices/${v.invoiceId}/revenue-schedule`, { startDate: v.startDate, months: Number(v.months) });
    await load(); await onLedgerChanged(); setMessage('Schedule created. Approve and post the deferral journal before recognition can run.');
  });
  const recognise = () => run(async () => {
    const r = await post<{ draftJournalsCreated: number; skipped: number }>(`${base}/revenue-schedules/recognize`, { asOf: today() });
    await load(); await onLedgerChanged(); setMessage(`${r.draftJournalsCreated} recognition journals drafted, ${r.skipped} skipped (closed period).`);
  });
  const closeYear = (v: any) => run(async () => {
    const r = await post<{ journalId: number; netProfit: number }>(`${base}/year-end/closing-journal`, { periodId: Number(v.periodId), reservesAccountId: Number(v.reservesAccountId) });
    await onLedgerChanged(); setMessage(`Closing journal #${r.journalId} drafted (net ${money(r.netProfit)}). Approve and post it, then close the period.`);
  });

  const tableProps = { search: false as const, options: false as const, toolBarRender: false as const, pagination: { pageSize: 10, hideOnSinglePage: true } };
  const submitBar = (buttons: ReactNode) => ({ render: () => <Space wrap>{buttons}</Space> });
  const itemColumns = (title: string, kind: 'receipt' | 'payment'): ProColumns<Item>[] => [
    { title, key: 'number', render: (_, r) => <Typography.Text code>{r.number}</Typography.Text> },
    { title: 'Party', dataIndex: 'party' },
    { title: 'Due', key: 'due', render: (_, r) => r.dueDate || r.date },
    { title: 'Ageing', key: 'bucket', render: (_, r) => <Tag>{r.bucket}</Tag> },
    { title: 'Outstanding', key: 'outstanding', align: 'right', render: (_, r) => money(r.outstanding) },
    { title: 'Action', key: 'action', render: (_, r) => <Button size="small" type="primary" disabled={busy} onClick={() => setSel({ kind, item: r })}>{kind === 'receipt' ? 'Record receipt' : 'Record payment'}</Button> }
  ];
  const itemTable = (title: string, rows: Item[], kind: 'receipt' | 'payment') =>
    <ProTable<Item> {...tableProps} rowKey={r => r.documentType === 'OPENING_BALANCE' ? `ob-${r.openingItemId}` : String(r.id)} columns={itemColumns(title, kind)} dataSource={rows} />;
  const bankColumns: ProColumns<BankLine>[] = [
    { title: 'Date', dataIndex: 'txnDate' },
    { title: 'Description', dataIndex: 'description' },
    { title: 'Amount', key: 'amount', align: 'right', render: (_, l) => money(l.amount) },
    {
      title: 'Suggested match', key: 'match', render: (_, l) => l.suggestions?.length
        ? <Space wrap>{l.suggestions.map(s => <Button key={s.paymentId} size="small" type="primary" disabled={busy} onClick={() => match(l.id, s.paymentId)}>Match {s.direction.toLowerCase()} #{s.paymentId}</Button>)}</Space>
        : <Typography.Text type="secondary">No posted payment with this amount within 5 days</Typography.Text>
    }
  ];
  const scheduleColumns: ProColumns<Schedule>[] = [
    { title: 'Invoice', key: 'invoice', render: (_, s) => <Typography.Text code>{s.invoiceNumber}</Typography.Text> },
    { title: 'Description', dataIndex: 'description' },
    { title: 'Term', key: 'term', render: (_, s) => `${s.months} mo from ${s.startDate}` },
    { title: 'Total', key: 'total', align: 'right', render: (_, s) => money(s.totalAmount) },
    { title: 'Recognised', key: 'recognized', align: 'right', render: (_, s) => money(s.recognized) },
    { title: 'Deferred balance', key: 'remaining', align: 'right', render: (_, s) => money(s.remaining) },
    { title: 'Deferral journal', key: 'journal', render: (_, s) => <Tag>{s.deferralJournalStatus}</Tag> }
  ];

  useToastFeed(error, message);
  return <>
    <Typography.Text strong type="secondary" style={{ display: 'block', marginBlockStart: 24 }}>INDIA · SETTLEMENT · RECONCILIATION · COMPLIANCE DATA</Typography.Text>
    <Panel title="Receivables and payables" description="Receipts support TDS deducted by the customer; payments post as drafts for approval"
      aside={<Tag>{open ? `${money(open.totalReceivable)} due / ${money(open.totalPayable)} payable` : ''}</Tag>}>
      {sel && <ProForm key={`${sel.kind}-${sel.item.documentType}-${sel.item.openingItemId ?? sel.item.id}`} layout="vertical" grid rowProps={{ gutter: 16 }}
        initialValues={{ amount: sel.item.outstanding, paymentDate: dayjs(today()) }} onFinish={async v => { await settle(v); }}
        submitter={submitBar(<>
          <Button type="primary" htmlType="submit" disabled={busy}>Save</Button>
          <Button onClick={() => setSel(null)}>Cancel</Button>
        </>)}>
        <ProFormDigit name="amount" label={`${sel.kind === 'receipt' ? 'Receipt' : 'Payment'} for ${sel.item.number}`} colProps={col} min={0.01} fieldProps={{ step: 1, precision: undefined }} rules={[{ required: true, message: 'Enter an amount' }]} />
        {sel.kind === 'receipt' && <ProFormDigit name="tdsAmount" label="TDS deducted by customer" colProps={col} min={0} fieldProps={{ step: 1, precision: undefined }} />}
        <ProFormDatePicker name="paymentDate" label="Date" colProps={col} rules={[{ required: true, message: 'Select a date' }]} />
        <ProFormText name="reference" label="Reference" colProps={col} />
      </ProForm>}
      {open && itemTable('Invoice', open.receivables, 'receipt')}{open && itemTable('Vendor bill', open.payables, 'payment')}
    </Panel>

    <Panel title="Credit note" description="Reverses revenue and GST against an issued invoice">
      <ProForm form={creditForm} layout="vertical" grid rowProps={{ gutter: 16 }} initialValues={{ hsnSac: '998314', gstRate: 18 }} onFinish={async v => { await creditNote(v); }}
        submitter={submitBar(<Button type="primary" htmlType="submit" disabled={busy}>Create credit note</Button>)}>
        <ProFormSelect name="invoiceId" label="Invoice" colProps={col} placeholder="Select" options={issuedOptions} rules={[{ required: true, message: 'Select an invoice' }]} fieldProps={{ showSearch: true, optionFilterProp: 'label' }} />
        <ProFormText name="reason" label="Reason" colProps={col} rules={[{ required: true, message: 'Enter a reason' }]} />
        <ProFormText name="description" label="Description" colProps={col} rules={[{ required: true, message: 'Enter a description' }]} />
        <ProFormText name="hsnSac" label="HSN/SAC" colProps={col} rules={[{ required: true, message: 'Enter HSN/SAC' }, hsnRule]} />
        <ProFormDigit name="unitPrice" label="Amount before GST" colProps={col} min={0.01} fieldProps={{ step: 1, precision: undefined }} rules={[{ required: true, message: 'Enter an amount' }]} />
        <ProFormDigit name="gstRate" label="GST %" colProps={col} min={0} fieldProps={{ step: 1, precision: undefined }} rules={[{ required: true, message: 'Enter a GST rate' }]} />
      </ProForm>
    </Panel>

    <Panel title="Bank reconciliation" description={<>Paste statement rows as <Typography.Text code>YYYY-MM-DD,description,amount,reference</Typography.Text> (deposits positive, withdrawals negative)</>}>
      <ProForm form={bankForm} layout="vertical" grid rowProps={{ gutter: 16 }} onFinish={async v => { await importCsv(v); }}
        submitter={submitBar(<>
          <Button type="primary" htmlType="submit" disabled={busy}>Import rows</Button>
          <Button disabled={busy || !bankId} onClick={() => run(refreshBank)}>Load unmatched</Button>
        </>)}>
        <ProFormSelect name="bankId" label="Bank account" colProps={{ xs: 24, md: 8 }} placeholder="Select" options={accountOptions(banks)} rules={[{ required: true, message: 'Select a bank account' }]} fieldProps={{ showSearch: true, optionFilterProp: 'label' }} />
        <ProFormTextArea name="rows" label="Statement rows" colProps={{ xs: 24, md: 16 }} fieldProps={{ rows: 3 }} rules={[{ required: true, message: 'Paste statement rows' }]} />
      </ProForm>
      {recon && <Typography.Paragraph type="secondary">Book {money(recon.bookBalance)} · Statement {money(recon.statementBalance)} · Difference {money(recon.difference)} · {recon.unmatchedStatementLines.count} unmatched statement lines · {recon.unmatchedPayments.count} unmatched ledger payments. Opening balance is not tracked.</Typography.Paragraph>}
      <ProTable<BankLine> {...tableProps} rowKey="id" columns={bankColumns} dataSource={lines} />
    </Panel>

    <Panel title="GST filing data, e-invoice and e-way bill" description="Payloads are generated for review; nothing is sent to the government portals">
      <Form layout="vertical" onFinish={() => undefined}>
        <Space wrap align="end" size={16}>
          <Button disabled={busy} onClick={gstr1} type="primary">GSTR-1 working data (FY to date)</Button>
          <Form.Item label="Invoice">
            <Select style={{ minWidth: 240 }} placeholder="Select" value={docInvoice} onChange={setDocInvoice} allowClear
              options={issued.map(i => ({ label: `${i.invoiceNumber} — ${i.customerName}${i.irn ? ' (IRN recorded)' : ''}`, value: String(i.id) }))} />
          </Form.Item>
          <Button disabled={busy || !docInvoice} onClick={eInvoice}>E-invoice payload</Button>
          <Form.Item label="IRN from the portal">
            <Input style={{ minWidth: 280 }} value={irn} maxLength={64} onChange={e => setIrn(e.target.value)} />
          </Form.Item>
          <Button disabled={busy || !docInvoice || irn.length !== 64} onClick={recordIrn}>Record IRN</Button>
        </Space>
      </Form>
      {json && <Typography><pre style={{ maxHeight: 320, overflow: 'auto' }}>{json}</pre></Typography>}
    </Panel>

    <Panel title="Revenue recognition" description="Defers an invoice's taxable value, then recognises it monthly (straight-line, full month from the start month)"
      aside={<Button type="primary" disabled={busy} onClick={recognise}>Recognise due revenue</Button>}>
      <ProForm form={scheduleForm} layout="vertical" grid rowProps={{ gutter: 16 }} initialValues={{ startDate: dayjs(today()), months: 12 }} onFinish={async v => { await createSchedule(v); }}
        submitter={submitBar(<Button type="primary" htmlType="submit" disabled={busy}>Create schedule</Button>)}>
        <ProFormSelect name="invoiceId" label="Invoice" colProps={{ xs: 24, md: 8 }} placeholder="Select" options={issuedOptions} rules={[{ required: true, message: 'Select an invoice' }]} fieldProps={{ showSearch: true, optionFilterProp: 'label' }} />
        <ProFormDatePicker name="startDate" label="Start date" colProps={{ xs: 24, md: 8 }} rules={[{ required: true, message: 'Select a date' }]} />
        <ProFormDigit name="months" label="Months" colProps={{ xs: 24, md: 8 }} min={1} max={120} fieldProps={{ precision: 0 }} rules={[{ required: true, message: 'Enter the number of months' }]} />
      </ProForm>
      <ProTable<Schedule> {...tableProps} rowKey="id" columns={scheduleColumns} dataSource={schedules} />
    </Panel>

    <Panel title="Year-end close" description="Drafts the entry moving profit or loss to reserves. Approve and post it, then close the period.">
      <ProForm form={closeForm} layout="vertical" grid rowProps={{ gutter: 16 }} onFinish={async v => { await closeYear(v); }}
        submitter={submitBar(<Button type="primary" htmlType="submit" disabled={busy}>Draft closing journal</Button>)}>
        <ProFormSelect name="periodId" label="Period" colProps={{ xs: 24, md: 12 }} placeholder="Select" options={periods.filter(p => p.status === 'OPEN').map(p => ({ label: p.name, value: String(p.id) }))} rules={[{ required: true, message: 'Select a period' }]} />
        <ProFormSelect name="reservesAccountId" label="Reserves account" colProps={{ xs: 24, md: 12 }} placeholder="Select" options={accountOptions(equity)} rules={[{ required: true, message: 'Select a reserves account' }]} fieldProps={{ showSearch: true, optionFilterProp: 'label' }} />
      </ProForm>
    </Panel>
  </>;
}
