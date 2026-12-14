import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Bot, Check, FileSearch, Send, X } from 'lucide-react';
import { api, money } from './api';
import { useToastFeed } from './toast';
import { Alert, Badge, Button, Code, DateInput, Empty, FormItem, Input, Muted, Panel, RadioGroup, Select, Spinner, Table, TextArea } from './components/ui';
import AiInsights, { FigureList, type Figure } from './AiInsights';

type Issue = { code: string; message: string };
type Proposal = { id: number; kind: 'BILL_EXTRACTION' | 'SALES_EXTRACTION' | 'JOURNAL_DRAFT'; status: string; payload: any; warnings: Issue[]; blockers: Issue[]; confidence?: number | null; model: string; resultType?: string | null; resultId?: number | null };
type Status = { enabled: boolean; mode: string; model: string; message: string };
type Finding = { severity: string; code: string; title: string; detail: string; count: number };
type Party = { id: number; name: string; partyType: string };
type Answer = { answer: string; figuresUsed: Figure[]; notice: string; basis?: { from: string; to: string } };
type Msg = { role: 'user' | 'assistant'; text: string; error?: boolean; pending?: boolean; figures?: Figure[]; basis?: { from: string; to: string }; notice?: string; findings?: Finding[] };
type Mode = 'ask' | 'journal' | 'bill';

const MODES: Record<Mode, { label: string; placeholder: string }> = {
  ask: { label: 'Ask a question', placeholder: 'Ask about your P&L, balance sheet, GST, receivables or payables…' },
  journal: { label: 'Draft a journal', placeholder: 'Record Rs 50,000 office rent paid from bank' },
  bill: { label: 'Capture a vendor bill', placeholder: 'Paste the text of a vendor invoice or email…' },
};
const SUGGESTIONS = ['What is our profit this financial year?', 'Which customers are overdue the most?', 'How much GST do we owe this period?', 'What are our biggest expenses?'];

const post = <T,>(url: string, body?: unknown) => api<T>(url, { method: 'POST', body: JSON.stringify(body ?? {}) });

const Box = ({ className = '', children }: { className?: string; children: ReactNode }) =>
  <div className={`rounded-2xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-white/[0.03] ${className}`}>{children}</div>;

export default function AiWorkspace({ companyId, onChanged, compact = false, onOpenFull }: { companyId: number; onChanged: () => Promise<void>; compact?: boolean; onOpenFull?: () => void }) {
  const base = `/api/v1/companies/${companyId}`;
  const [status, setStatus] = useState<Status | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [messages, setMessages] = useState<Msg[]>([]), [mode, setMode] = useState<Mode>('ask'), [input, setInput] = useState('');
  const threadEnd = useRef<HTMLDivElement>(null);
  const [proposals, setProposals] = useState<Proposal[]>([]), [vendors, setVendors] = useState<Party[]>([]), [customers, setCustomers] = useState<Party[]>([]);
  const [fix, setFix] = useState<Record<number, { vendorId?: string; number?: string; date?: string }>>({});

  async function load() {
    const [s, p, v, c] = await Promise.all([api<Status>('/api/v1/ai/status'), api<Proposal[]>(`${base}/ai/proposals?status=PROPOSED`), api<Party[]>(`${base}/parties?type=VENDOR`), api<Party[]>(`${base}/parties?type=CUSTOMER`)]);
    setStatus(s); setProposals(p); setVendors(v); setCustomers(c);
  }
  useEffect(() => { setMessages([]); load().catch(e => setError(e.message)); }, [companyId]);
  useEffect(() => { threadEnd.current?.scrollIntoView({ block: 'end' }); }, [messages]);
  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(''); setMessage('');
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : 'Unexpected error'); } finally { setBusy(false); }
  }

  // Appends the user's turn plus a placeholder reply, then swaps the placeholder for the real result.
  async function converse(userText: string, produce: () => Promise<Msg>) {
    setBusy(true); setError(''); setMessage('');
    setMessages(prev => [...prev, { role: 'user', text: userText }, { role: 'assistant', text: 'Working on it…', pending: true }]);
    let reply: Msg;
    try { reply = await produce(); } catch (e) { reply = { role: 'assistant', text: e instanceof Error ? e.message : 'Unexpected error', error: true }; }
    setMessages(prev => [...prev.slice(0, -1), reply]);
    setBusy(false);
  }
  const send = (override?: string) => {
    const text = (override ?? input).trim();
    if (!text || busy || !status?.enabled) return;
    const m = override ? 'ask' : mode;
    if (!override) setInput('');
    return converse(m === 'bill' ? 'Capture this vendor bill:\n' + text : text, async () => {
      if (m === 'ask') {
        const a = await post<Answer>(`${base}/ai/ask`, { question: text });
        return { role: 'assistant', text: a.answer, figures: a.figuresUsed, basis: a.basis, notice: a.notice };
      }
      await post(`${base}/ai/${m === 'bill' ? 'extract-bill' : 'draft-journal'}`, m === 'bill' ? { text } : { instruction: text });
      await load();
      return { role: 'assistant', text: `${m === 'bill' ? 'I extracted the bill' : 'I drafted the journal'} and added it to "Awaiting your review" ${compact ? 'on the AI assistant page' : 'below'}. Nothing reaches the ledger until you accept it and a different person approves it.` };
    });
  };
  const closeReview = () => {
    if (busy) return;
    return converse('Run the close review', async () => {
      const r = await api<{ findings: Finding[]; narrative?: string }>(`${base}/ai/review?narrative=${!!status?.enabled}`);
      const text = r.narrative || (r.findings.length ? `${r.findings.length} area(s) need attention before close.` : 'No issues found. The books look ready to close.');
      return { role: 'assistant', text, findings: r.findings };
    });
  };
  const accept = (p: Proposal) => run(async () => {
    const f = fix[p.id] || {};
    await post(`${base}/ai/proposals/${p.id}/accept`, { vendorId: p.kind === 'BILL_EXTRACTION' && f.vendorId ? Number(f.vendorId) : undefined, customerId: p.kind === 'SALES_EXTRACTION' && f.vendorId ? Number(f.vendorId) : undefined, vendorInvoiceNumber: f.number || undefined, billDate: f.date || undefined });
    await load(); await onChanged(); setMessage('Accepted as a DRAFT. It still needs independent approval before it reaches the ledger.');
  });
  const reject = (p: Proposal) => run(async () => { await post(`${base}/ai/proposals/${p.id}/reject`); await load(); });
  const setFixField = (id: number, patch: { vendorId?: string; number?: string; date?: string }) => setFix(prev => ({ ...prev, [id]: { ...prev[id], ...patch } }));

  const card = (p: Proposal) => {
    const f = fix[p.id] || {};
    const codes = p.blockers.map(b => b.code);
    const doc = p.kind !== 'JOURNAL_DRAFT', sale = p.kind === 'SALES_EXTRACTION';
    return <Box key={p.id} className="mb-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <strong className="text-gray-800 dark:text-white/90">{sale ? 'Sales invoice' : p.kind === 'BILL_EXTRACTION' ? `Purchase bill ${p.payload.vendorInvoiceNumber || '(no number)'}` : `Journal: ${p.payload.description}`}</strong>
        {p.confidence != null && <Badge>confidence {Math.round(Number(p.confidence) * 100)}%</Badge>}
      </div>
      {doc && <p className="text-gray-700 dark:text-gray-400">{(sale ? p.payload.customerName : p.payload.vendorName) || (sale ? 'Unknown customer' : 'Unknown vendor')} · {(sale ? p.payload.invoiceDate : p.payload.billDate) || 'no date'} · computed total {money(p.payload.computedTotal)}{p.payload.tdsSection ? ` · TDS ${p.payload.tdsSection} @ ${p.payload.tdsRate}% (verify)` : ''}</p>}
      <Table size="small" pagination={false} rowKey={(_, i) => String(i)} dataSource={p.payload.lines}
        columns={doc ? [
          { title: 'Description', dataIndex: 'description' },
          { title: 'HSN/SAC', dataIndex: 'hsnSac', render: (v: string) => <Code>{v}</Code> },
          { title: 'Qty', dataIndex: 'quantity', align: 'right' },
          { title: 'Price', dataIndex: 'unitPrice', align: 'right', render: (v: number) => money(v) },
          { title: 'GST %', dataIndex: 'gstRate', align: 'right' },
        ] : [
          { title: 'Account', key: 'account', render: (_: unknown, l: any) => `${l.accountCode} — ${l.accountName}` },
          { title: 'Debit', dataIndex: 'debit', align: 'right', render: (v: number) => money(v) },
          { title: 'Credit', dataIndex: 'credit', align: 'right', render: (v: number) => money(v) },
        ]} />
      {p.warnings.map((w, i) => <Muted key={i} className="block">Check: {w.message}</Muted>)}
      {p.blockers.map((b, i) => <Muted key={i} className="block"><strong>Fix: </strong>{b.message}</Muted>)}
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        {codes.includes('VENDOR') && <FormItem label="Vendor"><Select value={f.vendorId || undefined} placeholder="Select" className="min-w-44" onChange={v => setFixField(p.id, { vendorId: v })} options={vendors.map(v => ({ value: String(v.id), label: v.name }))} /></FormItem>}
        {codes.includes('CUSTOMER') && <FormItem label="Customer"><Select value={f.vendorId || undefined} placeholder="Select" className="min-w-44" onChange={v => setFixField(p.id, { vendorId: v })} options={customers.map(v => ({ value: String(v.id), label: v.name }))} /></FormItem>}
        {codes.includes('INVOICE_NUMBER') && <FormItem label="Invoice number"><Input value={f.number || ''} onChange={v => setFixField(p.id, { number: v })} /></FormItem>}
        {codes.includes('INVOICE_DATE') && <FormItem label="Invoice date"><DateInput value={f.date || ''} onChange={v => setFixField(p.id, { date: v })} /></FormItem>}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" icon={<Check className="size-4" />} disabled={busy} onClick={() => accept(p)}>Accept as draft</Button>
          <Button icon={<X className="size-4" />} disabled={busy} onClick={() => reject(p)}>Reject</Button>
        </div>
      </div>
    </Box>;
  };

  useToastFeed(error, message);
  return <>
    {status && !status.enabled && <Alert type="warning" icon={<Bot className="size-5 text-warning-500" />} className="mb-3.5" message={`AI provider not configured. ${status.message}`} />}

    <Panel title={<><span className="flex size-8 items-center justify-center rounded-full bg-brand-500 text-white"><Bot className="size-4" /></span>Finora AI assistant</>}>
      <div className="space-y-3">
        <Muted className="block">{status?.enabled ? `Model ${status.model}. ` : ''}Answers come only from this company's P&amp;L, balance sheet, GST and open items. AI proposes; people approve.</Muted>
        <div className={`${compact ? 'max-h-[360px]' : 'max-h-[520px]'} overflow-y-auto`}>
          {!messages.length && <div className="flex flex-col items-center gap-2 py-8 text-center">
            <Bot className="size-8 text-gray-300 dark:text-gray-600" />
            <div className="space-y-1">
              <h5 className="text-base font-medium text-gray-800 dark:text-white/90">What would you like to know?</h5>
              <Muted className="block">Ask about your numbers, draft a journal from plain words, or capture a vendor bill.</Muted>
            </div>
            <div className="mt-2 flex flex-col items-center gap-2">{SUGGESTIONS.map(s => <Button key={s} disabled={busy || !status?.enabled} onClick={() => send(s)}>{s}</Button>)}</div>
          </div>}
          <div className="flex flex-col gap-2">
            {messages.map((m, i) => <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <Box className="max-w-[92%] space-y-1.5">
                {m.error ? <Alert type="error" message={m.text} />
                  : m.pending ? <div className="flex items-center gap-2"><Spinner className="size-4" /><Muted>{m.text}</Muted></div>
                  : <p className="whitespace-pre-wrap text-gray-700 dark:text-gray-300">{m.text}</p>}
                {m.figures && m.figures.length > 0 && <FigureList figures={m.figures} basis={m.basis} base={base} />}
                {m.notice && <Muted className="block">{m.notice}</Muted>}
                {m.findings && m.findings.length > 0 && <Table size="small" pagination={false} rowKey="code" dataSource={m.findings} columns={[
                  { title: 'Severity', dataIndex: 'severity', render: (v: string) => <Badge>{v}</Badge> },
                  { title: 'Finding', dataIndex: 'title' },
                  { title: 'Detail', dataIndex: 'detail' },
                  { title: 'Items', dataIndex: 'count', align: 'right' },
                ]} />}
              </Box>
            </div>)}
          </div>
          <div ref={threadEnd} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <RadioGroup size={compact ? 'sm' : 'md'} value={mode} onChange={setMode}
            options={(Object.keys(MODES) as Mode[]).map(k => ({ value: k, label: MODES[k].label }))} />
          <Button size={compact ? 'sm' : 'md'} icon={<FileSearch className="size-4" />} disabled={busy} onClick={closeReview}>Run close review</Button>
        </div>
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1" onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && mode !== 'bill') { e.preventDefault(); send(); } }}>
            <TextArea value={input} rows={mode === 'bill' ? 4 : 1} maxLength={mode === 'ask' ? 500 : mode === 'journal' ? 1000 : 20000} placeholder={MODES[mode].placeholder} disabled={!status?.enabled}
              onChange={setInput} />
          </div>
          <Button variant="primary" icon={<Send className="size-4" />} disabled={busy || !input.trim() || !status?.enabled} onClick={() => send()}>Send</Button>
        </div>
        <Muted className="block text-xs">Each message is answered independently from your current books; earlier messages are not remembered. GSTIN, HSN/SAC, GST slabs, duplicates and totals are validated by the server.</Muted>
      </div>
    </Panel>

    {compact ? (proposals.length > 0 && <Alert type="info" className="mt-4" message={<div className="flex flex-wrap items-center justify-between gap-3">
      <span>{`${proposals.length} AI proposal${proposals.length > 1 ? 's' : ''} awaiting your review`}</span>
      <Button size="sm" onClick={onOpenFull}>Review</Button>
    </div>} />)
      : <Panel title="Awaiting your review" description="Accepting creates a DRAFT; a different person must still approve it" aside={<Badge color="primary">{proposals.length}</Badge>}>
        {proposals.map(card)}{!proposals.length && <Empty description="No pending AI proposals." />}
      </Panel>}

    {!compact && <AiInsights companyId={companyId} enabled={!!status?.enabled} onProposals={load} />}
  </>;
}
