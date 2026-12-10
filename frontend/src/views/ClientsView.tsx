import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, App, Button, Checkbox, Form, Input, Select, Space, Tag, Typography } from 'antd';
import { CheckOutlined, PushpinFilled, PushpinOutlined, SearchOutlined } from '@ant-design/icons';
import { ProTable } from '@ant-design/pro-components';
import type { ProColumns } from '@ant-design/pro-components';
import { api, money } from '../api';
import { Panel } from '../ui';
import type { Shell } from '../types';

type CloseStatus = 'CLEAN' | 'ATTENTION' | 'BLOCKED';
type Client = {
  companyId: number; name: string; gstin?: string | null; role: string; pinned: boolean; label?: string | null;
  closeStatus: CloseStatus; closeReasons: string[];
  metrics: {
    draftJournals: number; submittedJournals: number; approvedNotPosted: number; approvableByMe: number;
    unmatchedBankLines: number; overdueOpenPeriods: number; lastPostedJournalDate?: string | null;
    gstr2b?: { returnPeriod: string; openExceptions: number; itcAtRisk: number } | null;
    overdueReceivables: { count: number; amount: number };
  };
};
type Approval = {
  companyId: number; companyName: string; journalId: number; journalDate: string; description: string;
  totalDebit: number; submittedBy?: string | null; ageDays: number; periodOpen: boolean;
};
type BulkResult = { companyId: number; journalId: number; ok: boolean; error?: string | null };

const STATUS_COLOR: Record<CloseStatus, string> = { CLEAN: 'success', ATTENTION: 'warning', BLOCKED: 'error' };
const keyOf = (a: { companyId: number; journalId: number }) => `${a.companyId}:${a.journalId}`;

export default function ClientsView({ shell, onOpenCompany }: { shell: Shell; onOpenCompany: (companyId: number) => void }) {
  const { modal } = App.useApp();
  const confirm = (content: string) => new Promise<boolean>(resolve => {
    modal.confirm({ title: content, onOk: () => resolve(true), onCancel: () => resolve(false) });
  });
  const [clients, setClients] = useState<Client[]>([]);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [approvalTotal, setApprovalTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [failures, setFailures] = useState<BulkResult[]>([]);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (status) params.set('status', status);
    const [c, a] = await Promise.all([
      api<Client[]>(`/api/v1/workspace/clients?${params}`),
      api<{ items: Approval[]; total: number }>('/api/v1/workspace/approvals?limit=200'),
    ]);
    setClients(c); setApprovals(a.items); setApprovalTotal(a.total);
    // Drop selections that are no longer in the queue (approved elsewhere).
    setSelected(prev => new Set([...prev].filter(k => a.items.some(i => keyOf(i) === k))));
  }, [search, status]);

  useEffect(() => { const t = setTimeout(() => { load().catch(e => shell.notify(e instanceof Error ? e.message : 'Could not load clients.')); }, 250); return () => clearTimeout(t); }, [load]); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = useMemo(() => ({
    blocked: clients.filter(c => c.closeStatus === 'BLOCKED').length,
    attention: clients.filter(c => c.closeStatus === 'ATTENTION').length,
  }), [clients]);

  const togglePin = (c: Client) => shell.run(async () => {
    await api(`/api/v1/workspace/clients/${c.companyId}/settings`, { method: 'PUT', body: JSON.stringify({ pinned: !c.pinned, label: c.label ?? '' }) });
    await load();
  });

  const toggle = (a: Approval) => setSelected(prev => { const n = new Set(prev); const k = keyOf(a); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const allSelected = approvals.length > 0 && approvals.every(a => selected.has(keyOf(a)));

  const bulkApprove = () => shell.run(async () => {
    const items = approvals.filter(a => selected.has(keyOf(a))).map(a => ({ companyId: a.companyId, journalId: a.journalId }));
    if (!items.length) throw Error('Select at least one journal to approve.');
    if (!await confirm(`Approve ${items.length} journal${items.length === 1 ? '' : 's'}? Approving does not post them; posting stays a separate step.`)) return;
    const res = await api<{ approved: number; failed: number; results: BulkResult[] }>('/api/v1/workspace/approvals/bulk', { method: 'POST', body: JSON.stringify({ items }) });
    setFailures(res.results.filter(r => !r.ok));
    setSelected(new Set());
    await load();
    shell.notify(`Approved ${res.approved} journal${res.approved === 1 ? '' : 's'}${res.failed ? `; ${res.failed} could not be approved (see below)` : ''}.`);
  });

  const clientColumns: ProColumns<Client>[] = [
    {
      title: 'Client', key: 'client',
      render: (_, c) => <Space direction="vertical" size={0}>
        <span>{c.name}{c.label && <> <Tag>{c.label}</Tag></>}</span>
        <Typography.Text type="secondary" code>{c.gstin || 'No GSTIN'} · {c.role}</Typography.Text>
      </Space>,
    },
    {
      title: 'Status', key: 'status',
      render: (_, c) => <Tag color={STATUS_COLOR[c.closeStatus]}>
        {c.closeStatus === 'ATTENTION' ? 'Attention' : c.closeStatus === 'BLOCKED' ? 'Blocked' : 'Clean'}
      </Tag>,
    },
    {
      title: 'Why', key: 'why',
      render: (_, c) => c.closeReasons.length
        ? <Typography.Text>{c.closeReasons.join(' · ')}</Typography.Text>
        : <Typography.Text type="secondary">Nothing outstanding</Typography.Text>,
    },
    { title: 'Awaiting me', key: 'awaiting', align: 'right', render: (_, c) => c.metrics.approvableByMe },
    { title: 'Submitted', key: 'submitted', align: 'right', render: (_, c) => c.metrics.submittedJournals },
    {
      title: 'GSTR-2B', key: 'gstr2b',
      render: (_, c) => c.metrics.gstr2b
        ? <Typography.Text>{c.metrics.gstr2b.returnPeriod}: {c.metrics.gstr2b.openExceptions} open · {money(c.metrics.gstr2b.itcAtRisk)} at risk</Typography.Text>
        : <Typography.Text type="secondary">Not imported</Typography.Text>,
    },
    {
      title: 'Overdue', key: 'overdue', align: 'right',
      render: (_, c) => c.metrics.overdueReceivables.count ? `${c.metrics.overdueReceivables.count} · ${money(c.metrics.overdueReceivables.amount)}` : '—',
    },
    {
      title: 'Action', key: 'action',
      render: (_, c) => <Space>
        <Button size="small" type="primary" onClick={() => onOpenCompany(c.companyId)}>Open</Button>
        <Button size="small" disabled={shell.busy} aria-label={c.pinned ? 'Unpin client' : 'Pin client'}
          icon={c.pinned ? <PushpinFilled /> : <PushpinOutlined />} onClick={() => togglePin(c)} />
      </Space>,
    },
  ];

  const approvalColumns: ProColumns<Approval>[] = [
    { title: 'Client', dataIndex: 'companyName' },
    { title: 'Date', dataIndex: 'journalDate' },
    {
      title: 'Description', key: 'description',
      render: (_, a) => <>{a.description}{!a.periodOpen && <> <Tag color="warning">Period closed</Tag></>}</>,
    },
    { title: 'Amount', key: 'amount', align: 'right', render: (_, a) => money(a.totalDebit) },
    { title: 'Submitted by', key: 'submittedBy', render: (_, a) => a.submittedBy || '—' },
    { title: 'Age', key: 'age', align: 'right', render: (_, a) => `${a.ageDays}d` },
  ];

  return <>
    <Panel title="Clients" aside={<Tag>{clients.length} clients · {counts.blocked} blocked · {counts.attention} need attention</Tag>}
      description="Every company you are a member of, with what is holding up its close. Open a client to work in it.">
      <Form layout="inline" onFinish={() => undefined} style={{ marginBlockEnd: 16 }}>
        <Form.Item label="Search">
          <Input prefix={<SearchOutlined />} value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Name, GSTIN or label" maxLength={100} />
        </Form.Item>
        <Form.Item label="Status">
          <Select value={status} onChange={setStatus} style={{ minWidth: 160 }} options={[
            { value: '', label: 'All' },
            { value: 'BLOCKED', label: 'Blocked' },
            { value: 'ATTENTION', label: 'Needs attention' },
            { value: 'CLEAN', label: 'Clean' },
          ]} />
        </Form.Item>
      </Form>
      <ProTable<Client> rowKey="companyId" columns={clientColumns} dataSource={clients}
        search={false} options={false} toolBarRender={false} cardProps={false}
        pagination={{ pageSize: 10, hideOnSinglePage: true }}
        locale={{ emptyText: 'No clients match.' }} />
    </Panel>

    <Panel title="Approval queue" aside={<Tag>{approvalTotal} waiting{approvalTotal > approvals.length ? ` · showing ${approvals.length}` : ''}</Tag>}
      description="Submitted journals across your clients that you are allowed to approve. You can never approve your own submission unless that company has enabled it.">
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Button type="primary" icon={<CheckOutlined />} disabled={shell.busy || !selected.size} onClick={bulkApprove}>
          Approve selected ({selected.size})
        </Button>
        <ProTable<Approval> rowKey={keyOf} columns={approvalColumns} dataSource={approvals}
          search={false} options={false} toolBarRender={false} cardProps={false}
          pagination={{ pageSize: 10, hideOnSinglePage: true }}
          locale={{ emptyText: 'Nothing is waiting for your approval.' }}
          rowSelection={{
            selectedRowKeys: [...selected],
            onSelect: a => toggle(a),
            columnTitle: <Checkbox aria-label="Select all" checked={allSelected}
              indeterminate={!allSelected && selected.size > 0}
              onChange={() => setSelected(allSelected ? new Set() : new Set(approvals.map(keyOf)))} />,
          }}
          tableAlertRender={false} />
        {failures.length > 0 && <Alert type="error" showIcon
          message={`${failures.length} journal${failures.length === 1 ? '' : 's'} could not be approved:`}
          description={<ul>{failures.map(f => <li key={keyOf(f)}>Journal {f.journalId} (company {f.companyId}): {f.error}</li>)}</ul>} />}
      </Space>
    </Panel>
  </>;
}
