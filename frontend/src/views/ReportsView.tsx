import { useState } from 'react';
import { BarChart3, BookOpen } from 'lucide-react';
import { api, money } from '../api';
import { Badge, Button, Code, DateInput, Form, FormItem, Muted, Panel, Select, Table, useForm } from '../components/ui';
import { ExportBar } from '../exporters';
import type { Account, Shell } from '../types';

type Row = { accountId: number; code: string; name: string; amount: number };
type PnlRow = Row & { key: string; expense: boolean };
type Pnl = { from: string; to: string; income: Row[]; expenses: Row[]; totalIncome: number; totalExpenses: number; netProfit: number };
type TrialRow = { accountId: number; code: string; name: string; accountType: string; debitTotal: number; creditTotal: number; lastEntryDate?: string | null };
type LedgerLine = { journalId: number; date: string; description: string; lineDescription?: string | null; debit: number; credit: number; balance: number };
type LedgerRow = LedgerLine & { key: string; opening: boolean };
type Ledger = {
  code: string; name: string; accountType: string; normalBalance: 'DEBIT' | 'CREDIT';
  from: string; to: string; openingBalance: number; lines: LedgerLine[];
  totalDebits: number; totalCredits: number; closingBalance: number;
};

const iso = (d: Date) => d.toISOString().slice(0, 10);
const financialYear = (offset = 0) => {
  const now = new Date();
  const year = (now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1) + offset;
  return { from: `${year}-04-01`, to: `${year + 1}-03-31`, label: `FY ${year}-${String(year + 1).slice(2)}` };
};

/** Shows a balance with its Dr/Cr side so a negative number never has to be read as a sign. */
const sided = (value: number, normal: 'DEBIT' | 'CREDIT') => {
  const amount = Number(value) || 0;
  const side = amount < 0 ? (normal === 'CREDIT' ? 'Dr' : 'Cr') : normal === 'CREDIT' ? 'Cr' : 'Dr';
  return `${money(Math.abs(amount))} ${side}`;
};

export default function ReportsView({ companyId, accounts, shell }: {
  companyId: number | ''; accounts: Account[]; shell: Shell;
}) {
  const thisFy = financialYear();
  const periodForm = useForm<{ from: string; to: string }>({ from: thisFy.from, to: iso(new Date()) });
  const ledgerForm = useForm<{ accountId: number }>();
  const from = periodForm.values.from ?? '';
  const to = periodForm.values.to ?? '';
  const accountId = ledgerForm.values.accountId === undefined ? '' : String(ledgerForm.values.accountId);
  const [pnl, setPnl] = useState<Pnl | null>(null);
  const [trial, setTrial] = useState<TrialRow[] | null>(null);
  const [ledger, setLedger] = useState<Ledger | null>(null);

  const range = `from=${from}&to=${to}`;
  const base = `/api/v1/companies/${companyId}/reports`;

  const requirePeriod = () => {
    if (!companyId) throw Error('Select a company first.');
    if (from > to) throw Error("'From' must be on or before 'To'.");
  };

  const runStatements = () => shell.run(async () => {
    requirePeriod();
    const [p, t] = await Promise.all([
      api<Pnl>(`${base}/profit-and-loss?${range}`),
      api<TrialRow[]>(`${base}/trial-balance?${range}`),
    ]);
    setPnl(p); setTrial(t);
    shell.notify(`Statements ready for ${from} to ${to}. Posted journals only.`);
  });

  const runLedger = () => shell.run(async () => {
    requirePeriod();
    if (!accountId) throw Error('Select an account to see its ledger.');
    setLedger(await api<Ledger>(`${base}/ledger?accountId=${accountId}&${range}`));
  });

  const preset = (next: { from: string; to: string }) => periodForm.setFieldsValue({ from: next.from, to: next.to });
  const now = new Date();
  const presets = [
    { label: 'This month', from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: iso(now) },
    { label: 'This quarter', from: iso(new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1)), to: iso(now) },
    { label: thisFy.label, from: thisFy.from, to: thisFy.to },
    { label: financialYear(-1).label, from: financialYear(-1).from, to: financialYear(-1).to },
  ];

  const debitTotal = (trial || []).reduce((s, r) => s + Number(r.debitTotal || 0), 0);
  const creditTotal = (trial || []).reduce((s, r) => s + Number(r.creditTotal || 0), 0);

  return <>
    <Panel
      title="Reporting period"
      description="Every report below covers posted journals only, between and including these dates."
      aside={<Badge>Posted only</Badge>}>
      <Form form={periodForm} onFinish={() => { runStatements(); }} layout="inline">
        <FormItem label="From" name="from" rules={[{ required: true }]}><DateInput /></FormItem>
        <FormItem label="To" name="to" rules={[{ required: true }]}><DateInput /></FormItem>
        <Button variant="primary" type="submit" icon={<BarChart3 className="size-4" />}
          disabled={shell.busy || !companyId}>Run profit &amp; loss</Button>
      </Form>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {presets.map(p => <Button key={p.label} size="sm" onClick={() => preset(p)}>{p.label}</Button>)}
      </div>
    </Panel>

    {pnl && <Panel
      id="report-pnl"
      title="Profit and loss"
      description={`${pnl.from} to ${pnl.to}`}
      aside={<>
        <Badge color={Number(pnl.netProfit) >= 0 ? 'green' : 'red'}>
          {Number(pnl.netProfit) >= 0 ? 'Profit' : 'Loss'} {money(Math.abs(Number(pnl.netProfit)))}
        </Badge>
        <ExportBar printId="report-pnl" filename={`profit-and-loss-${pnl.from}-to-${pnl.to}`}
          rows={[...pnl.income.map(r => ({ ...r, group: 'Income' })),
          ...pnl.expenses.map(r => ({ ...r, group: 'Expense' }))]}
          columns={[
            { header: 'Group', value: r => r.group },
            { header: 'Code', value: r => r.code },
            { header: 'Account', value: r => r.name },
            { header: 'Amount', value: r => r.amount },
          ]} />
      </>}>
      <Table<PnlRow> size="small" rowKey="key" pagination={false}
        locale={{ emptyText: 'No posted income or expense entries in this period.' }}
        dataSource={[...pnl.income.map(r => ({ ...r, key: `i${r.accountId}`, expense: false })),
        ...pnl.expenses.map(r => ({ ...r, key: `e${r.accountId}`, expense: true }))]}
        columns={[
          { title: 'Code', dataIndex: 'code', render: (v: string) => <Code>{v}</Code> },
          { title: 'Account', dataIndex: 'name' },
          { title: 'Amount', dataIndex: 'amount', align: 'right',
            render: (_: number, r: PnlRow) => r.expense ? `(${money(r.amount)})` : money(r.amount) },
        ]}
        summary={() => <Table.Summary>
          <Table.Summary.Row>
            <Table.Summary.Cell index={0} colSpan={2}><strong>Total income</strong></Table.Summary.Cell>
            <Table.Summary.Cell index={1} align="right"><strong>{money(pnl.totalIncome)}</strong></Table.Summary.Cell>
          </Table.Summary.Row>
          <Table.Summary.Row>
            <Table.Summary.Cell index={0} colSpan={2}><strong>Total expenses</strong></Table.Summary.Cell>
            <Table.Summary.Cell index={1} align="right"><strong>({money(pnl.totalExpenses)})</strong></Table.Summary.Cell>
          </Table.Summary.Row>
          <Table.Summary.Row>
            <Table.Summary.Cell index={0} colSpan={2}>
              <strong>{Number(pnl.netProfit) >= 0 ? 'Net profit' : 'Net loss'}</strong></Table.Summary.Cell>
            <Table.Summary.Cell index={1} align="right"><strong>{money(pnl.netProfit)}</strong></Table.Summary.Cell>
          </Table.Summary.Row>
        </Table.Summary>} />
    </Panel>}

    {trial && <Panel id="report-trial" title="Trial balance" description={`${from} to ${to}`}
      aside={<>
        <Badge color={debitTotal === creditTotal ? 'green' : 'red'}>
          {debitTotal === creditTotal ? 'Balanced' : 'Out of balance'}</Badge>
        <ExportBar printId="report-trial" filename={`trial-balance-${from}-to-${to}`} rows={trial}
          columns={[
            { header: 'Code', value: r => r.code },
            { header: 'Account', value: r => r.name },
            { header: 'Type', value: r => r.accountType },
            { header: 'Last entry', value: r => r.lastEntryDate || '' },
            { header: 'Debits', value: r => r.debitTotal },
            { header: 'Credits', value: r => r.creditTotal },
          ]} />
      </>}>
      <Table<TrialRow> size="small" rowKey="accountId" pagination={false} dataSource={trial}
        locale={{ emptyText: 'Nothing posted in this period.' }}
        columns={[
          { title: 'Code', dataIndex: 'code', render: (v: string) => <Code>{v}</Code> },
          { title: 'Account', dataIndex: 'name' },
          { title: 'Type', dataIndex: 'accountType' },
          { title: 'Last entry', dataIndex: 'lastEntryDate',
            render: (v?: string | null) => v || <Muted>—</Muted> },
          { title: 'Debits', dataIndex: 'debitTotal', align: 'right', render: (v: number) => money(Number(v)) },
          { title: 'Credits', dataIndex: 'creditTotal', align: 'right', render: (v: number) => money(Number(v)) },
        ]}
        summary={() => <Table.Summary.Row>
          <Table.Summary.Cell index={0} colSpan={4}><strong>Total</strong></Table.Summary.Cell>
          <Table.Summary.Cell index={1} align="right"><strong>{money(debitTotal)}</strong></Table.Summary.Cell>
          <Table.Summary.Cell index={2} align="right"><strong>{money(creditTotal)}</strong></Table.Summary.Cell>
        </Table.Summary.Row>} />
    </Panel>}

    <Panel
      id="report-ledger"
      title={<><BookOpen className="size-4" />Account ledger</>}
      description="Opening balance, every posted entry in the period, and the running balance for one account."
      aside={ledger ? <ExportBar printId="report-ledger"
        filename={`ledger-${ledger.code}-${ledger.from}-to-${ledger.to}`} rows={ledger.lines}
        columns={[
          { header: 'Date', value: l => l.date },
          { header: 'Journal', value: l => `JE-${String(l.journalId).padStart(5, '0')}` },
          { header: 'Narration', value: l => l.lineDescription || l.description },
          { header: 'Debit', value: l => l.debit },
          { header: 'Credit', value: l => l.credit },
          { header: 'Balance', value: l => l.balance },
        ]} /> : undefined}>
      <Form form={ledgerForm} layout="inline" onFinish={() => { runLedger(); }}>
        <FormItem label="Account" name="accountId" rules={[{ required: true, message: 'Select an account' }]} className="w-72">
          <Select placeholder="Select account"
            options={accounts.map(a => ({ value: a.id, label: `${a.code} — ${a.name}` }))} />
        </FormItem>
        <Button variant="primary" type="submit" icon={<BookOpen className="size-4" />}
          disabled={shell.busy || !companyId}>Show ledger</Button>
      </Form>

      {ledger && <Table<LedgerRow> size="small" rowKey="key" pagination={false} className="mt-3"
        dataSource={[
          { key: 'opening', opening: true, date: ledger.from, journalId: 0, description: '', debit: 0, credit: 0, balance: ledger.openingBalance },
          ...ledger.lines.map((l, i) => ({ ...l, key: `${l.journalId}-${i}`, opening: false })),
        ]}
        columns={[
          { title: 'Date', dataIndex: 'date' },
          { title: 'Journal', dataIndex: 'journalId',
            render: (v: number, r: LedgerRow) => r.opening ? <Muted>—</Muted>
              : <Code>JE-{String(v).padStart(5, '0')}</Code> },
          { title: 'Narration',
            render: (_: unknown, r: LedgerRow) => r.opening ? <strong>Opening balance</strong> : (r.lineDescription || r.description) },
          { title: 'Debit', dataIndex: 'debit', align: 'right',
            render: (v: number, r: LedgerRow) => !r.opening && Number(v) ? money(v) : '' },
          { title: 'Credit', dataIndex: 'credit', align: 'right',
            render: (v: number, r: LedgerRow) => !r.opening && Number(v) ? money(v) : '' },
          { title: 'Balance', dataIndex: 'balance', align: 'right',
            render: (v: number) => sided(v, ledger.normalBalance) },
        ]}
        summary={() => <Table.Summary.Row>
          <Table.Summary.Cell index={0} colSpan={3}><strong>Closing balance</strong></Table.Summary.Cell>
          <Table.Summary.Cell index={1} align="right"><strong>{money(ledger.totalDebits)}</strong></Table.Summary.Cell>
          <Table.Summary.Cell index={2} align="right"><strong>{money(ledger.totalCredits)}</strong></Table.Summary.Cell>
          <Table.Summary.Cell index={3} align="right">
            <strong>{sided(ledger.closingBalance, ledger.normalBalance)}</strong></Table.Summary.Cell>
        </Table.Summary.Row>} />}
      {!ledger && <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">
        Pick an account and select the period above.</p>}
    </Panel>
  </>;
}
