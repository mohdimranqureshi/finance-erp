import { useCallback, useEffect, useState } from 'react';
import { Button, DatePicker, Divider, Empty, Flex, Form, Input, InputNumber, Select, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { api, money } from '../api';
import { Panel } from '../ui';
import type { Account, Shell } from '../types';

type Party = { id: number; partyType: string; name: string };
type Item = { id: number; party: string; documentNumber: string; documentDate: string; dueDate?: string | null; amount: number; outstanding: number };
type Batch = { id: number; asOfDate: string; status: string; receivableTotal: number; payableTotal: number; equityAdjustment: number; journalStatus: string; journalReversed?: boolean };
type Current = { batch: Batch | null; receivables: Item[]; payables: Item[] };
type GlRow = { accountId: string; debit: string; credit: string };
type PartyRow = { partyId: string; documentNumber: string; documentDate: string; dueDate: string; amount: string };

const emptyParty = (): PartyRow => ({ partyId: '', documentNumber: '', documentDate: '', dueDate: '', amount: '' });
const num = (s: string) => (s ? Number(s) : 0);

export default function OpeningBalancesView({ companyId, accounts, shell }: { companyId: number | ''; accounts: Account[]; shell: Shell }) {
  const base = `/api/v1/companies/${companyId}`;
  const [current, setCurrent] = useState<Current | null>(null);
  const [customers, setCustomers] = useState<Party[]>([]);
  const [vendors, setVendors] = useState<Party[]>([]);
  const [asOf, setAsOf] = useState('');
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

  const removeButton = (onClick: () => void) => <Button size="small" aria-label="Remove row" icon={<DeleteOutlined />} onClick={onClick} />;
  const amountInput = (value: string, onChange: (v: string) => void, min: number, ariaLabel: string) =>
    <InputNumber aria-label={ariaLabel} style={{ width: '100%' }} min={String(min)} step={0.01} stringMode value={value === '' ? null : value} onChange={v => onChange(v == null ? '' : String(v))} />;

  const partyTable = (title: string, rows: PartyRow[], set: (r: PartyRow[]) => void, parties: Party[], label: string) => {
    const columns: ColumnsType<PartyRow> = [
      { title: label, dataIndex: 'partyId', width: 220, render: (_, r, i) =>
        <Select aria-label={label} style={{ width: '100%' }} placeholder="Select" showSearch optionFilterProp="label" value={r.partyId || undefined}
          options={parties.map(p => ({ value: String(p.id), label: p.name }))} onChange={v => update(rows, set, i, { partyId: v ?? '' })} /> },
      { title: 'Document no.', dataIndex: 'documentNumber', render: (_, r, i) =>
        <Input aria-label="Document no." value={r.documentNumber} maxLength={50} onChange={e => update(rows, set, i, { documentNumber: e.target.value })} /> },
      { title: 'Date', dataIndex: 'documentDate', render: (_, r, i) =>
        <DatePicker aria-label="Date" value={r.documentDate ? dayjs(r.documentDate) : null} disabledDate={d => !!asOf && d.isAfter(dayjs(asOf), 'day')}
          onChange={d => update(rows, set, i, { documentDate: d ? d.format('YYYY-MM-DD') : '' })} /> },
      { title: 'Due', dataIndex: 'dueDate', render: (_, r, i) =>
        <DatePicker aria-label="Due" value={r.dueDate ? dayjs(r.dueDate) : null} onChange={d => update(rows, set, i, { dueDate: d ? d.format('YYYY-MM-DD') : '' })} /> },
      { title: 'Outstanding', dataIndex: 'amount', align: 'right', render: (_, r, i) =>
        amountInput(r.amount, v => update(rows, set, i, { amount: v }), 0.01, 'Outstanding') },
      { title: '', key: 'remove', width: 56, render: (_, __, i) => removeButton(() => set(rows.filter((_r, k) => k !== i))) },
    ];
    return <>
      <Typography.Title level={5} style={{ marginTop: 16 }}>{title}</Typography.Title>
      <Table<PartyRow> size="small" rowKey={(_, i) => String(i)} columns={columns} dataSource={rows} pagination={false}
        locale={{ emptyText: `No ${label.toLowerCase()} entered.` }} />
      <Button style={{ marginTop: 8 }} size="small" icon={<PlusOutlined />} onClick={() => set([...rows, emptyParty()])}>Add {label.toLowerCase()}</Button>
    </>;
  };

  const glColumns: ColumnsType<GlRow> = [
    { title: 'Account', dataIndex: 'accountId', render: (_, r, i) =>
      <Select aria-label="Account" style={{ width: '100%' }} placeholder="Select" showSearch optionFilterProp="label" value={r.accountId || undefined}
        options={glAccounts.map(a => ({ value: String(a.id), label: `${a.code} — ${a.name}` }))} onChange={v => update(gl, setGl, i, { accountId: v ?? '' })} /> },
    { title: 'Debit', dataIndex: 'debit', align: 'right', width: 180, render: (_, r, i) =>
      amountInput(r.debit, v => update(gl, setGl, i, { debit: v, credit: '' }), 0, 'Debit') },
    { title: 'Credit', dataIndex: 'credit', align: 'right', width: 180, render: (_, r, i) =>
      amountInput(r.credit, v => update(gl, setGl, i, { credit: v, debit: '' }), 0, 'Credit') },
    { title: '', key: 'remove', width: 56, render: (_, __, i) => removeButton(() => setGl(gl.filter((_r, k) => k !== i))) },
  ];

  const itemColumns: ColumnsType<Item> = [
    { title: 'Party', dataIndex: 'party' },
    { title: 'Document', dataIndex: 'documentNumber', render: v => <Typography.Text code>{v}</Typography.Text> },
    { title: 'Date', dataIndex: 'documentDate' },
    { title: 'Amount', dataIndex: 'amount', align: 'right', render: v => money(v) },
    { title: 'Outstanding', dataIndex: 'outstanding', align: 'right', render: v => money(v) },
  ];

  const batch = current?.batch;
  return <>
    {batch && <Panel title="Opening balances on record" aside={<Tag color={batch.journalStatus === 'POSTED' ? 'green' : 'orange'}>{batch.journalStatus}</Tag>}
      description={`As of ${batch.asOfDate}. Receivables ${money(batch.receivableTotal)}, payables ${money(batch.payableTotal)}, balancing to Opening Balance Adjustment ${money(batch.equityAdjustment)}.`}>
      <Table<Item> size="small" rowKey={(_, i) => String(i)} columns={itemColumns} dataSource={[...current!.receivables, ...current!.payables]}
        pagination={{ pageSize: 10, hideOnSinglePage: true }} locale={{ emptyText: 'No customer or vendor items.' }} />
      <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>Receive or pay against these from Overview → Receivables and payables. To replace this batch, post it, reverse it, and post the reversal first.</Typography.Paragraph>
    </Panel>}

    {!batch && <Panel title="Enter opening balances" description="Start from your trial balance on the day you begin using the app. Enter each ledger balance, and list customer and vendor balances as individual documents so they age and can be settled. Anything left over goes to Opening Balance Adjustment.">
      <Form layout="vertical" onFinish={() => { void submit(); }} onValuesChange={(v: { asOf?: dayjs.Dayjs | null }) => { if ('asOf' in v) setAsOf(v.asOf ? v.asOf.format('YYYY-MM-DD') : ''); }}>
        <Form.Item name="asOf" label="Balances as of" rules={[{ required: true, message: 'Choose the date the balances are as of.' }]}>
          <DatePicker />
        </Form.Item>
        <Typography.Title level={5} style={{ marginTop: 16 }}>Ledger balances</Typography.Title>
        <Table<GlRow> size="small" rowKey={(_, i) => String(i)} columns={glColumns} dataSource={gl} pagination={false} />
        <Button style={{ marginTop: 8 }} size="small" icon={<PlusOutlined />} onClick={() => setGl([...gl, { accountId: '', debit: '', credit: '' }])}>Add account</Button>
        {partyTable('Customer balances (receivables)', recv, setRecv, customers, 'Customer')}
        {partyTable('Vendor balances (payables)', pay, setPay, vendors, 'Vendor')}
        <Divider />
        <Flex vertical gap={12} align="flex-start">
          <Typography.Text type="secondary">Debits {money(glDebit + sum(recv))} · Credits {money(glCredit + sum(pay))} · the difference of {money(Math.abs(difference))} will be posted to Opening Balance Adjustment as a {difference > 0 ? 'credit' : 'debit'}.</Typography.Text>
          <Space><Button type="primary" htmlType="submit" disabled={shell.busy}>Create draft opening journal</Button></Space>
        </Flex>
      </Form>
    </Panel>}
  </>;
}
