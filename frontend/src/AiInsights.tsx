import { useEffect, useState } from 'react';
import { Banknote, CheckSquare, LineChart, Search, Upload } from 'lucide-react';
import { api, apiUpload, money } from './api';
import { useToastFeed } from './toast';
import { Badge, Button, Code, DateInput, Empty, FilePicker, Form, FormItem, Muted, Panel, Select, Stat, Table, useForm } from './components/ui';
import type { Column } from './components/ui';

const post = <T,>(url: string, body?: unknown) => api<T>(url, { method: 'POST', body: JSON.stringify(body ?? {}) });
const today = () => new Date().toISOString().slice(0, 10);
const monthStart = () => today().slice(0, 8) + '01';

export type Figure = { label: string; value: string; source: { kind: 'ACCOUNT' | 'SALES_INVOICE' | 'PURCHASE_BILL'; ref: string; label: string; id: number } | null };
type LedgerLine = { journalId: number; date: string; description: string; lineDescription?: string | null; debit: number; credit: number };
type Ledger = { lines: LedgerLine[]; openingBalance: number; closingBalance: number; totalDebits: number; totalCredits: number };
type Doc = Record<string, unknown>;

const je = (id: number | string) => `JE-${String(id).padStart(5, '0')}`;
const label = (k: string) => k.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());
const cell = (k: string, v: unknown) => {
  if (v == null || v === '') return '—';
  if (k === 'journalId' || k === 'otherJournalId') return je(String(v));
  if (/percent/i.test(k)) return `${v}%`;
  if (/amount|total|average|typical|thisMonth|monthly|outstanding|difference/i.test(k) && !/Id$/.test(k) && !isNaN(Number(v))) return money(Number(v));
  return String(v);
};

function Rows({ rows }: { rows: Record<string, unknown>[] }) {
  if (!rows.length) return null;
  const keys = Object.keys(rows[0]);
  return <Table size="small" pagination={false} rowKey={(_, i) => String(i)} dataSource={rows}
    columns={keys.map(k => ({ title: label(k), dataIndex: k, key: k, align: typeof rows[0][k] === 'number' ? 'right' as const : undefined, render: (v: unknown) => cell(k, v) }))} />;
}

const ledgerColumns: Column<LedgerLine>[] = [
  { title: 'Date', dataIndex: 'date', key: 'date' },
  { title: 'Journal', key: 'journal', render: (_, l) => <Code>{je(l.journalId)}</Code> },
  { title: 'Narration', key: 'narration', render: (_, l) => l.lineDescription || l.description },
  { title: 'Debit', key: 'debit', align: 'right', render: (_, l) => Number(l.debit) ? money(l.debit) : '' },
  { title: 'Credit', key: 'credit', align: 'right', render: (_, l) => Number(l.credit) ? money(l.credit) : '' },
];

/** Cited figures from an /ask answer; clicking one shows the ledger lines or document behind it. */
export function FigureList({ figures, basis, base }: { figures: Figure[]; basis?: { from: string; to: string }; base: string }) {
  const [open, setOpen] = useState<string | null>(null), [ledger, setLedger] = useState<Ledger | null>(null), [doc, setDoc] = useState<Doc | null>(null), [err, setErr] = useState('');
  async function toggle(f: Figure) {
    const s = f.source;
    if (!s) return;
    if (open === s.ref) { setOpen(null); return; }
    setOpen(s.ref); setLedger(null); setDoc(null); setErr('');
    try {
      if (s.kind === 'ACCOUNT') setLedger(await api<Ledger>(`${base}/reports/ledger?accountId=${s.id}&from=${basis?.from ?? '1900-01-01'}&to=${basis?.to ?? today()}`));
      else setDoc(await api<Doc>(`${base}/${s.kind === 'SALES_INVOICE' ? 'sales-invoices' : 'purchase-bills'}/${s.id}`));
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not load the source.'); }
  }
  const shown = figures.filter(f => f.label || f.value);
  if (!shown.length) return null;
  const docKeys = ['invoiceNumber', 'vendorInvoiceNumber', 'invoiceDate', 'billDate', 'totalAmount', 'status', 'journalEntryId'];
  return <div className="mt-2 space-y-2">
    <Muted className="block">Figures used{shown.some(f => f.source) ? ' (select one to see where it comes from)' : ''}:</Muted>
    <div className="flex flex-wrap gap-1.5">
      {shown.map((f, i) => f.source
        ? <Button size="sm" key={i} variant={open === f.source.ref ? 'primary' : 'outline'} onClick={() => toggle(f)}>{f.label}{f.value ? `: ${f.value}` : ''}</Button>
        : <Badge key={i}>{f.label}{f.value ? `: ${f.value}` : ''}</Badge>)}
    </div>
    {err && <p className="text-error-500">{err}</p>}
    {ledger && <>
      <Table size="small" pagination={false} rowKey={(_, i) => String(i)} dataSource={ledger.lines.slice(-10)} columns={ledgerColumns}
        locale={{ emptyText: 'No posted entries in this period.' }} />
      <Muted className="block">Latest {Math.min(10, ledger.lines.length)} of {ledger.lines.length} posted lines. Period totals: Dr {money(ledger.totalDebits)} / Cr {money(ledger.totalCredits)}.</Muted>
    </>}
    {doc && <Muted className="block">{docKeys.filter(k => doc[k] != null).map(k => `${label(k)}: ${k === 'totalAmount' ? money(Number(doc[k])) : String(doc[k])}`).join(' · ')}</Muted>}
  </div>;
}

type Metrics = {
  series: { month: string; revenue: number; expenses: number; netProfit: number }[]; cashBalance: number; cashBasis: string; monthlyBurn: number; runwayMonths: number | null;
  totalReceivable: number; totalPayable: number; daysSalesOutstanding: number | null;
  receivableAgeing: { bucket: string; amount: number }[]; payableAgeing: { bucket: string; amount: number }[];
  topCustomersByOutstanding: { name: string; outstanding: number }[]; topVendorsLast90Days: { name: string; amount: number }[];
};
type Checklist = { period: { id: number; name: string; status: string; start: string; end: string }; items: { key: string; title: string; status: 'DONE' | 'TODO' | 'INFO'; detail: string }[]; done: number; total: number; readyToClose: boolean; narrative?: string };
type Anomaly = { severity: string; code: string; title: string; detail: string; count: number; items: Record<string, unknown>[] };
type FluxRow = { accountId: number; code: string; name: string; type: string; current: number; previous: number; change: number; changePercent: number | null; favourable: boolean; commentary?: string | null; drivers: { journalId: number; description: string; amount: number }[] };
type Flux = { period: { from: string; to: string }; comparePeriod: { from: string; to: string }; totals: Record<'income' | 'expenses' | 'netProfit', { current: number; previous: number; change: number }>; rows: FluxRow[]; summary?: string };
type Suggestion = { lineId: number; txnDate: string; description: string; amount: number; recommendedPaymentId?: number; confidence: string; reason: string; candidates: { paymentId: number; paymentDate: string; reference?: string | null; dayDiff: number }[]; nearMisses: { paymentId: number; paymentDate: string; reference?: string | null; amount: number; difference: number }[] };
type Reconcile = { suggestions: Suggestion[]; unmatchedWithoutCandidate: number; note?: string | null };
type Period = { id: number; name: string; status: string };
type Account = { id: number; code: string; name: string; accountType: string };

function Bars({ series }: { series: Metrics['series'] }) {
  const max = Math.max(1, ...series.flatMap(s => [Number(s.revenue), Number(s.expenses)]));
  const w = 600, h = 150, bw = w / Math.max(1, series.length);
  return <svg viewBox={`0 0 ${w} ${h + 20}`} className="max-h-56 w-full" role="img" aria-label="Revenue and expenses by month">
    {series.map((s, i) => {
      const rh = (Number(s.revenue) / max) * h, eh = (Number(s.expenses) / max) * h;
      return <g key={s.month}>
        <rect x={i * bw + 4} y={h - rh} width={bw / 2 - 5} height={rh} className="fill-brand-500"><title>{`${s.month} revenue ${money(s.revenue)}`}</title></rect>
        <rect x={i * bw + bw / 2} y={h - eh} width={bw / 2 - 5} height={eh} className="fill-gray-400" opacity=".55"><title>{`${s.month} expenses ${money(s.expenses)}`}</title></rect>
        <text x={i * bw + bw / 2} y={h + 14} fontSize="9" textAnchor="middle" className="fill-gray-400">{s.month.slice(5)}</text>
      </g>;
    })}
  </svg>;
}

export default function AiInsights({ companyId, enabled, onProposals }: { companyId: number; enabled: boolean; onProposals: () => Promise<void> }) {
  const base = `/api/v1/companies/${companyId}`;
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [metrics, setMetrics] = useState<Metrics | null>(null), [periods, setPeriods] = useState<Period[]>([]), [accounts, setAccounts] = useState<Account[]>([]);
  const [periodId, setPeriodId] = useState(''), [checklist, setChecklist] = useState<Checklist | null>(null);
  const [anomalies, setAnomalies] = useState<{ anomalies: Anomaly[]; narrative?: string } | null>(null);
  const [flux, setFlux] = useState<Flux | null>(null), fluxForm = useForm<{ from: string; to: string }>({ from: monthStart(), to: today() }), plain = useForm();
  const [bankId, setBankId] = useState(''), [recon, setRecon] = useState<Reconcile | null>(null);
  const [file, setFile] = useState<File | null>(null);

  useEffect(() => {
    setMetrics(null); setChecklist(null); setAnomalies(null); setFlux(null); setRecon(null);
    Promise.all([api<Metrics>(`${base}/ai/metrics`), api<Period[]>(`${base}/periods`), api<Account[]>(`${base}/accounts`)])
      .then(([m, p, a]) => { setMetrics(m); setPeriods(p); setAccounts(a); })
      .catch(e => setError(e instanceof Error ? e.message : 'Could not load AI insights.'));
  }, [companyId]);
  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(''); setMessage('');
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : 'Unexpected error'); } finally { setBusy(false); }
  }

  const refreshMetrics = () => run(async () => setMetrics(await api<Metrics>(`${base}/ai/metrics`)));
  const runChecklist = () => run(async () => setChecklist(await api<Checklist>(`${base}/ai/close-checklist?narrative=${enabled}${periodId ? `&periodId=${periodId}` : ''}`)));
  const scan = () => run(async () => setAnomalies(await api<{ anomalies: Anomaly[]; narrative?: string }>(`${base}/ai/anomalies?narrative=${enabled}`)));
  const explain = (v: { from?: string; to?: string }) => run(async () => {
    const from = v.from ?? '', to = v.to ?? '';
    if (from > to) throw new Error("'From' must be on or before 'To'.");
    setFlux(await api<Flux>(`${base}/ai/flux?from=${from}&to=${to}&narrative=${enabled}`));
  });
  const suggest = () => run(async () => { if (!bankId) throw new Error('Select a bank account first.'); setRecon(await post<Reconcile>(`${base}/ai/reconcile-suggest`, { bankAccountId: Number(bankId) })); });
  const match = (lineId: number, paymentId: number) => run(async () => {
    await post(`${base}/bank/statement-lines/${lineId}/match`, { paymentId });
    setRecon(r => r && { ...r, suggestions: r.suggestions.filter(s => s.lineId !== lineId) });
    setMessage('Matched.');
  });
  const categorise = () => run(async () => {
    if (!bankId) throw new Error('Select a bank account first.');
    const r = await post<{ proposed: number; skipped: number; message?: string }>(`${base}/ai/categorise-bank-lines`, { bankAccountId: Number(bankId) });
    await onProposals();
    setMessage(r.proposed ? `${r.proposed} journal proposal(s) added to "Awaiting your review" below${r.skipped ? `; ${r.skipped} line(s) skipped as unclear` : ''}.` : r.message || 'No lines could be categorised confidently.');
  });
  const upload = () => run(async () => {
    if (!file) throw new Error('Choose a PDF, TXT or CSV file first.');
    const form = new FormData();
    form.append('file', file);
    await apiUpload(`${base}/ai/extract-bill-file`, form);
    setFile(null); await onProposals();
    setMessage('Bill extracted and added to "Awaiting your review" below. Nothing is posted until you accept it and a different person approves it.');
  });

  useToastFeed(error, message);
  const bankAccounts = accounts.filter(a => a.accountType === 'ASSET');
  const aiOnly = !enabled ? ' (AI provider not configured)' : '';
  const status = (s: string) => s === 'DONE' ? 'green' : s === 'TODO' ? 'orange' : 'default';
  const h5 = 'mb-2 text-base font-medium text-gray-800 dark:text-white/90';

  return <>
    <Panel title={<><LineChart className="size-5" />Business metrics</>} description="Computed from posted journals and open invoices; no AI estimates"
      aside={<Button disabled={busy} onClick={refreshMetrics}>Refresh</Button>}>
      {metrics ? <div className="space-y-4">
        <Bars series={metrics.series} />
        <Muted className="block">Last 12 months: <span className="text-brand-500">■</span> revenue <span className="text-gray-400">■</span> expenses</Muted>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Stat label="Cash balance" value={money(metrics.cashBalance)} note={metrics.cashBasis} />
          <Stat label="Monthly net burn (3 mo)" value={Number(metrics.monthlyBurn) > 0 ? money(metrics.monthlyBurn) : 'Not burning cash'} />
          <Stat label="Runway" value={metrics.runwayMonths != null ? `${metrics.runwayMonths} months` : '—'} />
          <Stat label="Receivable" value={money(metrics.totalReceivable)} note={metrics.daysSalesOutstanding != null ? `~${metrics.daysSalesOutstanding} days sales outstanding` : undefined} />
          <Stat label="Payable" value={money(metrics.totalPayable)} />
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div><h5 className={h5}>Receivables ageing</h5><Rows rows={metrics.receivableAgeing} /></div>
          <div><h5 className={h5}>Payables ageing</h5><Rows rows={metrics.payableAgeing} /></div>
        </div>
        {metrics.topCustomersByOutstanding.length > 0 && <div><h5 className={h5}>Top customers by outstanding</h5><Rows rows={metrics.topCustomersByOutstanding} /></div>}
        {metrics.topVendorsLast90Days.length > 0 && <div><h5 className={h5}>Top vendors, last 90 days</h5><Rows rows={metrics.topVendorsLast90Days} /></div>}
      </div> : <Empty description="Loading metrics…" />}
    </Panel>

    <Panel title={<><CheckSquare className="size-5" />Close checklist</>} description="Live month-end checks; the AI only orders what is still open">
      <Form form={plain} layout="inline" onFinish={() => runChecklist()} className="mb-3">
        <FormItem label="Period">
          <Select value={periodId} onChange={v => setPeriodId(v ?? '')} placeholder="Earliest open period" className="min-w-56"
            options={periods.map(p => ({ value: String(p.id), label: `${p.name} (${p.status})` }))} />
        </FormItem>
        <Button variant="primary" type="submit" disabled={busy}>Check readiness</Button>
      </Form>
      {checklist && <div className="space-y-2">
        <p className="text-gray-700 dark:text-gray-400"><strong>{checklist.period.name}</strong> · {checklist.done} of {checklist.total} done {checklist.readyToClose && <Badge color="green">Ready to close</Badge>}</p>
        {checklist.narrative && <Muted className="block">{checklist.narrative}</Muted>}
        <Table size="small" pagination={false} rowKey="key" dataSource={checklist.items} columns={[
          { title: 'Status', dataIndex: 'status', render: (s: string) => <Badge color={status(s)}>{s}</Badge> },
          { title: 'Step', dataIndex: 'title' },
          { title: 'Detail', dataIndex: 'detail' },
        ]} />
      </div>}
    </Panel>

    <Panel title={<><Search className="size-5" />Anomaly detection</>} description={`Statistical and rule checks on posted data${aiOnly}`}
      aside={<Button variant="primary" disabled={busy} onClick={scan}>Scan now</Button>}>
      {anomalies && <div className="space-y-4">
        {anomalies.narrative && <Muted className="block">{anomalies.narrative}</Muted>}
        {!anomalies.anomalies.length && <Empty description="No anomalies found." />}
        {anomalies.anomalies.map(a => <div key={a.code} className="space-y-1">
          <div className="flex flex-wrap items-center gap-2"><strong className="text-gray-800 dark:text-white/90">{a.title}</strong><Badge>{a.severity}</Badge><Badge color="blue">{a.count}</Badge></div>
          <Muted className="block">{a.detail}</Muted><Rows rows={a.items} />
        </div>)}
      </div>}
    </Panel>

    <Panel title="Variance (flux) commentary" description={`Compares with the previous period of equal length; drivers are the largest posted lines${aiOnly}`}>
      <Form form={fluxForm} layout="inline" onFinish={explain} className="mb-3">
        <FormItem label="From" name="from" rules={[{ required: true }]}><DateInput /></FormItem>
        <FormItem label="To" name="to" rules={[{ required: true }]}><DateInput /></FormItem>
        <Button variant="primary" type="submit" disabled={busy}>Explain variances</Button>
      </Form>
      {flux && <div className="space-y-3">
        <Muted className="block">{flux.period.from} to {flux.period.to} vs {flux.comparePeriod.from} to {flux.comparePeriod.to}</Muted>
        {flux.summary && <p className="text-gray-700 dark:text-gray-400">{flux.summary}</p>}
        <Table size="small" pagination={false} rowKey="k"
          dataSource={(['income', 'expenses', 'netProfit'] as const).map(k => ({ k, ...flux.totals[k] }))}
          columns={[
            { title: '', dataIndex: 'k', render: (k: string) => label(k) },
            { title: 'Current', dataIndex: 'current', align: 'right', render: (v: number) => money(v) },
            { title: 'Previous', dataIndex: 'previous', align: 'right', render: (v: number) => money(v) },
            { title: 'Change', dataIndex: 'change', align: 'right', render: (v: number) => money(v) },
          ]} />
        {!flux.rows.length && <Empty description="No account moved by 10% and ₹5,000 or more." />}
        {flux.rows.length > 0 && <Table size="small" pagination={false} rowKey="accountId" dataSource={flux.rows} columns={[
          { title: 'Account', key: 'account', render: (_: unknown, r: FluxRow) => `${r.code} — ${r.name}` },
          { title: 'Current', dataIndex: 'current', align: 'right', render: (v: number) => money(v) },
          { title: 'Previous', dataIndex: 'previous', align: 'right', render: (v: number) => money(v) },
          { title: 'Change', key: 'change', align: 'right', render: (_: unknown, r: FluxRow) => <Badge color={r.favourable ? 'green' : 'orange'}>{money(r.change)}{r.changePercent != null ? ` (${r.changePercent}%)` : ''}</Badge> },
          { title: 'Commentary and drivers', key: 'drivers', render: (_: unknown, r: FluxRow) => <div className="space-y-0.5">
            {r.commentary && <div className="text-gray-700 dark:text-gray-300">{r.commentary}</div>}
            <Muted className="block">{r.drivers.map(d => `${je(d.journalId)} ${money(d.amount)}`).join(' · ') || 'No posted lines in the period'}</Muted>
          </div> },
        ]} />}
      </div>}
    </Panel>

    <Panel title={<><Banknote className="size-5" />Bank AI</>} description={`Match suggestions use exact amounts you can verify; categorisation creates draft journals for review${aiOnly}`}>
      <div className="mb-3 flex flex-wrap items-end gap-x-4 gap-y-4">
        <FormItem label="Bank account">
          <Select value={bankId || undefined} placeholder="Select" onChange={v => { setBankId(v ?? ''); setRecon(null); }} className="min-w-60"
            options={bankAccounts.map(a => ({ value: String(a.id), label: `${a.code} — ${a.name}` }))} />
        </FormItem>
        <Button variant="primary" disabled={busy || !bankId} onClick={suggest}>Suggest matches</Button>
        <Button disabled={busy || !bankId || !enabled} onClick={categorise}>Categorise unexplained lines</Button>
      </div>
      {recon && <div className="space-y-3">
        {recon.note && <Muted className="block">{recon.note}</Muted>}
        {!recon.suggestions.length && <Empty description={`No match suggestions. ${recon.unmatchedWithoutCandidate} line(s) have no candidate payment.`} />}
        {recon.suggestions.length > 0 && <Table size="small" pagination={false} rowKey="lineId" dataSource={recon.suggestions} columns={[
          { title: 'Statement line', key: 'line', render: (_: unknown, s: Suggestion) => <>{s.txnDate}<br />{s.description}</> },
          { title: 'Amount', dataIndex: 'amount', align: 'right', render: (v: number) => money(v) },
          { title: 'Suggestion', key: 'suggestion', render: (_: unknown, s: Suggestion) => <div className="space-y-0.5">
            <span><Badge>{s.confidence}</Badge> {s.reason}</span>
            {s.nearMisses.length > 0 && <Muted className="block">Near amounts: {s.nearMisses.map(n => `#${n.paymentId} ${money(n.amount)} (off by ${money(n.difference)})`).join('; ')}</Muted>}
          </div> },
          { title: '', key: 'match', render: (_: unknown, s: Suggestion) => s.recommendedPaymentId != null && <Button size="sm" variant="primary" disabled={busy} onClick={() => match(s.lineId, s.recommendedPaymentId!)}>Match #{s.recommendedPaymentId}</Button> },
        ]} />}
      </div>}
    </Panel>

    <Panel title={<><Upload className="size-5" />Capture a bill from a file</>} description="PDF with selectable text, TXT or CSV, up to 1 MB. Scanned images are not supported.">
      <Form form={plain} layout="inline" onFinish={() => upload()}>
        <FormItem label="File">
          <FilePicker accept=".pdf,.txt,.csv" file={file} onSelect={setFile} onClear={() => setFile(null)} icon={<Upload className="size-4" />}>Choose file</FilePicker>
        </FormItem>
        <Button variant="primary" type="submit" disabled={busy || !file || !enabled}>Extract bill</Button>
      </Form>
    </Panel>
  </>;
}
