import { useCallback, useEffect, useState } from 'react';
import dayjs from 'dayjs';
import { Alert, Button, Col, DatePicker, Empty, Form, Input, InputNumber, Row, Select, Space, Table, Tag, Typography } from 'antd';
import { api, money } from '../api';
import { Panel, Stat } from '../ui';
import type { Account, Shell } from '../types';

type Heads = { taxable?: number; igst: number; cgst: number; sgst: number; total: number };
type Gstr3b = {
  period: string; itcBasis: string;
  table3_1: { a_outwardTaxable: Heads; c_nilRatedExempt: { taxable: number }; d_inwardReverseCharge: Heads };
  table3_2_interStateToUnregistered: { placeOfSupply: string; taxable: number; igst: number }[];
  table4: { a3_inwardReverseCharge: Heads; a5_allOtherItc: Heads; a5_supplierCreditNotesNetted: Heads; c_netItcAvailable: Heads; d2_ineligibleItc: Heads };
  gstr2bAvailableItc?: Heads;
  table6_1: { liability: Heads; cashForForwardCharge: Heads; cashForReverseCharge: Heads; totalCash: Heads; itcCarriedForward: Heads };
  warnings: string[]; note: string;
};
type Deduction = {
  billId: number; billNumber: string; deductionDate: string; vendorName: string; section: string; rate: number;
  tdsDeducted: number; unallocated: number; depositDueDate: string; panMissing: boolean;
};
type Challan = { id: number; bsrCode: string; challanSerial: string; depositDate: string; taxAmount: number; allocated: number; journalStatus: string };
type Return26q = {
  returnDueDate: string; deductees: { billId: number; billNumber: string; vendorName: string; pan?: string | null; section: string; tdsDeducted: number; indicativeLateDepositInterest: number }[];
  totals: { tdsDeducted: number; indicativeLateDepositInterest: number }; problems: string[]; note: string;
};

const pad = (n: number) => String(n).padStart(2, '0');
const prevMonth = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return `${pad(d.getMonth() + 1)}${d.getFullYear()}`; };
const fyOf = (d: Date) => { const s = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return `${s}-${pad((s + 1) % 100)}`; };
const quarterOf = (d: Date) => Math.floor(((d.getMonth() + 9) % 12) / 3) + 1;
const today = () => new Date().toISOString().slice(0, 10);
const yearAgo = () => { const d = new Date(); d.setFullYear(d.getFullYear() - 1); return d.toISOString().slice(0, 10); };

type G3bRow = { key: string; section?: string; label?: string; h?: Heads; nil?: number };
type ChallanValues = {
  bsr: string; serial: string; depDate: string; bank?: number; interest?: number | null; fee?: number | null; expense?: number;
};

const dateItem = {
  getValueProps: (v?: string) => ({ value: v ? dayjs(v) : null }),
  normalize: (v?: dayjs.Dayjs | null) => (v ? v.format('YYYY-MM-DD') : ''),
};

export default function ReturnsView({ companyId, accounts, shell }: { companyId: number | ''; accounts: Account[]; shell: Shell }) {
  const base = `/api/v1/companies/${companyId}`;
  const [gstForm] = Form.useForm<{ period: string; basis: string }>();
  const [challanForm] = Form.useForm<ChallanValues>();
  const [g, setG] = useState<Gstr3b | null>(null);

  const [deductions, setDeductions] = useState<Deduction[]>([]);
  const [challans, setChallans] = useState<Challan[]>([]);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [q, setQ] = useState<Return26q | null>(null);
  const interest = Form.useWatch('interest', challanForm);
  const fee = Form.useWatch('fee', challanForm);

  const loadTds = useCallback(async () => {
    if (companyId === '') return;
    const [d, c] = await Promise.all([
      api<Deduction[]>(`${base}/tds/deductions?from=${yearAgo()}&to=${today()}&unallocatedOnly=true`),
      api<Challan[]>(`${base}/tds/challans`)]);
    setDeductions(d); setChallans(c);
    setPicked(prev => new Set([...prev].filter(id => d.some(x => x.billId === id))));
  }, [base, companyId]);
  useEffect(() => { setG(null); setQ(null); loadTds().catch(e => shell.notify(e.message)); }, [loadTds]); // eslint-disable-line react-hooks/exhaustive-deps

  const runGstr3b = ({ period, basis }: { period: string; basis: string }) => shell.run(async () => {
    if (!/^(0[1-9]|1[0-2])\d{4}$/.test(period)) throw Error('Enter the period as MMYYYY, for example 042026.');
    setG(await api<Gstr3b>(`${base}/gst/gstr3b?period=${period}&itcBasis=${basis}`));
  });

  const selected = deductions.filter(d => picked.has(d.billId));
  const selectedTotal = selected.reduce((s, d) => s + Number(d.unallocated), 0);

  const recordChallan = ({ bsr, serial, depDate, bank, interest, fee, expense }: ChallanValues) => shell.run(async () => {
    if (!selected.length) throw Error('Tick the deductions this challan paid.');
    if (!bank) throw Error('Choose the bank account the tax was paid from.');
    await api(`${base}/tds/challans`, { method: 'POST', body: JSON.stringify({
      bsrCode: bsr.trim(), challanSerial: serial.trim(), depositDate: depDate, taxAmount: selectedTotal,
      interestAmount: interest ? Number(interest) : 0, feeAmount: fee ? Number(fee) : 0,
      bankAccountId: Number(bank), expenseAccountId: expense ? Number(expense) : null,
      allocations: selected.map(d => ({ billId: d.billId, amount: d.unallocated })) }) });
    setPicked(new Set());
    challanForm.setFieldsValue({ bsr: '', serial: '', interest: undefined, fee: undefined });
    await loadTds();
    shell.notify('Challan recorded with a draft journal. It needs independent approval before it reaches the ledger.');
  });

  const run26q = ({ fy, quarter }: { fy: string; quarter: number }) =>
    shell.run(async () => setQ(await api<Return26q>(`${base}/tds/26q?fy=${fy}&quarter=${quarter}`)));

  if (companyId === '') return <Empty description="Select or create a company first." />;
  const banks = accounts.filter(a => a.accountType === 'ASSET'), expenses = accounts.filter(a => a.accountType === 'EXPENSE');
  const accountOptions = (list: Account[]) => list.map(a => ({ value: a.id, label: `${a.code} — ${a.name}` }));
  const head = (label: string, h?: Heads): G3bRow[] => h ? [{ key: label, label, h }] : [];
  const gRows: G3bRow[] = g ? [
    { key: 's31', section: '3.1 Outward and reverse-charge supplies' },
    ...head('Taxable outward supplies (net of credit notes)', g.table3_1.a_outwardTaxable),
    { key: 'nil', label: 'Nil-rated, exempt', nil: g.table3_1.c_nilRatedExempt.taxable },
    ...head('Inward supplies liable to reverse charge', g.table3_1.d_inwardReverseCharge),
    { key: 's4', section: '4 Eligible ITC' },
    ...head('Reverse-charge ITC', g.table4.a3_inwardReverseCharge),
    ...head('All other ITC', g.table4.a5_allOtherItc),
    ...head('Supplier credit notes netted', g.table4.a5_supplierCreditNotesNetted),
    ...head('Ineligible ITC (costed)', g.table4.d2_ineligibleItc),
    { key: 's61', section: '6.1 Payment of tax' },
    ...head('Tax liability (forward charge)', g.table6_1.liability),
    ...head('Cash for forward charge', g.table6_1.cashForForwardCharge),
    ...head('Cash for reverse charge', g.table6_1.cashForReverseCharge),
    ...head('ITC carried forward', g.table6_1.itcCarriedForward),
  ] : [];
  const spanSection = (r: G3bRow, first: boolean) => ({ colSpan: r.section ? (first ? 6 : 0) : 1 });
  const headCol = (title: string, pick: (h: Heads) => number | undefined, nilCol = false) => ({
    title, align: 'right' as const, onCell: (r: G3bRow) => spanSection(r, false),
    render: (_: unknown, r: G3bRow) => {
      if (r.nil !== undefined) return nilCol ? money(r.nil) : '';
      const v = r.h && pick(r.h);
      return v === undefined ? '' : money(v);
    },
  });

  return <>
    <Panel title="GSTR-3B working sheet" description="Computed from posted journals for the month, with ITC set off in the order the law requires. Use it to review before you file on the GST portal; this app does not file returns."
      aside={<Tag>Review aid</Tag>}>
      <Form form={gstForm} layout="inline" initialValues={{ period: prevMonth(), basis: 'books' }}
        onFinish={values => { runGstr3b(values); }}>
        <Form.Item label="Period (MMYYYY)" name="period" rules={[{ required: true }]}>
          <Input maxLength={6} inputMode="numeric" />
        </Form.Item>
        <Form.Item label="ITC taken from" name="basis">
          <Select style={{ minWidth: 180 }} options={[
            { value: 'books', label: 'Your books' }, { value: 'gstr2b', label: 'GSTR-2B (imported)' }]} />
        </Form.Item>
        <Form.Item><Button type="primary" htmlType="submit" disabled={shell.busy}>Compute</Button></Form.Item>
      </Form>
      {g && <>
        {g.warnings.map((w, i) => <Alert key={i} type="warning" showIcon message={w} style={{ marginBlockStart: 12 }} />)}
        <Row gutter={[16, 16]} style={{ marginBlock: 16 }}>
          <Col xs={24} sm={12} lg={6}><Stat label="Cash to pay" value={money(g.table6_1.totalCash.total)} note="Forward charge plus reverse charge" /></Col>
          <Col xs={24} sm={12} lg={6}><Stat label="Of which reverse charge" value={money(g.table6_1.cashForReverseCharge.total)} note="Always paid in cash" /></Col>
          <Col xs={24} sm={12} lg={6}><Stat label="Net ITC available" value={money(g.table4.c_netItcAvailable.total)} note={g.itcBasis === 'gstr2b' ? 'Per GSTR-2B' : 'Per your books'} /></Col>
          <Col xs={24} sm={12} lg={6}><Stat label="ITC carried forward" value={money(g.table6_1.itcCarriedForward.total)} note="Unused credit" /></Col>
        </Row>
        <Table<G3bRow> size="small" rowKey="key" pagination={false} dataSource={gRows}
          columns={[
            { title: 'Item', onCell: (r: G3bRow) => spanSection(r, true),
              render: (_: unknown, r: G3bRow) => r.section ? <strong>{r.section}</strong> : r.label },
            headCol('Taxable', h => h.taxable, true),
            headCol('IGST', h => h.igst),
            headCol('CGST', h => h.cgst),
            headCol('SGST', h => h.sgst),
            headCol('Total', h => h.total),
          ]} />
        {g.table3_2_interStateToUnregistered.length > 0 && <Typography.Paragraph type="secondary" style={{ marginBlockStart: 12 }}>
          Inter-state supplies to unregistered buyers: {g.table3_2_interStateToUnregistered.map(r => `state ${r.placeOfSupply} ${money(r.taxable)}`).join(', ')}</Typography.Paragraph>}
        <Typography.Paragraph type="secondary">{g.note}</Typography.Paragraph>
      </>}
    </Panel>

    <Panel title="TDS deposits" description="Tax you deducted from vendors and have not yet linked to a deposit. Tick what one challan paid, enter the details from the bank receipt, and a draft journal is created."
      aside={<Tag>{deductions.length} awaiting deposit</Tag>}>
      <Table<Deduction> size="small" rowKey="billId" dataSource={deductions} pagination={{ pageSize: 10, hideOnSinglePage: true }}
        locale={{ emptyText: 'All TDS deductions in the last year are linked to a challan.' }}
        rowSelection={{ selectedRowKeys: [...picked], onChange: keys => setPicked(new Set(keys.map(Number))) }}
        columns={[
          { title: 'Bill', dataIndex: 'billNumber', render: (v: string) => <Typography.Text code>{v}</Typography.Text> },
          { title: 'Vendor', render: (_: unknown, d: Deduction) => <Space size={4} wrap>
            {d.vendorName}{d.panMissing && <Tag color="red">PAN missing</Tag>}</Space> },
          { title: 'Section', render: (_: unknown, d: Deduction) => `${d.section} @ ${d.rate}%` },
          { title: 'TDS to deposit', dataIndex: 'unallocated', align: 'right', render: (v: number) => money(v) },
          { title: 'Deduction', dataIndex: 'deductionDate' },
          { title: 'Due by', dataIndex: 'depositDueDate',
            render: (v: string) => new Date(v) < new Date() ? <Tag color="red">{v}</Tag> : v },
        ]} />
      {deductions.length > 0 && <Form form={challanForm} layout="inline" style={{ marginBlockStart: 16, rowGap: 8 }}
        initialValues={{ bsr: '', serial: '', depDate: today() }}
        onFinish={values => { recordChallan(values); }}>
        <Form.Item label="BSR code (7 digits)" name="bsr"
          rules={[{ required: true }, { pattern: /^\d{7}$/, message: 'Enter 7 digits' }]}>
          <Input maxLength={7} />
        </Form.Item>
        <Form.Item label="Challan serial" name="serial"
          rules={[{ required: true }, { pattern: /^\d{1,5}$/, message: 'Enter up to 5 digits' }]}>
          <Input maxLength={5} />
        </Form.Item>
        <Form.Item label="Deposit date" name="depDate" rules={[{ required: true }]} {...dateItem}>
          <DatePicker allowClear={false} disabledDate={d => d.isAfter(dayjs(), 'day')} />
        </Form.Item>
        <Form.Item label="Paid from" name="bank" rules={[{ required: true, message: 'Select an account' }]}>
          <Select showSearch optionFilterProp="label" placeholder="Select" style={{ minWidth: 220 }} options={accountOptions(banks)} />
        </Form.Item>
        <Form.Item label="Interest (if any)" name="interest"><InputNumber min={0} step={0.01} /></Form.Item>
        <Form.Item label="Late fee (if any)" name="fee"><InputNumber min={0} step={0.01} /></Form.Item>
        {(Number(interest) > 0 || Number(fee) > 0) && <Form.Item label="Expense account" name="expense"
          rules={[{ required: true, message: 'Select an account' }]}>
          <Select showSearch optionFilterProp="label" placeholder="Select" style={{ minWidth: 220 }} options={accountOptions(expenses)} />
        </Form.Item>}
        <Form.Item>
          <Button type="primary" htmlType="submit" disabled={shell.busy || !picked.size}>
            Record challan for {money(selectedTotal)}</Button>
        </Form.Item>
      </Form>}
      {challans.length > 0 && <Table<Challan> size="small" rowKey="id" dataSource={challans.slice(0, 10)} pagination={false}
        style={{ marginBlockStart: 16 }}
        columns={[
          { title: 'Challan', render: (_: unknown, c: Challan) => <Typography.Text code>{c.bsrCode}/{c.challanSerial}</Typography.Text> },
          { title: 'Date', dataIndex: 'depositDate' },
          { title: 'Tax', dataIndex: 'taxAmount', align: 'right', render: (v: number) => money(v) },
          { title: 'Linked', dataIndex: 'allocated', align: 'right', render: (v: number) => money(v) },
          { title: 'Journal', dataIndex: 'journalStatus',
            render: (v: string) => <Tag color={v === 'POSTED' ? 'green' : 'orange'}>{v}</Tag> },
        ]} />}
    </Panel>

    <Panel title="Form 26Q working data" description="Quarterly TDS return data with problems to fix first. Prepare and validate the actual file in the NSDL return preparation utility.">
      <Form layout="inline" initialValues={{ fy: fyOf(new Date()), quarter: quarterOf(new Date()) }}
        onFinish={values => { run26q(values); }}>
        <Form.Item label="Financial year" name="fy"
          rules={[{ required: true }, { pattern: /^\d{4}-\d{2}$/, message: 'Use the format 2026-27' }]}>
          <Input placeholder="2026-27" />
        </Form.Item>
        <Form.Item label="Quarter" name="quarter">
          <Select style={{ minWidth: 90 }} options={[1, 2, 3, 4].map(n => ({ value: n, label: `Q${n}` }))} />
        </Form.Item>
        <Form.Item><Button type="primary" htmlType="submit" disabled={shell.busy}>Show</Button></Form.Item>
      </Form>
      {q && <>
        {q.problems.length > 0 && <Alert type="error" showIcon style={{ marginBlockStart: 12 }}
          message={<strong>Fix before filing</strong>}
          description={<ul>{q.problems.map((p, i) => <li key={i}>{p}</li>)}</ul>} />}
        <Typography.Paragraph type="secondary" style={{ marginBlock: 12 }}>
          Due {q.returnDueDate} · TDS deducted {money(q.totals.tdsDeducted)} · indicative late-deposit interest {money(q.totals.indicativeLateDepositInterest)}</Typography.Paragraph>
        <Table<Return26q['deductees'][number]> size="small" rowKey="billId" dataSource={q.deductees}
          pagination={{ pageSize: 10, hideOnSinglePage: true }} locale={{ emptyText: 'No TDS deducted in this quarter.' }}
          columns={[
            { title: 'Vendor', render: (_: unknown, d) => <>{d.vendorName}
              <div><Typography.Text type="secondary" code>{d.billNumber}</Typography.Text></div></> },
            { title: 'PAN', dataIndex: 'pan', render: (v?: string | null) => v ? <Typography.Text code>{v}</Typography.Text> : '—' },
            { title: 'Section', dataIndex: 'section' },
            { title: 'TDS', dataIndex: 'tdsDeducted', align: 'right', render: (v: number) => money(v) },
            { title: 'Late interest', dataIndex: 'indicativeLateDepositInterest', align: 'right', render: (v: number) => money(v) },
          ]} />
        <Typography.Paragraph type="secondary" style={{ marginBlockStart: 12 }}>{q.note}</Typography.Paragraph>
      </>}
    </Panel>
  </>;
}
