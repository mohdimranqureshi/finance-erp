import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Pin, Search } from 'lucide-react';
import { api, money } from '../api';
import { Alert, Badge, Button, Checkbox, Code, FormItem, Input, Muted, Panel, Select, Table, useConfirm } from '../components/ui';
import type { Column } from '../components/ui';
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
  const confirm = useConfirm();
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

  const clientColumns: Column<Client>[] = [
    {
      title: 'Client', key: 'client',
      render: (_, c) => <div className="flex flex-col items-start gap-0.5">
        <span>{c.name}{c.label && <> <Badge>{c.label}</Badge></>}</span>
        <Code>{c.gstin || 'No GSTIN'} · {c.role}</Code>
      </div>,
    },
    {
      title: 'Status', key: 'status',
      render: (_, c) => <Badge color={STATUS_COLOR[c.closeStatus]}>
        {c.closeStatus === 'ATTENTION' ? 'Attention' : c.closeStatus === 'BLOCKED' ? 'Blocked' : 'Clean'}
      </Badge>,
    },
    {
      title: 'Why', key: 'why',
      render: (_, c) => c.closeReasons.length
        ? <span>{c.closeReasons.join(' · ')}</span>
        : <Muted>Nothing outstanding</Muted>,
    },
    { title: 'Awaiting me', key: 'awaiting', align: 'right', render: (_, c) => c.metrics.approvableByMe },
    { title: 'Submitted', key: 'submitted', align: 'right', render: (_, c) => c.metrics.submittedJournals },
    {
      title: 'GSTR-2B', key: 'gstr2b',
      render: (_, c) => c.metrics.gstr2b
        ? <span>{c.metrics.gstr2b.returnPeriod}: {c.metrics.gstr2b.openExceptions} open · {money(c.metrics.gstr2b.itcAtRisk)} at risk</span>
        : <Muted>Not imported</Muted>,
    },
    {
      title: 'Overdue', key: 'overdue', align: 'right',
      render: (_, c) => c.metrics.overdueReceivables.count ? `${c.metrics.overdueReceivables.count} · ${money(c.metrics.overdueReceivables.amount)}` : '—',
    },
    {
      title: 'Action', key: 'action',
      render: (_, c) => <div className="flex items-center gap-2">
        <Button size="sm" variant="primary" onClick={() => onOpenCompany(c.companyId)}>Open</Button>
        <Button size="sm" disabled={shell.busy} aria-label={c.pinned ? 'Unpin client' : 'Pin client'}
          icon={c.pinned ? <Pin className="size-4 fill-current" /> : <Pin className="size-4" />} onClick={() => togglePin(c)} />
      </div>,
    },
  ];

  const approvalColumns: Column<Approval>[] = [
    {
      key: 'select',
      title: <Checkbox checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(approvals.map(keyOf)))}>
        <span className="sr-only">Select all</span>
      </Checkbox>,
      render: (_, a) => <Checkbox checked={selected.has(keyOf(a))} onChange={() => toggle(a)}>
        <span className="sr-only">Select journal {a.journalId}</span>
      </Checkbox>,
    },
    { title: 'Client', dataIndex: 'companyName' },
    { title: 'Date', dataIndex: 'journalDate' },
    {
      title: 'Description', key: 'description',
      render: (_, a) => <>{a.description}{!a.periodOpen && <> <Badge color="warning">Period closed</Badge></>}</>,
    },
    { title: 'Amount', key: 'amount', align: 'right', render: (_, a) => money(a.totalDebit) },
    { title: 'Submitted by', key: 'submittedBy', render: (_, a) => a.submittedBy || '—' },
    { title: 'Age', key: 'age', align: 'right', render: (_, a) => `${a.ageDays}d` },
  ];

  return <>
    <Panel title="Clients" aside={<Badge>{clients.length} clients · {counts.blocked} blocked · {counts.attention} need attention</Badge>}
      description="Every company you are a member of, with what is holding up its close. Open a client to work in it.">
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <FormItem label="Search">
          <Input prefix={<Search />} value={search} onChange={setSearch} size="sm"
            placeholder="Name, GSTIN or label" maxLength={100} />
        </FormItem>
        <FormItem label="Status">
          <Select value={status} onChange={v => setStatus(v ?? '')} size="sm" className="min-w-40" placeholder="All" allowClear options={[
            { value: 'BLOCKED', label: 'Blocked' },
            { value: 'ATTENTION', label: 'Needs attention' },
            { value: 'CLEAN', label: 'Clean' },
          ]} />
        </FormItem>
      </div>
      <Table<Client> rowKey="companyId" columns={clientColumns} dataSource={clients}
        pagination={{ pageSize: 10, hideOnSinglePage: true }}
        locale={{ emptyText: 'No clients match.' }} />
    </Panel>

    <Panel title="Approval queue" aside={<Badge>{approvalTotal} waiting{approvalTotal > approvals.length ? ` · showing ${approvals.length}` : ''}</Badge>}
      description="Submitted journals across your clients that you are allowed to approve. You can never approve your own submission unless that company has enabled it.">
      <div className="space-y-4">
        <Button variant="primary" icon={<Check className="size-4" />} disabled={shell.busy || !selected.size} onClick={bulkApprove}>
          Approve selected ({selected.size})
        </Button>
        <Table<Approval> rowKey={keyOf} columns={approvalColumns} dataSource={approvals}
          pagination={{ pageSize: 10, hideOnSinglePage: true }}
          locale={{ emptyText: 'Nothing is waiting for your approval.' }} />
        {failures.length > 0 && <Alert type="error"
          message={`${failures.length} journal${failures.length === 1 ? '' : 's'} could not be approved:`}
          description={<ul>{failures.map(f => <li key={keyOf(f)}>Journal {f.journalId} (company {f.companyId}): {f.error}</li>)}</ul>} />}
      </div>
    </Panel>
  </>;
}
