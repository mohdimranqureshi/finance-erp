import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Plus, Trash2, UserX } from 'lucide-react';
import { api } from '../api';
import { Badge, Button, Code, Form, FormItem, Input, Muted, Panel, PasswordInput, Table, useConfirm, useForm } from '../components/ui';
import type { Column } from '../components/ui';
import type { Shell } from '../types';

type User = {
  id: number; email: string; displayName: string;
  active: boolean; admin: boolean; mfaEnabled: boolean; createdAt: string; companyCount: number;
};
type UserForm = { name?: string; email?: string; password?: string };

export default function UsersView({ shell, currentEmail }: { shell: Shell; currentEmail: string }) {
  const confirm = useConfirm();
  const form = useForm<UserForm>();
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

  const columns: Column<User>[] = [
    { title: 'User', dataIndex: 'displayName' },
    { title: 'Email', key: 'email', render: (_, u) => <Code>{u.email}</Code> },
    { title: 'Role', key: 'role', render: (_, u) => <Badge>{u.admin ? 'Administrator' : 'User'}</Badge> },
    { title: 'Companies', dataIndex: 'companyCount', align: 'right' },
    { title: 'Two-factor', key: 'mfa', render: (_, u) => <Badge>{u.mfaEnabled ? 'On' : 'Off'}</Badge> },
    {
      title: 'Status', key: 'status',
      render: (_, u) => <Badge color={u.active ? 'success' : 'warning'}>{u.active ? 'Active' : 'Deactivated'}</Badge>,
    },
    {
      title: 'Action', key: 'action',
      render: (_, user) => user.email.toLowerCase() === currentEmail.toLowerCase()
        ? <Muted>This is you</Muted>
        : <div className="flex flex-wrap items-center gap-2">
          {user.active
            ? <Button size="sm" icon={<UserX className="size-4" />} disabled={shell.busy} onClick={() => setActive(user, false)}>Deactivate</Button>
            : <Button size="sm" icon={<CheckCircle2 className="size-4" />} disabled={shell.busy} onClick={() => setActive(user, true)}>Activate</Button>}
          {user.mfaEnabled && <Button size="sm" icon={<KeyRound className="size-4" />} disabled={shell.busy} onClick={() => resetMfa(user)}>Reset 2FA</Button>}
          <Button size="sm" variant="danger" icon={<Trash2 className="size-4" />} disabled={shell.busy} onClick={() => remove(user)}>Delete</Button>
        </div>,
    },
  ];

  return <>
    <Panel
      title="Add user"
      description="Only administrators can create accounts. Share the first password through a trusted channel; the account has no company access until you add it to a company team."
      aside={<Badge>Admin</Badge>}>
      <Form form={form} layout="inline" onFinish={values => createUser(values)}>
        <FormItem name="name" label="Display name" className="w-full sm:w-64" rules={[{ required: true }]}>
          <Input maxLength={180} />
        </FormItem>
        <FormItem name="email" label="Email" className="w-full sm:w-72" rules={[{ required: true }, { type: 'email' }]}>
          <Input maxLength={254} autoComplete="off" />
        </FormItem>
        <FormItem name="password" label="Password" className="w-full sm:w-64" rules={[{ required: true }, { min: 12 }]}>
          <PasswordInput maxLength={72} autoComplete="new-password" />
        </FormItem>
        <Button variant="primary" type="submit" icon={<Plus className="size-4" />} disabled={shell.busy}>
          {shell.busy ? 'Adding user…' : 'Add user'}
        </Button>
      </Form>
    </Panel>

    <Panel
      title="Accounts"
      description="Deactivating blocks sign-in but keeps every journal, invoice and approval intact. Deleting is only possible for an account that has never touched the ledger."
      aside={<Badge>{users.length} accounts</Badge>}>
      <Table<User> rowKey="id" columns={columns} dataSource={users}
        pagination={{ pageSize: 10, hideOnSinglePage: true }}
        locale={{ emptyText: 'No accounts yet.' }} />
    </Panel>
  </>;
}
