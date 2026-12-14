import { useEffect, useState } from 'react';
import { Plus, ShieldCheck } from 'lucide-react';
import { api } from '../api';
import { Alert, Badge, Button, Checkbox, Code, Form, FormItem, Input, Muted, Panel, Select, Table, useForm } from '../components/ui';
import type { Column } from '../components/ui';
import { ExportBar } from '../exporters';
import type { Account, Shell } from '../types';

const ACCOUNT_TYPES = ['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'];

type AccountForm = { code?: string; name?: string; type: string };
type MemberForm = { email?: string; role: string };

const accountColumns: Column<Account>[] = [
  { title: 'Code', key: 'code', render: (_, a) => <Code>{a.code}</Code> },
  { title: 'Account', dataIndex: 'name' },
  { title: 'Type', key: 'accountType', render: (_, a) => <Badge>{a.accountType}</Badge> },
];

export default function CompanyView({ companyId, accounts, reload, shell }: {
  companyId: number | ''; accounts: Account[]; reload: () => Promise<void>; shell: Shell;
}) {
  const accountForm = useForm<AccountForm>({ type: 'ASSET' });
  const memberForm = useForm<MemberForm>({ role: 'APPROVER' });
  const [invitationToken, setInvitationToken] = useState('');
  const [allowSelfApproval, setAllowSelfApproval] = useState(false);

  useEffect(() => {
    if (companyId === '') return;
    api<{ allowSelfApproval: boolean }>(`/api/v1/companies/${companyId}/settings`)
      .then(s => setAllowSelfApproval(s.allowSelfApproval))
      .catch(() => undefined);
  }, [companyId]);

  const setSelfApproval = (allow: boolean) => shell.run(async () => {
    const saved = await api<{ allowSelfApproval: boolean }>(`/api/v1/companies/${companyId}/settings`, {
      method: 'PUT', body: JSON.stringify({ allowSelfApproval: allow }),
    });
    setAllowSelfApproval(saved.allowSelfApproval);
    shell.notify(allow
      ? 'Self-approval is on. The same person can now approve their own invoices and journals, and each one is recorded in the audit log as a self-approval.'
      : 'Self-approval is off. Journals must be approved by someone other than the creator or submitter.');
  });

  const createAccount = async (values: AccountForm) => {
    const ok = await shell.run(async () => {
      if (!companyId) throw Error('Create or select a company first.');
      await api(`/api/v1/companies/${companyId}/accounts`, {
        method: 'POST', body: JSON.stringify({ code: values.code ?? '', name: values.name ?? '', accountType: values.type }),
      });
      await reload();
      shell.notify('Account created.');
    });
    if (ok) accountForm.resetFields(['code', 'name']);
  };

  const addMember = async (values: MemberForm) => {
    const memberEmail = (values.email ?? '').trim();
    const memberRole = values.role;
    const ok = await shell.run(async () => {
      if (!companyId || !memberEmail) throw Error('Select a company and enter the registered user email.');
      await api(`/api/v1/companies/${companyId}/members`, {
        method: 'POST', body: JSON.stringify({ email: memberEmail, role: memberRole }),
      });
      shell.notify(`Added ${memberRole.toLowerCase()} member. They must sign in with their own account to approve journals.`);
    });
    if (ok) memberForm.resetFields(['email']);
  };

  const inviteMember = () => shell.run(async () => {
    const { email, role } = memberForm.getFieldsValue();
    const memberEmail = (email ?? '').trim();
    if (!companyId || !memberEmail) throw Error('Select a company and enter an email address.');
    const result = await api<{ invitationToken: string; expiresAt: string; email: string; role: string }>(
      `/api/v1/companies/${companyId}/invitations`,
      { method: 'POST', body: JSON.stringify({ email: memberEmail, role }) });
    setInvitationToken(result.invitationToken);
    shell.notify(`Invitation created for ${result.email}; expires ${new Date(result.expiresAt).toLocaleString()}. Share the token only through a trusted channel.`);
  });

  const inviteLink = `${window.location.origin}/#invite=${invitationToken}`;

  return <>
    <Panel
      title="Approval control"
      description="By default an invoice or journal must be approved by someone other than the person who raised it. If you are the only person who keeps the books, you can allow yourself to approve your own documents."
      aside={<Badge color={allowSelfApproval ? 'warning' : 'success'}>
        {allowSelfApproval ? 'Self-approval on' : 'Separation of duties'}
      </Badge>}>
      <div className="space-y-4">
        <Checkbox checked={allowSelfApproval} disabled={shell.busy || !companyId}
          onChange={setSelfApproval}>
          Let the same user approve the invoices and journals they created
        </Checkbox>
        {allowSelfApproval && <Alert type="warning" icon={<ShieldCheck className="size-5 text-warning-500" />}
          message={<>
            Nobody independently checks these entries. Each self-approval is still stored in the
            audit log as <Code>JOURNAL_SELF_APPROVED</Code>. An auditor may treat this as a missing internal control, so turn
            it back off once a second person can approve.
          </>} />}
        <div><Muted>Only an owner can change this setting, and every change is recorded in the audit log.</Muted></div>
      </div>
    </Panel>

    <Panel
      title="Company team"
      description="Add a separately registered user so journals can be approved by someone other than the person who raised them."
      aside={<Badge>Maker-checker</Badge>}>
      <Form form={memberForm} layout="inline" onFinish={values => addMember(values as MemberForm)}>
        <FormItem name="email" label="Registered user email" className="w-full sm:w-72" rules={[{ required: true }, { type: 'email' }]}>
          <Input placeholder="approver@company.in" />
        </FormItem>
        <FormItem name="role" label="Role" className="w-full sm:w-48">
          <Select options={[
            { value: 'APPROVER', label: 'Approver' },
            { value: 'ACCOUNTANT', label: 'Accountant' },
            { value: 'VIEWER', label: 'Viewer' },
          ]} />
        </FormItem>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" type="submit" icon={<Plus className="size-4" />} disabled={shell.busy || !companyId}>
            Add existing user
          </Button>
          <Button icon={<Plus className="size-4" />} disabled={shell.busy || !companyId} onClick={inviteMember}>
            Create invitation
          </Button>
        </div>
      </Form>

      {invitationToken && <Alert type="success" className="mt-4"
        message="One-time invitation token"
        description={<div className="space-y-2">
          <div>Send this link only through a trusted channel: <Code className="break-all">{inviteLink}</Code></div>
          <Button size="sm" onClick={() => navigator.clipboard.writeText(inviteLink)}>Copy invitation link</Button>
        </div>} />}

      <p className="mt-3 text-gray-500 dark:text-gray-400">
        Existing users can be added directly. New users can accept a one-time invitation; tokens expire after 48 hours.
      </p>
    </Panel>

    <Panel
      id="chart-of-accounts"
      title="Chart of accounts"
      description="Configure company-specific accounts"
      aside={<div className="flex flex-wrap items-center gap-2">
        <Badge>{accounts.length} accounts</Badge>
        <ExportBar printId="chart-of-accounts" filename="chart-of-accounts" rows={accounts}
          columns={[
            { header: 'Code', value: a => a.code },
            { header: 'Account', value: a => a.name },
            { header: 'Type', value: a => a.accountType },
          ]} />
      </div>}>
      <Form form={accountForm} layout="inline" className="mb-4" onFinish={values => createAccount(values as AccountForm)}>
        <FormItem name="code" label="Code" className="w-full sm:w-40" rules={[{ required: true }]}>
          <Input placeholder="1000" />
        </FormItem>
        <FormItem name="name" label="Account name" className="w-full sm:w-64" rules={[{ required: true }]}>
          <Input placeholder="Bank" />
        </FormItem>
        <FormItem name="type" label="Type" className="w-full sm:w-48">
          <Select options={ACCOUNT_TYPES.map(t => ({ value: t, label: t }))} />
        </FormItem>
        <Button variant="primary" type="submit" icon={<Plus className="size-4" />} disabled={shell.busy || !companyId}>
          Add account
        </Button>
      </Form>

      <Table<Account> rowKey="id" columns={accountColumns} dataSource={accounts}
        pagination={{ pageSize: 10, hideOnSinglePage: true }}
        locale={{ emptyText: 'Create your first account above.' }} />
    </Panel>
  </>;
}
