import { useCallback, useEffect, useState } from 'react';
import { App, Button, Space, Tag, Typography } from 'antd';
import { CheckCircleOutlined, DeleteOutlined, KeyOutlined, PlusOutlined, UserDeleteOutlined } from '@ant-design/icons';
import { ProForm, ProFormText, ProTable } from '@ant-design/pro-components';
import type { ProColumns } from '@ant-design/pro-components';
import { api } from '../api';
import { Panel } from '../ui';
import type { Shell } from '../types';

type User = {
  id: number; email: string; displayName: string;
  active: boolean; admin: boolean; mfaEnabled: boolean; createdAt: string; companyCount: number;
};
type UserForm = { name?: string; email?: string; password?: string };

export default function UsersView({ shell, currentEmail }: { shell: Shell; currentEmail: string }) {
  const { modal } = App.useApp();
  const confirm = (content: string) => new Promise<boolean>(resolve => {
    modal.confirm({ title: content, onOk: () => resolve(true), onCancel: () => resolve(false) });
  });
  const [form] = ProForm.useForm<UserForm>();
  const [users, setUsers] = useState<User[]>([]);

  const loadUsers = useCallback(async () => setUsers(await api<User[]>('/api/v1/admin/users')), []);
  useEffect(() => { loadUsers().catch(() => undefined); }, [loadUsers]);

  const createUser = async (values: UserForm) => {
    const name = values.name ?? '';
    const email = values.email ?? '';
    const password = values.password ?? '';
    const ok = await shell.run(async () => {
      if (password.length < 12) throw Error('Use a password with at least 12 characters.');
      await api('/api/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password, displayName: name.trim() }),
      });
      await loadUsers();
      shell.notify(`Account created for ${email.trim()}. Share the password through a trusted channel, then add them to a company.`);
    });
    if (ok) form.resetFields();
  };

  const setActive = (user: User, active: boolean) => shell.run(async () => {
    await api(`/api/v1/admin/users/${user.id}/${active ? 'enable' : 'disable'}`, { method: 'POST' });
    await loadUsers();
    shell.notify(active
      ? `${user.email} can sign in again.`
      : `${user.email} is deactivated, signed out everywhere and can no longer sign in. Their accounting history is unchanged.`);
  });

  const resetMfa = (user: User) => shell.run(async () => {
    if (!await confirm(`Reset two-factor authentication for ${user.email}? Their authenticator and recovery codes stop working and they are signed out everywhere. Verify their identity first.`)) return;
    await api(`/api/v1/admin/users/${user.id}/mfa/reset`, { method: 'POST' });
    await loadUsers();
    shell.notify(`Two-factor authentication was reset for ${user.email}. They can sign in with their password and set it up again.`);
  });

  const remove = (user: User) => shell.run(async () => {
    if (!await confirm(`Permanently delete ${user.email}? This cannot be undone. Deactivate instead if you only want to block access.`)) return;
    await api(`/api/v1/admin/users/${user.id}`, { method: 'DELETE' });
    await loadUsers();
    shell.notify(`Deleted ${user.email}. Audit events recorded against that address are retained.`);
  });

  const columns: ProColumns<User>[] = [
    { title: 'User', dataIndex: 'displayName' },
    { title: 'Email', key: 'email', render: (_, u) => <Typography.Text code>{u.email}</Typography.Text> },
    { title: 'Role', key: 'role', render: (_, u) => <Tag>{u.admin ? 'Administrator' : 'User'}</Tag> },
    { title: 'Companies', dataIndex: 'companyCount', align: 'right' },
    { title: 'Two-factor', key: 'mfa', render: (_, u) => <Tag>{u.mfaEnabled ? 'On' : 'Off'}</Tag> },
    {
      title: 'Status', key: 'status',
      render: (_, u) => <Tag color={u.active ? 'success' : 'warning'}>{u.active ? 'Active' : 'Deactivated'}</Tag>,
    },
    {
      title: 'Action', key: 'action',
      render: (_, user) => user.email.toLowerCase() === currentEmail.toLowerCase()
        ? <Typography.Text type="secondary">This is you</Typography.Text>
        : <Space wrap>
          {user.active
            ? <Button size="small" icon={<UserDeleteOutlined />} disabled={shell.busy} onClick={() => setActive(user, false)}>Deactivate</Button>
            : <Button size="small" icon={<CheckCircleOutlined />} disabled={shell.busy} onClick={() => setActive(user, true)}>Activate</Button>}
          {user.mfaEnabled && <Button size="small" icon={<KeyOutlined />} disabled={shell.busy} onClick={() => resetMfa(user)}>Reset 2FA</Button>}
          <Button size="small" danger icon={<DeleteOutlined />} disabled={shell.busy} onClick={() => remove(user)}>Delete</Button>
        </Space>,
    },
  ];

  return <>
    <Panel
      title="Add user"
      description="Only administrators can create accounts. Share the first password through a trusted channel; the account has no company access until you add it to a company team."
      aside={<Tag>Admin</Tag>}>
      <ProForm<UserForm>
        form={form}
        layout="inline"
        onFinish={async values => { await createUser(values); }}
        submitter={{
          render: () => <Button type="primary" htmlType="submit" icon={<PlusOutlined />} disabled={shell.busy}>
            {shell.busy ? 'Adding user…' : 'Add user'}
          </Button>,
        }}>
        <ProFormText name="name" label="Display name" fieldProps={{ maxLength: 180 }} rules={[{ required: true }]} />
        <ProFormText name="email" label="Email" fieldProps={{ maxLength: 254, autoComplete: 'off' }}
          rules={[{ required: true }, { type: 'email' }]} />
        <ProFormText.Password name="password" label="Password" fieldProps={{ maxLength: 72, autoComplete: 'new-password' }}
          rules={[{ required: true }, { min: 12 }]} />
      </ProForm>
    </Panel>

    <Panel
      title="Accounts"
      description="Deactivating blocks sign-in but keeps every journal, invoice and approval intact. Deleting is only possible for an account that has never touched the ledger."
      aside={<Tag>{users.length} accounts</Tag>}>
      <ProTable<User> rowKey="id" columns={columns} dataSource={users}
        search={false} options={false} toolBarRender={false} cardProps={false}
        pagination={{ pageSize: 10, hideOnSinglePage: true }}
        locale={{ emptyText: 'No accounts yet.' }} />
    </Panel>
  </>;
}
