import { useEffect, useState } from 'react';
import { Alert, Button, Checkbox, Space, Tag, Typography } from 'antd';
import { PlusOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import { ProForm, ProFormSelect, ProFormText, ProTable } from '@ant-design/pro-components';
import type { ProColumns } from '@ant-design/pro-components';
import { api } from '../api';
import { Panel } from '../ui';
import { ExportBar } from '../exporters';
import type { Account, Shell } from '../types';

const ACCOUNT_TYPES = ['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'];

type AccountForm = { code?: string; name?: string; type: string };
type MemberForm = { email?: string; role: string };

const accountColumns: ProColumns<Account>[] = [
  { title: 'Code', key: 'code', render: (_, a) => <Typography.Text code>{a.code}</Typography.Text> },
  { title: 'Account', dataIndex: 'name' },
  { title: 'Type', key: 'accountType', render: (_, a) => <Tag>{a.accountType}</Tag> },
];

export default function CompanyView({ companyId, accounts, reload, shell }: {
  companyId: number | ''; accounts: Account[]; reload: () => Promise<void>; shell: Shell;
}) {
  const [accountForm] = ProForm.useForm<AccountForm>();
  const [memberForm] = ProForm.useForm<MemberForm>();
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
      aside={<Tag color={allowSelfApproval ? 'warning' : 'success'}>
        {allowSelfApproval ? 'Self-approval on' : 'Separation of duties'}
      </Tag>}>
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Checkbox checked={allowSelfApproval} disabled={shell.busy || !companyId}
          onChange={e => setSelfApproval(e.target.checked)}>
          Let the same user approve the invoices and journals they created
        </Checkbox>
        {allowSelfApproval && <Alert type="warning" showIcon icon={<SafetyCertificateOutlined />}
          message={<>
            Nobody independently checks these entries. Each self-approval is still stored in the
            audit log as <Typography.Text code>JOURNAL_SELF_APPROVED</Typography.Text>. An auditor may treat this as a missing internal control, so turn
            it back off once a second person can approve.
          </>} />}
        <Typography.Text type="secondary">Only an owner can change this setting, and every change is recorded in the audit log.</Typography.Text>
      </Space>
    </Panel>

    <Panel
      title="Company team"
      description="Add a separately registered user so journals can be approved by someone other than the person who raised them."
      aside={<Tag>Maker-checker</Tag>}>
      <ProForm<MemberForm>
        form={memberForm}
        layout="inline"
        initialValues={{ role: 'APPROVER' }}
        onFinish={async values => { await addMember(values); }}
        submitter={{
          render: () => <Space>
            <Button type="primary" htmlType="submit" icon={<PlusOutlined />} disabled={shell.busy || !companyId}>
              Add existing user
            </Button>
            <Button icon={<PlusOutlined />} disabled={shell.busy || !companyId} onClick={inviteMember}>
              Create invitation
            </Button>
          </Space>,
        }}>
        <ProFormText name="email" label="Registered user email" placeholder="approver@company.in"
          rules={[{ required: true }, { type: 'email' }]} />
        <ProFormSelect name="role" label="Role" allowClear={false}
          options={[
            { value: 'APPROVER', label: 'Approver' },
            { value: 'ACCOUNTANT', label: 'Accountant' },
            { value: 'VIEWER', label: 'Viewer' },
          ]} />
      </ProForm>

      {invitationToken && <Alert type="success" showIcon style={{ marginBlockStart: 16 }}
        message="One-time invitation token"
        description={<Space direction="vertical">
          <span>Send this link only through a trusted channel: <Typography.Text code>{inviteLink}</Typography.Text></span>
          <Button size="small" onClick={() => navigator.clipboard.writeText(inviteLink)}>Copy invitation link</Button>
        </Space>} />}

      <Typography.Paragraph type="secondary" style={{ marginBlockStart: 12, marginBlockEnd: 0 }}>
        Existing users can be added directly. New users can accept a one-time invitation; tokens expire after 48 hours.
      </Typography.Paragraph>
    </Panel>

    <Panel
      id="chart-of-accounts"
      title="Chart of accounts"
      description="Configure company-specific accounts"
      aside={<Space>
        <Tag>{accounts.length} accounts</Tag>
        <ExportBar printId="chart-of-accounts" filename="chart-of-accounts" rows={accounts}
          columns={[
            { header: 'Code', value: a => a.code },
            { header: 'Account', value: a => a.name },
            { header: 'Type', value: a => a.accountType },
          ]} />
      </Space>}>
      <ProForm<AccountForm>
        form={accountForm}
        layout="inline"
        initialValues={{ type: 'ASSET' }}
        onFinish={async values => { await createAccount(values); }}
        submitter={{
          render: () => <Button type="primary" htmlType="submit" icon={<PlusOutlined />} disabled={shell.busy || !companyId}>
            Add account
          </Button>,
        }}>
        <ProFormText name="code" label="Code" placeholder="1000" rules={[{ required: true }]} />
        <ProFormText name="name" label="Account name" placeholder="Bank" rules={[{ required: true }]} />
        <ProFormSelect name="type" label="Type" allowClear={false}
          options={ACCOUNT_TYPES.map(t => ({ value: t, label: t }))} />
      </ProForm>

      <ProTable<Account> rowKey="id" columns={accountColumns} dataSource={accounts}
        search={false} options={false} toolBarRender={false} cardProps={false}
        pagination={{ pageSize: 10, hideOnSinglePage: true }}
        locale={{ emptyText: 'Create your first account above.' }} />
    </Panel>
  </>;
}
