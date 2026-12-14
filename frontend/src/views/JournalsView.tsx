import { Plus } from 'lucide-react';
import { api, money } from '../api';
import { Badge, Button, Code, DateInput, Form, FormItem, Input, InputNumber, Muted, Panel, Select, Table, useConfirm, useForm } from '../components/ui';
import type { Column } from '../components/ui';
import { ExportBar } from '../exporters';
import type { Account, Journal, Shell, TrialRow } from '../types';

const todayIso = () => new Date().toISOString().slice(0, 10);

type JournalForm = {
  description: string; date: string; debitAccount?: number; creditAccount?: number; amount: number;
};

function JournalAction({ journal, busy, onSubmit, onApprove, onPost, onReverse }: {
  journal: Journal; busy: boolean;
  onSubmit: () => void; onApprove: () => void; onPost: () => void; onReverse: () => void;
}) {
  if (journal.status === 'DRAFT')
    return <Button size="sm" variant="primary" disabled={busy} onClick={onSubmit}>Submit for approval</Button>;
  if (journal.status === 'SUBMITTED')
    return <Button size="sm" variant="primary" disabled={busy} onClick={onApprove}>Approve</Button>;
  if (journal.status === 'APPROVED')
    return <Button size="sm" variant="primary" disabled={busy} onClick={onPost}>Post approved</Button>;
  if (journal.status === 'POSTED' && !journal.reversalOfJournalId && !journal.reversedByJournalId)
    return <Button size="sm" disabled={busy} onClick={onReverse}>Reverse</Button>;
  return <Muted>
    {journal.reversalOfJournalId ? `Reversal of #${journal.reversalOfJournalId}`
      : journal.reversedByJournalId ? `Reversal draft #${journal.reversedByJournalId} pending`
        : 'In ledger'}
  </Muted>;
}

export default function JournalsView({ companyId, accounts, journals, trial, debits, credits, reload, shell }: {
  companyId: number | ''; accounts: Account[]; journals: Journal[]; trial: TrialRow[];
  debits: number; credits: number; reload: () => Promise<void>; shell: Shell;
}) {
  const confirm = useConfirm();
  const form = useForm<JournalForm>({ description: 'Opening capital', date: todayIso(), amount: 100000 });

  const createJournal = (values: Partial<JournalForm>) => shell.run(async () => {
    const { description, debitAccount, creditAccount } = values;
    if (!companyId || !debitAccount || !creditAccount) throw Error('Select a company and both accounts.');
    const value = Number(values.amount);
    if (!Number.isFinite(value) || value <= 0) throw Error('Amount must be greater than zero.');
    const journal = await api<Journal>(`/api/v1/companies/${companyId}/journals`, {
      method: 'POST',
      body: JSON.stringify({
        journalDate: (values.date ?? '').slice(0, 10), description, lines: [
          { accountId: Number(debitAccount), description: 'Debit line', debit: value, credit: 0 },
          { accountId: Number(creditAccount), description: 'Credit line', debit: 0, credit: value },
        ],
      }),
    });
    await reload();
    shell.notify(`Draft journal #${journal.id} created.`);
  });

  const transition = (id: number, action: 'submit' | 'approve' | 'post', done: string) => shell.run(async () => {
    await api(`/api/v1/companies/${companyId}/journals/${id}/${action}`, { method: 'POST' });
    await reload();
    shell.notify(done);
  });

  const reverse = (id: number) => shell.run(async () => {
    if (!await confirm(`Create an equal-and-opposite reversal for journal #${id}?`)) return;
    const reversal = await api<Journal>(`/api/v1/companies/${companyId}/journals/${id}/reverse`, {
      method: 'POST', body: JSON.stringify({ reversalDate: todayIso() }),
    });
    await reload();
    shell.notify(`Reversal draft #${reversal.id} created for journal #${id}. Submit it for approval before it affects the ledger.`);
  });

  const accountOptions = accounts.map(a => ({ value: a.id, label: `${a.code} — ${a.name}` }));

  const journalColumns: Column<Journal>[] = [
    { title: 'Journal', key: 'journal', render: (_, j) => <Code>JE-{String(j.id).padStart(5, '0')}</Code> },
    { title: 'Date', dataIndex: 'journalDate' },
    { title: 'Description', dataIndex: 'description' },
    {
      title: 'Status', key: 'status',
      render: (_, j) => <Badge color={j.status === 'POSTED' || j.status === 'APPROVED' ? 'success' : 'warning'}>{j.status}</Badge>,
    },
    {
      title: 'Action', key: 'action',
      render: (_, j) => <JournalAction journal={j} busy={shell.busy}
        onSubmit={() => transition(j.id, 'submit', `Journal #${j.id} submitted for independent approval.`)}
        onApprove={() => transition(j.id, 'approve', `Journal #${j.id} approved. It can now be posted.`)}
        onPost={() => transition(j.id, 'post', `Journal #${j.id} posted.`)}
        onReverse={() => reverse(j.id)} />,
    },
  ];

  const trialColumns: Column<TrialRow>[] = [
    { title: 'Code', key: 'code', render: (_, r) => <Code>{r.code}</Code> },
    { title: 'Account', dataIndex: 'name' },
    { title: 'Type', dataIndex: 'accountType' },
    { title: 'Last entry', key: 'lastEntryDate', render: (_, r) => r.lastEntryDate || <Muted>—</Muted> },
    { title: 'Debits', key: 'debitTotal', align: 'right', render: (_, r) => money(Number(r.debitTotal)) },
    { title: 'Credits', key: 'creditTotal', align: 'right', render: (_, r) => money(Number(r.creditTotal)) },
  ];

  return <>
    <Panel title="New journal" description="Balanced double-entry transaction" aside={<Badge color="warning">Draft</Badge>}>
      <Form form={form} layout="inline" onFinish={values => createJournal(values)}>
        <FormItem name="description" label="Description" rules={[{ required: true }]}><Input /></FormItem>
        <FormItem name="date" label="Date" rules={[{ required: true }]}><DateInput /></FormItem>
        <FormItem name="debitAccount" label="Debit account" rules={[{ required: true }]} className="w-64">
          <Select placeholder="Select account" options={accountOptions} />
        </FormItem>
        <FormItem name="creditAccount" label="Credit account" rules={[{ required: true }]} className="w-64">
          <Select placeholder="Select account" options={accountOptions} />
        </FormItem>
        <FormItem name="amount" label="Amount (INR)" rules={[{ required: true }]}>
          <InputNumber min={0.01} step={0.01} />
        </FormItem>
        <Button variant="primary" type="submit" icon={<Plus className="size-4" />} disabled={shell.busy || !companyId}>
          Create draft journal
        </Button>
      </Form>
      <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">
        Maker-checker workflow is enforced by the API: the submitter cannot approve their own journal.
      </p>
    </Panel>

    <Panel id="journals-list" title="Recent journals" description="Draft → submitted → independently approved → posted"
      aside={<>
        <Badge>{journals.length} total</Badge>
        <ExportBar printId="journals-list" filename="journals" rows={journals}
          columns={[
            { header: 'Journal', value: j => `JE-${String(j.id).padStart(5, '0')}` },
            { header: 'Date', value: j => j.journalDate },
            { header: 'Description', value: j => j.description },
            { header: 'Status', value: j => j.status },
          ]} />
      </>}>
      <Table<Journal> rowKey="id" columns={journalColumns} dataSource={journals}
        pagination={{ pageSize: 10, hideOnSinglePage: true }}
        locale={{ emptyText: 'No journals yet. Create one above.' }} />
    </Panel>

    <Panel id="journals-trial" title="Trial balance" description="Posted transactions only · current calendar year to date"
      aside={<>
        <Badge>INR</Badge>
        <ExportBar printId="journals-trial" filename="trial-balance" rows={trial}
          columns={[
            { header: 'Code', value: r => r.code },
            { header: 'Account', value: r => r.name },
            { header: 'Type', value: r => r.accountType },
            { header: 'Last entry', value: r => r.lastEntryDate || '' },
            { header: 'Debits', value: r => r.debitTotal },
            { header: 'Credits', value: r => r.creditTotal },
          ]} />
      </>}>
      <Table<TrialRow> rowKey="accountId" columns={trialColumns} dataSource={trial}
        pagination={{ pageSize: 10, hideOnSinglePage: true }}
        locale={{ emptyText: 'Post a journal to see the trial balance.' }}
        summary={() => trial.length ? <Table.Summary.Row>
          <Table.Summary.Cell index={0} colSpan={4}><strong>Total</strong></Table.Summary.Cell>
          <Table.Summary.Cell index={4} align="right"><strong>{money(debits)}</strong></Table.Summary.Cell>
          <Table.Summary.Cell index={5} align="right"><strong>{money(credits)}</strong></Table.Summary.Cell>
        </Table.Summary.Row> : null} />
    </Panel>
  </>;
}
