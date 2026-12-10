import { useCallback, useEffect, useState } from 'react';
import { Button, DatePicker, Empty, Form, Input, InputNumber, Modal, Select, Table, Tag, Typography, Col, Row } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { api, money } from '../api';
import { Panel } from '../ui';
import type { Account, Shell } from '../types';

type Category = { code: string; name: string; usefulLifeYears?: number | null; basis?: string };
type Asset = {
  id: number; assetCode?: string | null; name: string; category: string; cost: number; putToUseDate: string; usefulLifeYears: number;
  method: string; accumulatedDepreciation: number; netBookValue: number; depreciatedTo?: string | null; status: string;
  disposalDate?: string | null; disposalGainLoss?: number | null; capitalisationJournalStatus?: string | null;
};
type Run = { id: number; periodEnd: string; totalAmount: number; assetCount: number; journalStatus: string };

const today = () => new Date().toISOString().slice(0, 10);
const monthEnd = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + 1, 0, 12).toISOString().slice(0, 10); };

export default function FixedAssetsView({ companyId, accounts, shell }: { companyId: number | ''; accounts: Account[]; shell: Shell }) {
  const base = `/api/v1/companies/${companyId}/fixed-assets`;
  const [categories, setCategories] = useState<Category[]>([]);
  const [note, setNote] = useState('');
  const [assets, setAssets] = useState<Asset[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [form] = Form.useForm();
  const [disposeForm] = Form.useForm();
  const [disposing, setDisposing] = useState<Asset | null>(null);
  const disposalProceeds = Form.useWatch('proceeds', disposeForm);
  const category: string | undefined = Form.useWatch('category', form);
  const [periodEnd, setPeriodEnd] = useState(monthEnd());

  const load = useCallback(async () => {
    if (companyId === '') return;
    const [a, r] = await Promise.all([api<Asset[]>(base), api<Run[]>(`${base}/depreciation-runs`)]);
    setAssets(a); setRuns(r);
  }, [base, companyId]);
  useEffect(() => {
    api<{ categories: Category[]; note: string }>('/api/v1/fixed-assets/categories').then(c => { setCategories(c.categories); setNote(c.note); }).catch(() => undefined);
  }, []);
  useEffect(() => { load().catch(e => shell.notify(e.message)); }, [load]); // eslint-disable-line react-hooks/exhaustive-deps

  const chosen = categories.find(c => c.code === category);
  const expenses = accounts.filter(a => a.accountType === 'EXPENSE');

  const create = () => shell.run(async () => {
    const v = form.getFieldsValue();
    const name: string = v.name ?? '', code: string = v.code ?? '';
    const life = v.life == null || v.life === '' ? '' : String(v.life);
    const residual = v.residual == null || v.residual === '' ? '' : String(v.residual);
    const fromAcc = v.fromAcc ? String(v.fromAcc) : '';
    await api(base, { method: 'POST', body: JSON.stringify({
      name: name.trim(), assetCode: code.trim() || null, category: v.category, cost: Number(v.cost), putToUseDate: (v.puDate as dayjs.Dayjs).format('YYYY-MM-DD'), method: v.method,
      usefulLifeYears: life ? Number(life) : null, residualValue: residual ? Number(residual) : null,
      capitaliseFromAccountId: fromAcc ? Number(fromAcc) : null }) });
    form.resetFields(['name', 'code', 'cost', 'residual', 'fromAcc']);
    await load();
    shell.notify(fromAcc ? 'Asset added. A draft journal moves its cost from expense to fixed assets and needs approval.' : 'Asset added.');
  });

  const runDepreciation = () => shell.run(async () => {
    const r = await api<Run>(`${base}/depreciation-runs`, { method: 'POST', body: JSON.stringify({ periodEnd }) });
    await load();
    shell.notify(`Depreciation of ${money(r.totalAmount)} for ${r.assetCount} assets created as a draft journal for approval.`);
  });

  const dispose = (a: Asset) => { disposeForm.setFieldsValue({ date: dayjs(today()), proceeds: '0', accountId: undefined }); setDisposing(a); };

  const confirmDisposal = async () => {
    const a = disposing;
    if (!a) return;
    let v;
    try { v = await disposeForm.validateFields(); } catch { return; }
    await shell.run(async () => {
      const proceeds = Number(v.proceeds ?? 0);
      await api(`${base}/${a.id}/dispose`, { method: 'POST', body: JSON.stringify({
        disposalDate: (v.date as dayjs.Dayjs).format('YYYY-MM-DD'), proceeds, proceedsAccountId: proceeds > 0 ? Number(v.accountId) : null }) });
      setDisposing(null);
      await load();
      shell.notify('Disposal recorded as a draft journal with depreciation up to the disposal date and the gain or loss. GST on the sale is not handled here.');
    });
  };

  if (companyId === '') return <Empty description="Select or create a company first." />;

  const assetColumns: ColumnsType<Asset> = [
    { title: 'Asset', key: 'asset', render: (_, a) => <>{a.name}{a.assetCode && <><br /><Typography.Text code type="secondary">{a.assetCode}</Typography.Text></>}</> },
    { title: 'Category', key: 'category', render: (_, a) => <Typography.Text type="secondary">{a.category} · {a.method} · {a.usefulLifeYears}y</Typography.Text> },
    { title: 'In use from', dataIndex: 'putToUseDate' },
    { title: 'Cost', dataIndex: 'cost', align: 'right', render: v => money(v) },
    { title: 'Accumulated', dataIndex: 'accumulatedDepreciation', align: 'right', render: v => money(v) },
    { title: 'Net book value', dataIndex: 'netBookValue', align: 'right', render: v => money(v) },
    { title: 'Status', key: 'status', render: (_, a) => <>
      <Tag color={a.status === 'DISPOSED' ? 'orange' : 'blue'}>{a.status.replace('_', ' ').toLowerCase()}</Tag>
      {a.disposalGainLoss != null && <><br /><Typography.Text type="secondary">{Number(a.disposalGainLoss) >= 0 ? 'Gain' : 'Loss'} {money(Math.abs(Number(a.disposalGainLoss)))}</Typography.Text></>}</> },
    { title: 'Action', key: 'action', render: (_, a) => a.status !== 'DISPOSED' && <Button size="small" disabled={shell.busy} onClick={() => dispose(a)}>Dispose</Button> },
  ];

  const runColumns: ColumnsType<Run> = [
    { title: 'Up to', dataIndex: 'periodEnd' },
    { title: 'Assets', dataIndex: 'assetCount', align: 'right' },
    { title: 'Amount', dataIndex: 'totalAmount', align: 'right', render: v => money(v) },
    { title: 'Journal', dataIndex: 'journalStatus', render: v => <Tag color={v === 'POSTED' ? 'green' : 'orange'}>{v}</Tag> },
  ];

  const col = { xs: 24, md: 12, xl: 8 };

  return <>
    <Panel title="Add a fixed asset" description="Book depreciation follows Companies Act Schedule II style lives. The lives shown are reference data, so confirm them with your CA."
      aside={<Tag>{assets.length} assets</Tag>}>
      <Form form={form} layout="vertical" initialValues={{ puDate: dayjs(today()), method: 'SLM' }} onFinish={() => { void create(); }}>
        <Row gutter={16}>
          <Col {...col}><Form.Item name="name" label="Name" rules={[{ required: true, whitespace: true, message: 'Enter a name' }, { max: 200 }]}><Input maxLength={200} /></Form.Item></Col>
          <Col {...col}><Form.Item name="code" label="Asset code (optional)" rules={[{ pattern: /^[A-Za-z0-9/_.\-]*$/, message: 'Use letters, digits and / _ . - only' }]}><Input maxLength={30} /></Form.Item></Col>
          <Col {...col}><Form.Item name="category" label="Category" rules={[{ required: true, message: 'Select a category' }]}>
            <Select placeholder="Select" onChange={() => form.setFieldValue('life', undefined)}
              options={categories.map(c => ({ value: c.code, label: `${c.name}${c.usefulLifeYears ? ` (${c.usefulLifeYears} yrs)` : ''}` }))} /></Form.Item></Col>
          <Col {...col}><Form.Item name="cost" label="Cost" rules={[{ required: true, message: 'Enter the cost' }]}><InputNumber style={{ width: '100%' }} min={0.01} step={0.01} stringMode /></Form.Item></Col>
          <Col {...col}><Form.Item name="puDate" label="Put to use on" rules={[{ required: true, message: 'Choose a date' }]}><DatePicker style={{ width: '100%' }} /></Form.Item></Col>
          <Col {...col}><Form.Item name="life" label={`Useful life (years)${chosen?.usefulLifeYears ? '' : ' *'}`} rules={[{ required: !chosen?.usefulLifeYears, message: 'Enter the useful life' }]}>
            <InputNumber style={{ width: '100%' }} min={1} max={100} precision={0} placeholder={chosen?.usefulLifeYears ? String(chosen.usefulLifeYears) : ''} /></Form.Item></Col>
          <Col {...col}><Form.Item name="method" label="Method">
            <Select options={[{ value: 'SLM', label: 'Straight line' }, { value: 'WDV', label: 'Written down value' }]} /></Form.Item></Col>
          <Col {...col}><Form.Item name="residual" label="Residual value (default 5%)"><InputNumber style={{ width: '100%' }} min={0} step={0.01} stringMode /></Form.Item></Col>
          <Col {...col}><Form.Item name="fromAcc" label="Capitalise from expense" tooltip="Pick the expense account the purchase bill used, to move its cost into fixed assets with a draft journal.">
            <Select placeholder="Already capitalised" allowClear showSearch optionFilterProp="label"
              options={expenses.map(a => ({ value: String(a.id), label: `${a.code} — ${a.name}` }))} /></Form.Item></Col>
        </Row>
        <Button type="primary" htmlType="submit" disabled={shell.busy}>Add asset</Button>
      </Form>
      {note && <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>{note}</Typography.Paragraph>}
    </Panel>

    <Panel title="Fixed asset register" aside={<Tag>{assets.length}</Tag>}>
      <Table<Asset> size="small" rowKey="id" columns={assetColumns} dataSource={assets} pagination={{ pageSize: 10, hideOnSinglePage: true }}
        locale={{ emptyText: 'No fixed assets yet.' }} scroll={{ x: 'max-content' }} />
    </Panel>

    <Panel title="Depreciation" description="One draft journal for all active assets up to the date you choose, pro-rata by days and never below residual value. Runs cannot overlap, so charge it after the period ends."
      aside={<Tag>{runs.length} runs</Tag>}>
      <Form layout="inline" onFinish={() => { void runDepreciation(); }} style={{ marginBottom: 16 }}>
        <Form.Item label="Depreciate up to" required>
          <DatePicker allowClear={false} value={periodEnd ? dayjs(periodEnd) : null} onChange={d => setPeriodEnd(d ? d.format('YYYY-MM-DD') : '')} />
        </Form.Item>
        <Form.Item><Button type="primary" htmlType="submit" disabled={shell.busy || !assets.length || !periodEnd}>Create depreciation journal</Button></Form.Item>
      </Form>
      <Table<Run> size="small" rowKey="id" columns={runColumns} dataSource={runs} pagination={{ pageSize: 10, hideOnSinglePage: true }}
        locale={{ emptyText: 'No depreciation runs yet.' }} />
    </Panel>

    <Modal open={!!disposing} title={disposing ? `Dispose of ${disposing.name}` : ''} okText="Record disposal"
      confirmLoading={shell.busy} onOk={() => { void confirmDisposal(); }} onCancel={() => setDisposing(null)} destroyOnHidden>
      <Form form={disposeForm} layout="vertical">
        <Form.Item name="date" label="Disposal date" rules={[{ required: true, message: 'Choose a date' }]}><DatePicker style={{ width: '100%' }} /></Form.Item>
        <Form.Item name="proceeds" label="Sale proceeds in rupees (0 if scrapped)" rules={[{ required: true, message: 'Enter the proceeds' }]}>
          <InputNumber style={{ width: '100%' }} min="0" step={0.01} stringMode /></Form.Item>
        {Number(disposalProceeds) > 0 && <Form.Item name="accountId" label="Account that receives the proceeds (for example your bank account)" rules={[{ required: true, message: 'That is not an asset account.' }]}>
          <Select placeholder="Select" showSearch optionFilterProp="label"
            options={accounts.filter(x => x.accountType === 'ASSET').map(x => ({ value: String(x.id), label: `${x.code} — ${x.name}` }))} /></Form.Item>}
      </Form>
    </Modal>
  </>;
}
