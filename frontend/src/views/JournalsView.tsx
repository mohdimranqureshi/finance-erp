import { App, Button, Space, Table, Tag, Typography } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { ProForm, ProFormDatePicker, ProFormDigit, ProFormSelect, ProFormText, ProTable } from '@ant-design/pro-components';
import type { ProColumns } from '@ant-design/pro-components';
import { api, money } from '../api';
import { Panel } from '../ui';
import { ExportBar } from '../exporters';
import type { Account, Journal, Shell, TrialRow } from '../types';

const todayIso = () => new Date().toISOString().slice(0, 10);

type JournalForm = {
  description: string; date: unknown; debitAccount?: number; creditAccount?: number; amount: number;
};

const dateText = (value: unknown) =>
  typeof value === 'string' ? value.slice(0, 10) : (value as { format(f: string): string }).format('YYYY-MM-DD');

function JournalAction({ journal, busy, onSubmit, onApprove, onPost, onReverse }: {
  journal: Journal; busy: boolean;
  onSubmit: () => void; onApprove: () => void; onPost: () => void; onReverse: () => void;
}) {
  if (journal.status === 'DRAFT')
    return <Button size="small" type="primary" disabled={busy} onClick={onSubmit}>Submit for approval</Button>;
  if (journal.status === 'SUBMITTED')
    return <Button size="small" type="primary" disabled={busy} onClick={onApprove}>Approve</Button>;
  if (journal.status === 'APPROVED')
    return <Button size="small" type="primary" disabled={busy} onClick={onPost}>Post approved</Button>;
  if (journal.status === 'POSTED' && !journal.reversalOfJournalId && !journal.reversedByJournalId)
    return <Button size="small" disabled={busy} onClick={onReverse}>Reverse</Button>;
  return <Typography.Text type="secondary">
    {journal.reversalOfJournalId ? `Reversal of #${journal.reversalOfJournalId}`
      : journal.reversedByJournalId ? `Reversal draft #${journal.reversedByJournalId} pending`
        : 'In ledger'}
  </Typography.Text>;
}

export default function JournalsView({ companyId, accounts, journals, trial, debits, credits, reload, shell }: {
  companyId: number | ''; accounts: Account[]; journals: Journal[]; trial: TrialRow[];
  debits: number; credits: number; reload: () => Promise<void>; shell: Shell;
}) {
  const { modal } = App.useApp();
  const confirm = (content: string) => new Promise<boolean>(resolve => {
    modal.confirm({ title: content, onOk: () => resolve(true), onCancel: () => resolve(false) });
  });

  const createJournal = (values: JournalForm) => shell.run(async () => {
    const { description, debitAccount, creditAccount } = values;
    if (!companyId || !debitAccount || !creditAccount) throw Error('Select a company and both accounts.');
    const value = Number(values.amount);
    if (!Number.isFinite(value) || value <= 0) throw Error('Amount must be greater than zero.');
    const journal = await api<Journal>(`/api/v1/companies/${companyId}/journals`, {
      method: 'POST',
      body: JSON.stringify({
        journalDate: dateText(values.date), description, lines: [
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

  const journalColumns: ProColumns<Journal>[] = [
    { title: 'Journal', key: 'journal', render: (_, j) => <Typography.Text code>JE-{String(j.id).padStart(5, '0')}</Typography.Text> },
    { title: 'Date', dataIndex: 'journalDate' },
    { title: 'Description', dataIndex: 'description' },
    {
      title: 'Status', key: 'status',
      render: (_, j) => <Tag color={j.status === 'POSTED' || j.status === 'APPROVED' ? 'success' : 'warning'}>{j.status}</Tag>,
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

  const trialColumns: ProColumns<TrialRow>[] = [
    { title: 'Code', key: 'code', render: (_, r) => <Typography.Text code>{r.code}</Typography.Text> },
    { title: 'Account', dataIndex: 'name' },
    { title: 'Type', dataIndex: 'accountType' },
    { title: 'Last entry', key: 'lastEntryDate', render: (_, r) => r.lastEntryDate || <Typography.Text type="secondary">—</Typography.Text> },
    { title: 'Debits', key: 'debitTotal', align: 'right', render: (_, r) => money(Number(r.debitTotal)) },
    { title: 'Credits', key: 'creditTotal', align: 'right', render: (_, r) => money(Number(r.creditTotal)) },
  ];

  return <>
    <Panel title="New journal" description="Balanced double-entry transaction" aside={<Tag color="warning">Draft</Tag>}>
      <ProForm<JournalForm>
        layout="inline"
        initialValues={{ description: 'Opening capital', date: todayIso(), amount: 100000 }}
        onFinish={async values => { await createJournal(values); }}
        submitter={{
          render: () => <Button type="primary" htmlType="submit" icon={<PlusOutlined />} disabled={shell.busy || !companyId}>
            Create draft journal
          </Button>,
        }}>
        <ProFormText name="description" label="Description" rules={[{ required: true }]} />
        <ProFormDatePicker name="date" label="Date" rules={[{ required: true }]} allowClear={false} />
        <ProFormSelect name="debitAccount" label="Debit account" placeholder="Select account" width="md"
          options={accountOptions} rules={[{ required: true }]} />
        <ProFormSelect name="creditAccount" label="Credit account" placeholder="Select account" width="md"
          options={accountOptions} rules={[{ required: true }]} />
        <ProFormDigit name="amount" label="Amount (INR)" min={0.01} fieldProps={{ step: 0.01, precision: 2 }}
          rules={[{ required: true }]} />
      </ProForm>
      <Typography.Paragraph type="secondary" style={{ marginBlockStart: 12, marginBlockEnd: 0 }}>
        Maker-checker workflow is enforced by the API: the submitter cannot approve their own journal.
      </Typography.Paragraph>
    </Panel>

    <Panel id="journals-list" title="Recent journals" description="Draft → submitted → independently approved → posted"
      aside={<Space>
        <Tag>{journals.length} total</Tag>
        <ExportBar printId="journals-list" filename="journals" rows={journals}
          columns={[
            { header: 'Journal', value: j => `JE-${String(j.id).padStart(5, '0')}` },
            { header: 'Date', value: j => j.journalDate },
            { header: 'Description', value: j => j.description },
            { header: 'Status', value: j => j.status },
          ]} />
      </Space>}>
      <ProTable<Journal> rowKey="id" columns={journalColumns} dataSource={journals}
        search={false} options={false} toolBarRender={false} cardProps={false}
        pagination={{ pageSize: 10, hideOnSinglePage: true }}
        locale={{ emptyText: 'No journals yet. Create one above.' }} />
    </Panel>

    <Panel id="journals-trial" title="Trial balance" description="Posted transactions only · current calendar year to date"
      aside={<Space>
        <Tag>INR</Tag>
        <ExportBar printId="journals-trial" filename="trial-balance" rows={trial}
          columns={[
            { header: 'Code', value: r => r.code },
            { header: 'Account', value: r => r.name },
            { header: 'Type', value: r => r.accountType },
            { header: 'Last entry', value: r => r.lastEntryDate || '' },
            { header: 'Debits', value: r => r.debitTotal },
            { header: 'Credits', value: r => r.creditTotal },
          ]} />
      </Space>}>
      <ProTable<TrialRow> rowKey="accountId" columns={trialColumns} dataSource={trial}
        search={false} options={false} toolBarRender={false} cardProps={false}
        pagination={{ pageSize: 10, hideOnSinglePage: true }}
        locale={{ emptyText: 'Post a journal to see the trial balance.' }}
        summary={() => trial.length ? <Table.Summary.Row>
          <Table.Summary.Cell index={0} colSpan={4}><Typography.Text strong>Total</Typography.Text></Table.Summary.Cell>
          <Table.Summary.Cell index={4} align="right"><Typography.Text strong>{money(debits)}</Typography.Text></Table.Summary.Cell>
          <Table.Summary.Cell index={5} align="right"><Typography.Text strong>{money(credits)}</Typography.Text></Table.Summary.Cell>
        </Table.Summary.Row> : null} />
    </Panel>
  </>;
}
