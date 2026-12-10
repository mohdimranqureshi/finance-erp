import { useEffect, useRef, useState } from 'react';
import { Alert, Avatar, Badge, Button, Card, Empty, Flex, Form, Input, Radio, Select, Space, Spin, Table, Tag, Typography } from 'antd';
import { CheckOutlined, CloseOutlined, FileSearchOutlined, RobotOutlined, SendOutlined } from '@ant-design/icons';
import { api, money } from './api';
import { useToastFeed } from './toast';
import { Panel } from './ui';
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
    return <Card key={p.id} size="small" style={{ marginBlockEnd: 12 }}>
      <Space direction="vertical" size={8} style={{ width: '100%' }}>
        <Space wrap>
          <strong>{sale ? 'Sales invoice' : p.kind === 'BILL_EXTRACTION' ? `Purchase bill ${p.payload.vendorInvoiceNumber || '(no number)'}` : `Journal: ${p.payload.description}`}</strong>
          {p.confidence != null && <Tag>confidence {Math.round(Number(p.confidence) * 100)}%</Tag>}
        </Space>
        {doc && <Typography.Text>{(sale ? p.payload.customerName : p.payload.vendorName) || (sale ? 'Unknown customer' : 'Unknown vendor')} · {(sale ? p.payload.invoiceDate : p.payload.billDate) || 'no date'} · computed total {money(p.payload.computedTotal)}{p.payload.tdsSection ? ` · TDS ${p.payload.tdsSection} @ ${p.payload.tdsRate}% (verify)` : ''}</Typography.Text>}
        <Table size="small" pagination={false} rowKey={(_, i) => String(i)} dataSource={p.payload.lines} scroll={{ x: 'max-content' }}
          columns={doc ? [
            { title: 'Description', dataIndex: 'description' },
            { title: 'HSN/SAC', dataIndex: 'hsnSac', render: (v: string) => <Typography.Text code>{v}</Typography.Text> },
            { title: 'Qty', dataIndex: 'quantity', align: 'right' },
            { title: 'Price', dataIndex: 'unitPrice', align: 'right', render: (v: number) => money(v) },
            { title: 'GST %', dataIndex: 'gstRate', align: 'right' },
          ] : [
            { title: 'Account', key: 'account', render: (_: unknown, l: any) => `${l.accountCode} — ${l.accountName}` },
            { title: 'Debit', dataIndex: 'debit', align: 'right', render: (v: number) => money(v) },
            { title: 'Credit', dataIndex: 'credit', align: 'right', render: (v: number) => money(v) },
          ]} />
        {p.warnings.map((w, i) => <Typography.Text key={i} type="secondary">Check: {w.message}</Typography.Text>)}
        {p.blockers.map((b, i) => <Typography.Text key={i} type="secondary"><strong>Fix: </strong>{b.message}</Typography.Text>)}
        <Form layout="inline" style={{ rowGap: 8 }}>
          {codes.includes('VENDOR') && <Form.Item label="Vendor"><Select value={f.vendorId || undefined} placeholder="Select" style={{ minWidth: 180 }} onChange={v => setFixField(p.id, { vendorId: v })} options={vendors.map(v => ({ value: String(v.id), label: v.name }))} /></Form.Item>}
          {codes.includes('CUSTOMER') && <Form.Item label="Customer"><Select value={f.vendorId || undefined} placeholder="Select" style={{ minWidth: 180 }} onChange={v => setFixField(p.id, { vendorId: v })} options={customers.map(v => ({ value: String(v.id), label: v.name }))} /></Form.Item>}
          {codes.includes('INVOICE_NUMBER') && <Form.Item label="Invoice number"><Input value={f.number || ''} onChange={e => setFixField(p.id, { number: e.target.value })} /></Form.Item>}
          {codes.includes('INVOICE_DATE') && <Form.Item label="Invoice date"><Input type="date" value={f.date || ''} onChange={e => setFixField(p.id, { date: e.target.value })} /></Form.Item>}
          <Form.Item><Space>
            <Button type="primary" icon={<CheckOutlined />} disabled={busy} onClick={() => accept(p)}>Accept as draft</Button>
            <Button icon={<CloseOutlined />} disabled={busy} onClick={() => reject(p)}>Reject</Button>
          </Space></Form.Item>
        </Form>
      </Space>
    </Card>;
  };

  useToastFeed(error, message);
  return <>
    {status && !status.enabled && <Alert type="warning" showIcon icon={<RobotOutlined />} style={{ marginBlockEnd: 14 }} message={`AI provider not configured. ${status.message}`} />}

    <Panel title={<Space><Avatar icon={<RobotOutlined />} />Finora AI assistant</Space>}>
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <Typography.Text type="secondary">{status?.enabled ? `Model ${status.model}. ` : ''}Answers come only from this company's P&amp;L, balance sheet, GST and open items. AI proposes; people approve.</Typography.Text>
        <div style={{ maxHeight: compact ? 360 : 520, overflowY: 'auto' }}>
          {!messages.length && <Empty image={<RobotOutlined style={{ fontSize: 30 }} />} description={<Space direction="vertical" size={4}>
            <Typography.Title level={5} style={{ margin: 0 }}>What would you like to know?</Typography.Title>
            <Typography.Text type="secondary">Ask about your numbers, draft a journal from plain words, or capture a vendor bill.</Typography.Text>
          </Space>}>
            <Flex vertical gap={8} align="center">{SUGGESTIONS.map(s => <Button key={s} disabled={busy || !status?.enabled} onClick={() => send(s)}>{s}</Button>)}</Flex>
          </Empty>}
          <Flex vertical gap={8}>
            {messages.map((m, i) => <Flex key={i} justify={m.role === 'user' ? 'flex-end' : 'flex-start'}>
              <Card size="small" style={{ maxWidth: '92%' }}>
                <Space direction="vertical" size={6} style={{ width: '100%' }}>
                  {m.error ? <Alert type="error" showIcon message={m.text} />
                    : m.pending ? <Space><Spin size="small" /><Typography.Text type="secondary">{m.text}</Typography.Text></Space>
                    : <Typography.Text style={{ whiteSpace: 'pre-wrap' }}>{m.text}</Typography.Text>}
                  {m.figures && m.figures.length > 0 && <FigureList figures={m.figures} basis={m.basis} base={base} />}
                  {m.notice && <Typography.Text type="secondary">{m.notice}</Typography.Text>}
                  {m.findings && m.findings.length > 0 && <Table size="small" pagination={false} rowKey="code" dataSource={m.findings} scroll={{ x: 'max-content' }} columns={[
                    { title: 'Severity', dataIndex: 'severity', render: (v: string) => <Tag>{v}</Tag> },
                    { title: 'Finding', dataIndex: 'title' },
                    { title: 'Detail', dataIndex: 'detail' },
                    { title: 'Items', dataIndex: 'count', align: 'right' },
                  ]} />}
                </Space>
              </Card>
            </Flex>)}
          </Flex>
          <div ref={threadEnd} />
        </div>
        <Flex wrap="wrap" gap={8} justify="space-between">
          <Radio.Group optionType="button" buttonStyle="solid" size={compact ? 'small' : 'middle'} value={mode} onChange={e => setMode(e.target.value)}
            options={(Object.keys(MODES) as Mode[]).map(k => ({ value: k, label: MODES[k].label }))} />
          <Button size={compact ? 'small' : 'middle'} icon={<FileSearchOutlined />} disabled={busy} onClick={closeReview}>Run close review</Button>
        </Flex>
        <Flex gap={8} align="flex-end">
          <Input.TextArea value={input} rows={mode === 'bill' ? 4 : 1} maxLength={mode === 'ask' ? 500 : mode === 'journal' ? 1000 : 20000} placeholder={MODES[mode].placeholder} disabled={!status?.enabled}
            onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && mode !== 'bill') { e.preventDefault(); send(); } }} />
          <Button type="primary" icon={<SendOutlined />} disabled={busy || !input.trim() || !status?.enabled} onClick={() => send()}>Send</Button>
        </Flex>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>Each message is answered independently from your current books; earlier messages are not remembered. GSTIN, HSN/SAC, GST slabs, duplicates and totals are validated by the server.</Typography.Text>
      </Space>
    </Panel>

    {compact ? (proposals.length > 0 && <Alert type="info" showIcon style={{ marginBlockStart: 16 }} message={`${proposals.length} AI proposal${proposals.length > 1 ? 's' : ''} awaiting your review`}
      action={<Button size="small" onClick={onOpenFull}>Review</Button>} />)
      : <Panel title="Awaiting your review" description="Accepting creates a DRAFT; a different person must still approve it" aside={<Badge count={proposals.length} showZero />}>
        {proposals.map(card)}{!proposals.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No pending AI proposals." />}
      </Panel>}

    {!compact && <AiInsights companyId={companyId} enabled={!!status?.enabled} onProposals={load} />}
  </>;
}
