import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api, money } from '../api';
import { Badge, Button, Code, DateInput, Empty, Form, FormItem, Input, InputNumber, Muted, Panel, Select, Table, useForm } from '../components/ui';
import type { Column } from '../components/ui';
import type { Account, Shell } from '../types';

type Party = { id: number; partyType: string; name: string };
type Item = { id: number; party: string; documentNumber: string; documentDate: string; dueDate?: string | null; amount: number; outstanding: number };
type Batch = { id: number; asOfDate: string; status: string; receivableTotal: number; payableTotal: number; equityAdjustment: number; journalStatus: string; journalReversed?: boolean };
type Current = { batch: Batch | null; receivables: Item[]; payables: Item[] };
type GlRow = { accountId: string; debit: string; credit: string };
type PartyRow = { partyId: string; documentNumber: string; documentDate: string; dueDate: string; amount: string };

const emptyParty = (): PartyRow => ({ partyId: '', documentNumber: '', documentDate: '', dueDate: '', amount: '' });
const num = (s: string) => (s ? Number(s) : 0);

// The kit's number, select and date inputs have no aria-label prop, so name them through an implicit label.
const Labeled = ({ label, children }: { label: string; children: ReactNode }) =>
  <label className="block"><span className="sr-only">{label}</span>{children}</label>;

export default function OpeningBalancesView({ companyId, accounts, shell }: { companyId: number | ''; accounts: Account[]; shell: Shell }) {
  const base = `/api/v1/companies/${companyId}`;
  const form = useForm<{ asOf?: string }>();
  const asOf = form.values.asOf ?? '';
  const [current, setCurrent] = useState<Current | null>(null);
  const [customers, setCustomers] = useState<Party[]>([]);
  const [vendors, setVendors] = useState<Party[]>([]);
  const [gl, setGl] = useState<GlRow[]>([{ accountId: '', debit: '', credit: '' }]);
  const [recv, setRecv] = useState<PartyRow[]>([]);
  const [pay, setPay] = useState<PartyRow[]>([]);

  const load = useCallback(async () => {
    if (companyId === '') return;
    const [c, cu, ve] = await Promise.all([
      api<Current>(`${base}/opening-balances`),
      api<Party[]>(`${base}/parties?type=CUSTOMER`), api<Party[]>(`${base}/parties?type=VENDOR`)]);
    setCurrent(c); setCustomers(cu); setVendors(ve);
  }, [base, companyId]);
  useEffect(() => { load().catch(e => shell.notify(e.message)); }, [load]); // eslint-disable-line react-hooks/exhaustive-deps

  // AR and AP come from the party lists, so those system accounts are not offered for direct entry.
  const glAccounts = accounts.filter(a => !['Trade Receivables', 'Trade Payables'].includes(a.name));
  const sum = (rows: PartyRow[]) => rows.reduce((s, r) => s + num(r.amount), 0);
  const glDebit = gl.reduce((s, r) => s + num(r.debit), 0), glCredit = gl.reduce((s, r) => s + num(r.credit), 0);
  const difference = glDebit + sum(recv) - (glCredit + sum(pay));

  const update = <T,>(rows: T[], set: (r: T[]) => void, i: number, patch: Partial<T>) => set(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));

  const submit = () => shell.run(async () => {
    if (!asOf) throw Error('Choose the date the balances are as of.');
    const incomplete = [...recv, ...pay].some(r => !r.partyId || !r.documentNumber.trim() || !r.documentDate || !(num(r.amount) >= 0.01));
    if (incomplete) throw Error('Complete the party, document number, date and amount on every customer and vendor row, or remove the row.');
    const party = (rows: PartyRow[], key: 'customerId' | 'vendorId') => rows.filter(r => r.partyId || r.documentNumber || r.amount).map(r => ({
      [key]: Number(r.partyId), documentNumber: r.documentNumber.trim(), documentDate: r.documentDate, dueDate: r.dueDate || null, amount: Number(r.amount) }));
    await api(`${base}/opening-balances`, { method: 'POST', body: JSON.stringify({
      asOfDate: asOf,
      lines: gl.filter(r => r.accountId).map(r => ({ accountId: Number(r.accountId), debit: num(r.debit), credit: num(r.credit) })),
      receivables: party(recv, 'customerId'), payables: party(pay, 'vendorId') }) });
    await load();
    shell.notify('Opening balances recorded as a draft journal. It needs independent approval before it reaches the ledger.');
  });

  if (companyId === '') return <Empty description="Select or create a company first." />;

  const removeButton = (onClick: () => void) => <Button size="sm" aria-label="Remove row" icon={<Trash2 className="size-4" />} onClick={onClick} />;
  const amountInput = (value: string, onChange: (v: string) => void, min: number, label: string) =>
    <Labeled label={label}><InputNumber size="sm" className="min-w-32" min={String(min)} step={0.01} stringMode value={value === '' ? null : value} onChange={v => onChange(v == null ? '' : String(v))} /></Labeled>;

  const partyTable = (title: string, rows: PartyRow[], set: (r: PartyRow[]) => void, parties: Party[], label: string) => {
    const columns: Column<PartyRow>[] = [
      { title: label, dataIndex: 'partyId', width: 220, render: (_, r, i) =>
        <Labeled label={label}><Select<string> size="sm" className="min-w-40" placeholder="Select" value={r.partyId || undefined}
          options={parties.map(p => ({ value: String(p.id), label: p.name }))} onChange={v => update(rows, set, i, { partyId: v ?? '' })} /></Labeled> },
      { title: 'Document no.', dataIndex: 'documentNumber', render: (_, r, i) =>
        <Input size="sm" className="min-w-32" aria-label="Document no." value={r.documentNumber} maxLength={50} onChange={v => update(rows, set, i, { documentNumber: v })} /> },
      { title: 'Date', dataIndex: 'documentDate', render: (_, r, i) =>
        <Labeled label="Date"><DateInput size="sm" className="min-w-36" value={r.documentDate} max={asOf || undefined}
          onChange={v => update(rows, set, i, { documentDate: v })} /></Labeled> },
      { title: 'Due', dataIndex: 'dueDate', render: (_, r, i) =>
        <Labeled label="Due"><DateInput size="sm" className="min-w-36" value={r.dueDate} onChange={v => update(rows, set, i, { dueDate: v })} /></Labeled> },
      { title: 'Outstanding', dataIndex: 'amount', align: 'right', render: (_, r, i) =>
        amountInput(r.amount, v => update(rows, set, i, { amount: v }), 0.01, 'Outstanding') },
      { title: '', key: 'remove', width: 56, render: (_, __, i) => removeButton(() => set(rows.filter((_r, k) => k !== i))) },
    ];
    return <div className="space-y-2">
      <h5 className="text-base font-medium text-gray-800 dark:text-white/90">{title}</h5>
      <Table<PartyRow> size="small" rowKey={(_, i) => String(i)} columns={columns} dataSource={rows} pagination={false}
        locale={{ emptyText: `No ${label.toLowerCase()} entered.` }} />
      <Button size="sm" icon={<Plus className="size-4" />} onClick={() => set([...rows, emptyParty()])}>Add {label.toLowerCase()}</Button>
    </div>;
  };

  const glColumns: Column<GlRow>[] = [
    { title: 'Account', dataIndex: 'accountId', render: (_, r, i) =>
      <Labeled label="Account"><Select<string> size="sm" className="min-w-56" placeholder="Select" value={r.accountId || undefined}
        options={glAccounts.map(a => ({ value: String(a.id), label: `${a.code} — ${a.name}` }))} onChange={v => update(gl, setGl, i, { accountId: v ?? '' })} /></Labeled> },
    { title: 'Debit', dataIndex: 'debit', align: 'right', width: 180, render: (_, r, i) =>
      amountInput(r.debit, v => update(gl, setGl, i, { debit: v, credit: '' }), 0, 'Debit') },
    { title: 'Credit', dataIndex: 'credit', align: 'right', width: 180, render: (_, r, i) =>
      amountInput(r.credit, v => update(gl, setGl, i, { credit: v, debit: '' }), 0, 'Credit') },
    { title: '', key: 'remove', width: 56, render: (_, __, i) => removeButton(() => setGl(gl.filter((_r, k) => k !== i))) },
  ];

  const itemColumns: Column<Item>[] = [
    { title: 'Party', dataIndex: 'party' },
    { title: 'Document', dataIndex: 'documentNumber', render: v => <Code>{v}</Code> },
    { title: 'Date', dataIndex: 'documentDate' },
    { title: 'Amount', dataIndex: 'amount', align: 'right', render: v => money(v) },
    { title: 'Outstanding', dataIndex: 'outstanding', align: 'right', render: v => money(v) },
  ];

  const batch = current?.batch;
  return <>
    {batch && <Panel title="Opening balances on record" aside={<Badge color={batch.journalStatus === 'POSTED' ? 'success' : 'warning'}>{batch.journalStatus}</Badge>}
      description={`As of ${batch.asOfDate}. Receivables ${money(batch.receivableTotal)}, payables ${money(batch.payableTotal)}, balancing to Opening Balance Adjustment ${money(batch.equityAdjustment)}.`}>
      <div className="space-y-3">
        <Table<Item> size="small" rowKey={(_, i) => String(i)} columns={itemColumns} dataSource={[...current!.receivables, ...current!.payables]}
          pagination={{ pageSize: 10, hideOnSinglePage: true }} locale={{ emptyText: 'No customer or vendor items.' }} />
        <p><Muted>Receive or pay against these from Overview → Receivables and payables. To replace this batch, post it, reverse it, and post the reversal first.</Muted></p>
      </div>
    </Panel>}

    {!batch && <Panel title="Enter opening balances" description="Start from your trial balance on the day you begin using the app. Enter each ledger balance, and list customer and vendor balances as individual documents so they age and can be settled. Anything left over goes to Opening Balance Adjustment.">
      <Form form={form} onFinish={() => { void submit(); }}>
        <FormItem name="asOf" label="Balances as of" className="max-w-xs" rules={[{ required: true, message: 'Choose the date the balances are as of.' }]}>
          <DateInput />
        </FormItem>
        <div className="space-y-2">
          <h5 className="text-base font-medium text-gray-800 dark:text-white/90">Ledger balances</h5>
          <Table<GlRow> size="small" rowKey={(_, i) => String(i)} columns={glColumns} dataSource={gl} pagination={false} />
          <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setGl([...gl, { accountId: '', debit: '', credit: '' }])}>Add account</Button>
        </div>
        {partyTable('Customer balances (receivables)', recv, setRecv, customers, 'Customer')}
        {partyTable('Vendor balances (payables)', pay, setPay, vendors, 'Vendor')}
        <hr className="my-4 border-gray-200 dark:border-gray-800" />
        <div className="flex flex-col items-start gap-3">
          <Muted>Debits {money(glDebit + sum(recv))} · Credits {money(glCredit + sum(pay))} · the difference of {money(Math.abs(difference))} will be posted to Opening Balance Adjustment as a {difference > 0 ? 'credit' : 'debit'}.</Muted>
          <Button variant="primary" type="submit" disabled={shell.busy}>Create draft opening journal</Button>
        </div>
      </Form>
    </Panel>}
  </>;
}
