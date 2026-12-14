import { useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { apiDownload, apiUpload } from '../api';
import { Alert, Badge, Button, DateInput, Empty, Form, FormItem, Muted, Panel, Popconfirm, Select, Stat, Table, FilePicker, useForm } from '../components/ui';
import type { Shell } from '../types';

type LedgerPlan = {
  ledgerName: string; tallyGroup?: string | null; primaryGroup?: string | null; action: string; accountCode?: string | null;
  accountName?: string | null; accountType?: string | null; partyName?: string | null; partyType?: string | null;
  voucherCount: number; reason?: string | null; warnings?: string[];
};
type Problem = { code: string; message: string; ledgerName?: string; voucher?: string };
type Preview = {
  fileName: string;
  summary: { ledgers: number; partiesToCreate: number; vouchers: number; importable: number; alreadyImported: number; skipped: number; failed: number };
  ledgers: LedgerPlan[];
  vouchers: { total: number; from?: string | null; to?: string | null; byType: { voucherType: string; count: number; importable: number; skipped: number; failed: number }[] };
  openingBalances: { note: string; totalDebit: number; totalCredit: number; ledgers: unknown[] };
  problems: Problem[]; problemCount: number; warnings: string[];
};
type Result = { accountsCreated: number; partiesCreated: number; journalsCreated: number; skipped: number; failed: number; note: string; problems: Problem[] };

const ACTION_LABEL: Record<string, string> = {
  MATCHED_ACCOUNT: 'Existing account', NEW_ACCOUNT: 'New account', MATCHED_PARTY: 'Existing party', NEW_PARTY: 'New party', UNMAPPED: 'Needs mapping',
};
const CHOICES = ['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE', 'CUSTOMER', 'VENDOR'];
const today = () => new Date().toISOString().slice(0, 10);
const yearStart = () => `${new Date().getFullYear() - (new Date().getMonth() < 3 ? 1 : 0)}-04-01`;

export default function TallyView({ companyId, shell }: { companyId: number | ''; shell: Shell }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const exportForm = useForm<{ from: string; to: string }>({ from: yearStart(), to: today() });
  const from = exportForm.values.from ?? '';
  const to = exportForm.values.to ?? '';
  const base = `/api/v1/companies/${companyId}/tally`;

  const form = (f: File) => {
    const data = new FormData();
    data.append('file', f);
    const chosen = Object.fromEntries(Object.entries(overrides).filter(([, v]) => v));
    if (Object.keys(chosen).length) data.append('mapping', JSON.stringify(chosen));
    return data;
  };

  const runPreview = (f: File | null = file) => f && shell.run(async () => {
    setResult(null);
    setPreview(await apiUpload<Preview>(`${base}/import/preview`, form(f)));
  });

  const pick = (f: File | undefined) => {
    if (!f) return;
    setFile(f); setPreview(null); setResult(null); setOverrides({});
    runPreview(f);
  };

  const runImport = () => file && shell.run(async () => {
    const res = await apiUpload<Result>(`${base}/import`, form(file));
    setResult(res);
    shell.notify(`Imported ${res.journalsCreated} draft journals, ${res.accountsCreated} accounts and ${res.partiesCreated} parties.`);
    setPreview(await apiUpload<Preview>(`${base}/import/preview`, form(file)));
  });

  const exportXml = () => shell.run(async () => {
    if (from > to) throw Error('The start date must be on or before the end date.');
    await apiDownload(`${base}/export?from=${from}&to=${to}`, `finora-vouchers-${from}-to-${to}.xml`);
  });

  if (companyId === '') return <Empty description="Select or create a company first." />;
  const unmapped = preview?.ledgers.filter(l => l.action === 'UNMAPPED') ?? [];

  return <>
    <Panel title="Import from Tally" description="Upload a TallyPrime Day Book or vouchers export (XML). You can review exactly what will be created before anything is written. Imported vouchers become draft journals that need normal approval; opening balances are reported but never posted."
      aside={<Badge>XML · up to 10 MB</Badge>}>
      <FilePicker accept=".xml,text/xml,application/xml" disabled={shell.busy} onSelect={pick} file={file}
        icon={<Upload className="size-4" />}>Choose Tally XML file</FilePicker>
    </Panel>

    {preview && <>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Vouchers" value={preview.summary.vouchers} note={`${preview.vouchers.from ?? '—'} to ${preview.vouchers.to ?? '—'}`} />
        <Stat label="Will import" value={preview.summary.importable} note={`${preview.summary.alreadyImported} already imported`} />
        <Stat label="Skipped / failed" value={`${preview.summary.skipped} / ${preview.summary.failed}`} note="See problems below" />
        <Stat label="New parties" value={preview.summary.partiesToCreate} note={`${preview.summary.ledgers} ledgers in file`} />
      </div>

      {preview.problemCount > 0 && <Alert type="error" className="mt-4"
        message={<strong>{preview.problemCount} problem{preview.problemCount === 1 ? '' : 's'} found</strong>}
        description={<>
          <ul className="list-disc pl-5">{preview.problems.slice(0, 15).map((p, i) => <li key={i}>{p.message}</li>)}</ul>
          {preview.problemCount > 15 && <Muted>Showing the first 15.</Muted>}
        </>} />}

      {unmapped.length > 0 && <Panel title="Ledgers that need a decision" description="Tally groups such as Suspense or custom top-level groups cannot be mapped automatically. Choose what each should become, then preview again.">
        <Table<LedgerPlan> size="small" rowKey="ledgerName" dataSource={unmapped} pagination={{ pageSize: 10, hideOnSinglePage: true }}
          columns={[
            { title: 'Ledger', dataIndex: 'ledgerName' },
            { title: 'Tally group', dataIndex: 'tallyGroup', render: (v?: string | null) => v || '—' },
            { title: 'Treat as', render: (_: unknown, l: LedgerPlan) => <label className="block w-40">
              <span className="sr-only">{`Treat ${l.ledgerName} as`}</span>
              <Select value={overrides[l.ledgerName] || undefined} placeholder="Not mapped" size="sm"
                onChange={v => setOverrides({ ...overrides, [l.ledgerName]: v ?? '' })}
                options={CHOICES.map(c => ({ value: c, label: c }))} allowClear />
            </label> },
          ]} />
        <Button variant="primary" size="sm" className="mt-3" disabled={shell.busy} onClick={() => runPreview()}>Preview again</Button>
      </Panel>}

      <Panel title="How ledgers will be mapped" aside={<Badge>{preview.ledgers.length} ledgers</Badge>}>
        <Table<LedgerPlan> size="small" rowKey="ledgerName" dataSource={preview.ledgers} pagination={{ pageSize: 10, hideOnSinglePage: true }}
          locale={{ emptyText: 'No ledgers in this file.' }}
          columns={[
            { title: 'Tally ledger', dataIndex: 'ledgerName' },
            { title: 'Tally group', render: (_: unknown, l: LedgerPlan) => l.primaryGroup || l.tallyGroup || '—' },
            { title: 'Becomes', render: (_: unknown, l: LedgerPlan) => <span className="flex flex-wrap items-center gap-1">
              <Badge color={l.action === 'UNMAPPED' ? 'red' : undefined}>{ACTION_LABEL[l.action] ?? l.action}</Badge>
              <span>{l.accountCode ? `${l.accountCode} ${l.accountName ?? ''}` : l.partyName ?? ''}</span>
            </span> },
            { title: 'Vouchers', dataIndex: 'voucherCount', align: 'right' },
            { title: 'Notes', render: (_: unknown, l: LedgerPlan) => [l.reason, ...(l.warnings ?? [])].filter(Boolean).join(' · ') || '—' },
          ]} />
      </Panel>

      <Panel title="Vouchers by type">
        <Table<Preview['vouchers']['byType'][number]> size="small" rowKey="voucherType" dataSource={preview.vouchers.byType}
          pagination={{ pageSize: 10, hideOnSinglePage: true }} locale={{ emptyText: 'No vouchers.' }}
          columns={[
            { title: 'Type', dataIndex: 'voucherType' },
            { title: 'Total', dataIndex: 'count', align: 'right' },
            { title: 'Will import', dataIndex: 'importable', align: 'right' },
            { title: 'Skipped', dataIndex: 'skipped', align: 'right' },
            { title: 'Failed', dataIndex: 'failed', align: 'right' },
          ]} />
        <p className="my-3 text-sm text-gray-500 dark:text-gray-400">{preview.openingBalances.note}</p>
        <Popconfirm title="Create the accounts and parties listed and one draft journal per voucher? Journals still need approval before they reach the ledger."
          onConfirm={runImport} disabled={shell.busy || preview.summary.importable === 0}>
          <Button variant="primary" disabled={shell.busy || preview.summary.importable === 0}>
            Import {preview.summary.importable} vouchers as drafts</Button>
        </Popconfirm>
      </Panel>
    </>}

    {result && <Alert type="success" className="mt-4"
      message={<><strong>Import finished.</strong> {result.journalsCreated} draft journals, {result.accountsCreated} accounts and {result.partiesCreated} parties created; {result.skipped} skipped, {result.failed} failed. {result.note}</>} />}

    <Panel title="Export to Tally" description="Posted journals for a period as a Tally Import Data XML (ledger masters plus Journal vouchers). In Tally, use Import Data and choose Vouchers.">
      <Form form={exportForm} layout="inline" onFinish={() => { exportXml(); }}>
        <FormItem label="From" name="from" rules={[{ required: true }]}><DateInput /></FormItem>
        <FormItem label="To" name="to" rules={[{ required: true }]}><DateInput /></FormItem>
        <Button variant="primary" type="submit" icon={<Download className="size-4" />} disabled={shell.busy}>Download XML</Button>
      </Form>
    </Panel>
  </>;
}
