import { useEffect, useState } from 'react';
import { Button, Card, Col, Empty, Flex, Form, Input, Row, Select, Space, Statistic, Table, Tag, Typography, Upload, theme } from 'antd';
import { BankOutlined, CheckSquareOutlined, LineChartOutlined, SearchOutlined, UploadOutlined } from '@ant-design/icons';
import { api, apiUpload, money } from './api';
import { useToastFeed } from './toast';
import { Panel } from './ui';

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
  return <Table size="small" pagination={false} rowKey={(_, i) => String(i)} dataSource={rows} scroll={{ x: 'max-content' }}
    columns={keys.map(k => ({ title: label(k), dataIndex: k, key: k, align: typeof rows[0][k] === 'number' ? 'right' as const : undefined, render: (v: unknown) => cell(k, v) }))} />;
}

const ledgerColumns = [
  { title: 'Date', dataIndex: 'date', key: 'date' },
  { title: 'Journal', key: 'journal', render: (_: unknown, l: LedgerLine) => <Typography.Text code>{je(l.journalId)}</Typography.Text> },
  { title: 'Narration', key: 'narration', render: (_: unknown, l: LedgerLine) => l.lineDescription || l.description },
  { title: 'Debit', key: 'debit', align: 'right' as const, render: (_: unknown, l: LedgerLine) => Number(l.debit) ? money(l.debit) : '' },
  { title: 'Credit', key: 'credit', align: 'right' as const, render: (_: unknown, l: LedgerLine) => Number(l.credit) ? money(l.credit) : '' },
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
  return <Space direction="vertical" size={8} style={{ width: '100%', marginBlockStart: 8 }}>
    <Typography.Text type="secondary">Figures used{shown.some(f => f.source) ? ' (select one to see where it comes from)' : ''}:</Typography.Text>
    <Flex wrap="wrap" gap={6}>
      {shown.map((f, i) => f.source
        ? <Button size="small" key={i} type={open === f.source.ref ? 'primary' : 'default'} onClick={() => toggle(f)}>{f.label}{f.value ? `: ${f.value}` : ''}</Button>
        : <Tag key={i}>{f.label}{f.value ? `: ${f.value}` : ''}</Tag>)}
    </Flex>
    {err && <Typography.Text type="danger">{err}</Typography.Text>}
    {ledger && <>
      <Table size="small" pagination={false} rowKey={(_, i) => String(i)} dataSource={ledger.lines.slice(-10)} columns={ledgerColumns} scroll={{ x: 'max-content' }}
        locale={{ emptyText: 'No posted entries in this period.' }} />
      <Typography.Text type="secondary">Latest {Math.min(10, ledger.lines.length)} of {ledger.lines.length} posted lines. Period totals: Dr {money(ledger.totalDebits)} / Cr {money(ledger.totalCredits)}.</Typography.Text>
    </>}
    {doc && <Typography.Text type="secondary">{docKeys.filter(k => doc[k] != null).map(k => `${label(k)}: ${k === 'totalAmount' ? money(Number(doc[k])) : String(doc[k])}`).join(' · ')}</Typography.Text>}
  </Space>;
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
  const { token } = theme.useToken();
  const max = Math.max(1, ...series.flatMap(s => [Number(s.revenue), Number(s.expenses)]));
  const w = 600, h = 150, bw = w / Math.max(1, series.length);
  return <svg viewBox={`0 0 ${w} ${h + 20}`} style={{ width: '100%', maxHeight: 220 }} role="img" aria-label="Revenue and expenses by month">
    {series.map((s, i) => {
      const rh = (Number(s.revenue) / max) * h, eh = (Number(s.expenses) / max) * h;
      return <g key={s.month}>
        <rect x={i * bw + 4} y={h - rh} width={bw / 2 - 5} height={rh} fill={token.colorPrimary}><title>{`${s.month} revenue ${money(s.revenue)}`}</title></rect>
        <rect x={i * bw + bw / 2} y={h - eh} width={bw / 2 - 5} height={eh} fill={token.colorTextTertiary} opacity=".55"><title>{`${s.month} expenses ${money(s.expenses)}`}</title></rect>
        <text x={i * bw + bw / 2} y={h + 14} fontSize="9" textAnchor="middle" fill={token.colorTextTertiary}>{s.month.slice(5)}</text>
      </g>;
    })}
  </svg>;
}

const Stat = ({ name, value, hint }: { name: string; value: string; hint?: string }) =>
  <Card size="small"><Statistic title={name} value={value} valueStyle={{ fontSize: 18 }} />{hint && <Typography.Text type="secondary" style={{ fontSize: 11 }}>{hint}</Typography.Text>}</Card>;

export default function AiInsights({ companyId, enabled, onProposals }: { companyId: number; enabled: boolean; onProposals: () => Promise<void> }) {
  const base = `/api/v1/companies/${companyId}`;
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [metrics, setMetrics] = useState<Metrics | null>(null), [periods, setPeriods] = useState<Period[]>([]), [accounts, setAccounts] = useState<Account[]>([]);
  const [periodId, setPeriodId] = useState(''), [checklist, setChecklist] = useState<Checklist | null>(null);
  const [anomalies, setAnomalies] = useState<{ anomalies: Anomaly[]; narrative?: string } | null>(null);
  const [from, setFrom] = useState(monthStart()), [to, setTo] = useState(today()), [flux, setFlux] = useState<Flux | null>(null);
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
  const explain = () => run(async () => {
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
  const sectionGap = { marginBlockEnd: 12 };

  return <>
    <Panel title={<Space><LineChartOutlined />Business metrics</Space>} description="Computed from posted journals and open invoices; no AI estimates"
      aside={<Button disabled={busy} onClick={refreshMetrics}>Refresh</Button>}>
      {metrics ? <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <Bars series={metrics.series} />
        <Typography.Text type="secondary">Last 12 months: <Typography.Text type="success">■</Typography.Text> revenue <Typography.Text type="secondary">■</Typography.Text> expenses</Typography.Text>
        <Row gutter={[10, 10]} style={sectionGap}>
          <Col xs={24} sm={12} lg={8}><Stat name="Cash balance" value={money(metrics.cashBalance)} hint={metrics.cashBasis} /></Col>
          <Col xs={24} sm={12} lg={8}><Stat name="Monthly net burn (3 mo)" value={Number(metrics.monthlyBurn) > 0 ? money(metrics.monthlyBurn) : 'Not burning cash'} /></Col>
          <Col xs={24} sm={12} lg={8}><Stat name="Runway" value={metrics.runwayMonths != null ? `${metrics.runwayMonths} months` : '—'} /></Col>
          <Col xs={24} sm={12} lg={8}><Stat name="Receivable" value={money(metrics.totalReceivable)} hint={metrics.daysSalesOutstanding != null ? `~${metrics.daysSalesOutstanding} days sales outstanding` : undefined} /></Col>
          <Col xs={24} sm={12} lg={8}><Stat name="Payable" value={money(metrics.totalPayable)} /></Col>
        </Row>
        <Row gutter={[16, 16]}>
          <Col xs={24} md={12}><Typography.Title level={5}>Receivables ageing</Typography.Title><Rows rows={metrics.receivableAgeing} /></Col>
          <Col xs={24} md={12}><Typography.Title level={5}>Payables ageing</Typography.Title><Rows rows={metrics.payableAgeing} /></Col>
        </Row>
        {metrics.topCustomersByOutstanding.length > 0 && <><Typography.Title level={5}>Top customers by outstanding</Typography.Title><Rows rows={metrics.topCustomersByOutstanding} /></>}
        {metrics.topVendorsLast90Days.length > 0 && <><Typography.Title level={5}>Top vendors, last 90 days</Typography.Title><Rows rows={metrics.topVendorsLast90Days} /></>}
      </Space> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Loading metrics…" />}
    </Panel>

    <Panel title={<Space><CheckSquareOutlined />Close checklist</Space>} description="Live month-end checks; the AI only orders what is still open">
      <Form layout="inline" onFinish={runChecklist} style={sectionGap}>
        <Form.Item label="Period">
          <Select value={periodId} onChange={setPeriodId} style={{ minWidth: 220 }}
            options={[{ value: '', label: 'Earliest open period' }, ...periods.map(p => ({ value: String(p.id), label: `${p.name} (${p.status})` }))]} />
        </Form.Item>
        <Form.Item><Button type="primary" htmlType="submit" disabled={busy}>Check readiness</Button></Form.Item>
      </Form>
      {checklist && <Space direction="vertical" size={8} style={{ width: '100%' }}>
        <Typography.Text><strong>{checklist.period.name}</strong> · {checklist.done} of {checklist.total} done {checklist.readyToClose && <Tag color="green">Ready to close</Tag>}</Typography.Text>
        {checklist.narrative && <Typography.Text type="secondary">{checklist.narrative}</Typography.Text>}
        <Table size="small" pagination={false} rowKey="key" dataSource={checklist.items} scroll={{ x: 'max-content' }} columns={[
          { title: 'Status', dataIndex: 'status', render: (s: string) => <Tag color={status(s)}>{s}</Tag> },
          { title: 'Step', dataIndex: 'title' },
          { title: 'Detail', dataIndex: 'detail' },
        ]} />
      </Space>}
    </Panel>

    <Panel title={<Space><SearchOutlined />Anomaly detection</Space>} description={`Statistical and rule checks on posted data${aiOnly}`}
      aside={<Button type="primary" disabled={busy} onClick={scan}>Scan now</Button>}>
      {anomalies && <Space direction="vertical" size={14} style={{ width: '100%' }}>
        {anomalies.narrative && <Typography.Text type="secondary">{anomalies.narrative}</Typography.Text>}
        {!anomalies.anomalies.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No anomalies found." />}
        {anomalies.anomalies.map(a => <Space key={a.code} direction="vertical" size={4} style={{ width: '100%' }}>
          <Space><strong>{a.title}</strong><Tag>{a.severity}</Tag><Tag color="blue">{a.count}</Tag></Space>
          <Typography.Text type="secondary">{a.detail}</Typography.Text><Rows rows={a.items} />
        </Space>)}
      </Space>}
    </Panel>

    <Panel title="Variance (flux) commentary" description={`Compares with the previous period of equal length; drivers are the largest posted lines${aiOnly}`}>
      <Form layout="inline" onFinish={explain} style={sectionGap}>
        <Form.Item label="From"><Input type="date" value={from} onChange={e => setFrom(e.target.value)} required /></Form.Item>
        <Form.Item label="To"><Input type="date" value={to} onChange={e => setTo(e.target.value)} required /></Form.Item>
        <Form.Item><Button type="primary" htmlType="submit" disabled={busy}>Explain variances</Button></Form.Item>
      </Form>
      {flux && <Space direction="vertical" size={10} style={{ width: '100%' }}>
        <Typography.Text type="secondary">{flux.period.from} to {flux.period.to} vs {flux.comparePeriod.from} to {flux.comparePeriod.to}</Typography.Text>
        {flux.summary && <Typography.Paragraph style={{ marginBlockEnd: 0 }}>{flux.summary}</Typography.Paragraph>}
        <Table size="small" pagination={false} rowKey="k" scroll={{ x: 'max-content' }}
          dataSource={(['income', 'expenses', 'netProfit'] as const).map(k => ({ k, ...flux.totals[k] }))}
          columns={[
            { title: '', dataIndex: 'k', render: (k: string) => label(k) },
            { title: 'Current', dataIndex: 'current', align: 'right', render: (v: number) => money(v) },
            { title: 'Previous', dataIndex: 'previous', align: 'right', render: (v: number) => money(v) },
            { title: 'Change', dataIndex: 'change', align: 'right', render: (v: number) => money(v) },
          ]} />
        {!flux.rows.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No account moved by 10% and ₹5,000 or more." />}
        {flux.rows.length > 0 && <Table size="small" pagination={false} rowKey="accountId" dataSource={flux.rows} scroll={{ x: 'max-content' }} columns={[
          { title: 'Account', key: 'account', render: (_: unknown, r: FluxRow) => `${r.code} — ${r.name}` },
          { title: 'Current', dataIndex: 'current', align: 'right', render: (v: number) => money(v) },
          { title: 'Previous', dataIndex: 'previous', align: 'right', render: (v: number) => money(v) },
          { title: 'Change', key: 'change', align: 'right', render: (_: unknown, r: FluxRow) => <Tag color={r.favourable ? 'green' : 'orange'}>{money(r.change)}{r.changePercent != null ? ` (${r.changePercent}%)` : ''}</Tag> },
          { title: 'Commentary and drivers', key: 'drivers', render: (_: unknown, r: FluxRow) => <Space direction="vertical" size={2}>
            {r.commentary && <Typography.Text>{r.commentary}</Typography.Text>}
            <Typography.Text type="secondary">{r.drivers.map(d => `${je(d.journalId)} ${money(d.amount)}`).join(' · ') || 'No posted lines in the period'}</Typography.Text>
          </Space> },
        ]} />}
      </Space>}
    </Panel>

    <Panel title={<Space><BankOutlined />Bank AI</Space>} description={`Match suggestions use exact amounts you can verify; categorisation creates draft journals for review${aiOnly}`}>
      <Form layout="inline" style={sectionGap}>
        <Form.Item label="Bank account">
          <Select value={bankId || undefined} placeholder="Select" onChange={v => { setBankId(v); setRecon(null); }} style={{ minWidth: 240 }}
            options={bankAccounts.map(a => ({ value: String(a.id), label: `${a.code} — ${a.name}` }))} />
        </Form.Item>
        <Form.Item><Button type="primary" disabled={busy || !bankId} onClick={suggest}>Suggest matches</Button></Form.Item>
        <Form.Item><Button disabled={busy || !bankId || !enabled} onClick={categorise}>Categorise unexplained lines</Button></Form.Item>
      </Form>
      {recon && <Space direction="vertical" size={10} style={{ width: '100%' }}>
        {recon.note && <Typography.Text type="secondary">{recon.note}</Typography.Text>}
        {!recon.suggestions.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={`No match suggestions. ${recon.unmatchedWithoutCandidate} line(s) have no candidate payment.`} />}
        {recon.suggestions.length > 0 && <Table size="small" pagination={false} rowKey="lineId" dataSource={recon.suggestions} scroll={{ x: 'max-content' }} columns={[
          { title: 'Statement line', key: 'line', render: (_: unknown, s: Suggestion) => <>{s.txnDate}<br />{s.description}</> },
          { title: 'Amount', dataIndex: 'amount', align: 'right', render: (v: number) => money(v) },
          { title: 'Suggestion', key: 'suggestion', render: (_: unknown, s: Suggestion) => <Space direction="vertical" size={2}>
            <span><Tag>{s.confidence}</Tag> {s.reason}</span>
            {s.nearMisses.length > 0 && <Typography.Text type="secondary">Near amounts: {s.nearMisses.map(n => `#${n.paymentId} ${money(n.amount)} (off by ${money(n.difference)})`).join('; ')}</Typography.Text>}
          </Space> },
          { title: '', key: 'match', render: (_: unknown, s: Suggestion) => s.recommendedPaymentId != null && <Button size="small" type="primary" disabled={busy} onClick={() => match(s.lineId, s.recommendedPaymentId!)}>Match #{s.recommendedPaymentId}</Button> },
        ]} />}
      </Space>}
    </Panel>

    <Panel title={<Space><UploadOutlined />Capture a bill from a file</Space>} description="PDF with selectable text, TXT or CSV, up to 1 MB. Scanned images are not supported.">
      <Form layout="inline" onFinish={upload}>
        <Form.Item label="File">
          <Upload accept=".pdf,.txt,.csv" maxCount={1} beforeUpload={f => { setFile(f); return false; }} onRemove={() => setFile(null)}
            fileList={file ? [{ uid: '-1', name: file.name, status: 'done' }] : []}>
            <Button icon={<UploadOutlined />}>Choose file</Button>
          </Upload>
        </Form.Item>
        <Form.Item><Button type="primary" htmlType="submit" disabled={busy || !file || !enabled}>Extract bill</Button></Form.Item>
      </Form>
    </Panel>
  </>;
}
