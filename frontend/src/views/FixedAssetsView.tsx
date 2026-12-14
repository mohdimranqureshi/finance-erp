import { useCallback, useEffect, useState } from 'react';
import { api, money } from '../api';
import { Badge, Button, Code, DateInput, Empty, Form, FormItem, Input, InputNumber, Modal, Muted, Panel, Select, Table, useForm } from '../components/ui';
import type { Column } from '../components/ui';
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

type AssetForm = {
  name: string; code: string; category: string; cost: number | string; puDate: string; life: number | string;
  method: string; residual: number | string; fromAcc: string;
};
type DisposeForm = { date: string; proceeds: number | string; accountId: string };

export default function FixedAssetsView({ companyId, accounts, shell }: { companyId: number | ''; accounts: Account[]; shell: Shell }) {
  const base = `/api/v1/companies/${companyId}/fixed-assets`;
  const [categories, setCategories] = useState<Category[]>([]);
  const [note, setNote] = useState('');
  const [assets, setAssets] = useState<Asset[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const form = useForm<AssetForm>({ puDate: today(), method: 'SLM' });
  const disposeForm = useForm<DisposeForm>();
  const [disposing, setDisposing] = useState<Asset | null>(null);
  const disposalProceeds = disposeForm.values.proceeds;
  const category = form.values.category;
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
  useEffect(() => { form.setFieldValue('life', undefined); }, [category]); // eslint-disable-line react-hooks/exhaustive-deps

  const create = () => shell.run(async () => {
    const v = form.getFieldsValue();
    const name: string = v.name ?? '', code: string = v.code ?? '';
    const life = v.life == null || v.life === '' ? '' : String(v.life);
    const residual = v.residual == null || v.residual === '' ? '' : String(v.residual);
    const fromAcc = v.fromAcc ? String(v.fromAcc) : '';
    await api(base, { method: 'POST', body: JSON.stringify({
      name: name.trim(), assetCode: code.trim() || null, category: v.category, cost: Number(v.cost), putToUseDate: v.puDate, method: v.method,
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

  const dispose = (a: Asset) => { disposeForm.setFieldsValue({ date: today(), proceeds: '0', accountId: undefined }); setDisposing(a); };

  const confirmDisposal = async () => {
    const a = disposing;
    if (!a) return;
    if (!disposeForm.validate()) return;
    const v = disposeForm.getFieldsValue();
    await shell.run(async () => {
      const proceeds = Number(v.proceeds ?? 0);
      await api(`${base}/${a.id}/dispose`, { method: 'POST', body: JSON.stringify({
        disposalDate: v.date, proceeds, proceedsAccountId: proceeds > 0 ? Number(v.accountId) : null }) });
      setDisposing(null);
      await load();
      shell.notify('Disposal recorded as a draft journal with depreciation up to the disposal date and the gain or loss. GST on the sale is not handled here.');
    });
  };

  if (companyId === '') return <Empty description="Select or create a company first." />;

  const assetColumns: Column<Asset>[] = [
    { title: 'Asset', key: 'asset', render: (_, a) => <>{a.name}{a.assetCode && <><br /><Code className="text-gray-500 dark:text-gray-400">{a.assetCode}</Code></>}</> },
    { title: 'Category', key: 'category', render: (_, a) => <Muted>{a.category} · {a.method} · {a.usefulLifeYears}y</Muted> },
    { title: 'In use from', dataIndex: 'putToUseDate' },
    { title: 'Cost', dataIndex: 'cost', align: 'right', render: v => money(v) },
    { title: 'Accumulated', dataIndex: 'accumulatedDepreciation', align: 'right', render: v => money(v) },
    { title: 'Net book value', dataIndex: 'netBookValue', align: 'right', render: v => money(v) },
    { title: 'Status', key: 'status', render: (_, a) => <>
      <Badge color={a.status === 'DISPOSED' ? 'orange' : 'blue'}>{a.status.replace('_', ' ').toLowerCase()}</Badge>
      {a.disposalGainLoss != null && <><br /><Muted>{Number(a.disposalGainLoss) >= 0 ? 'Gain' : 'Loss'} {money(Math.abs(Number(a.disposalGainLoss)))}</Muted></>}</> },
    { title: 'Action', key: 'action', render: (_, a) => a.status !== 'DISPOSED' && <Button size="sm" disabled={shell.busy} onClick={() => dispose(a)}>Dispose</Button> },
  ];

  const runColumns: Column<Run>[] = [
    { title: 'Up to', dataIndex: 'periodEnd' },
    { title: 'Assets', dataIndex: 'assetCount', align: 'right' },
    { title: 'Amount', dataIndex: 'totalAmount', align: 'right', render: v => money(v) },
    { title: 'Journal', dataIndex: 'journalStatus', render: v => <Badge color={v === 'POSTED' ? 'green' : 'orange'}>{v}</Badge> },
  ];

  const positive = (message: string) => ({ validator: (v: unknown) => Number(v) > 0 ? undefined : message });
  const nonNegative = (message: string) => ({ validator: (v: unknown) => Number(v) >= 0 ? undefined : message });
  const asAssets = accounts.filter(x => x.accountType === 'ASSET');
  const needsAccount = Number(disposalProceeds) > 0;

  return <>
    <Panel title="Add a fixed asset" description="Book depreciation follows Companies Act Schedule II style lives. The lives shown are reference data, so confirm them with your CA."
      aside={<Badge>{assets.length} assets</Badge>}>
      <Form form={form} layout="vertical" onFinish={() => { void create(); }}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <FormItem name="name" label="Name" rules={[{ required: true, whitespace: true, message: 'Enter a name' }, { max: 200 }]}><Input maxLength={200} /></FormItem>
          <FormItem name="code" label="Asset code (optional)" rules={[{ pattern: /^[A-Za-z0-9/_.\-]*$/, message: 'Use letters, digits and / _ . - only' }]}><Input maxLength={30} /></FormItem>
          <FormItem name="category" label="Category" rules={[{ required: true, message: 'Select a category' }]}>
            <Select placeholder="Select"
              options={categories.map(c => ({ value: c.code, label: `${c.name}${c.usefulLifeYears ? ` (${c.usefulLifeYears} yrs)` : ''}` }))} /></FormItem>
          <FormItem name="cost" label="Cost" rules={[{ required: true, message: 'Enter the cost' }, positive('Cost must be greater than zero')]}><InputNumber min={0.01} step={0.01} stringMode /></FormItem>
          <FormItem name="puDate" label="Put to use on" rules={[{ required: true, message: 'Choose a date' }]}><DateInput /></FormItem>
          <FormItem name="life" label={`Useful life (years)${chosen?.usefulLifeYears ? '' : ' *'}`}
            rules={[{ required: !chosen?.usefulLifeYears, message: 'Enter the useful life' }, { validator: v => Number(v) >= 1 && Number(v) <= 100 && Number.isInteger(Number(v)) ? undefined : 'Enter a whole number from 1 to 100' }]}>
            <InputNumber min={1} max={100} step={1} placeholder={chosen?.usefulLifeYears ? String(chosen.usefulLifeYears) : ''} /></FormItem>
          <FormItem name="method" label="Method">
            <Select options={[{ value: 'SLM', label: 'Straight line' }, { value: 'WDV', label: 'Written down value' }]} /></FormItem>
          <FormItem name="residual" label="Residual value (default 5%)" rules={[nonNegative('Residual value cannot be negative')]}><InputNumber min={0} step={0.01} stringMode /></FormItem>
          <FormItem name="fromAcc" label="Capitalise from expense" tooltip="Pick the expense account the purchase bill used, to move its cost into fixed assets with a draft journal.">
            <Select placeholder="Already capitalised" allowClear
              options={expenses.map(a => ({ value: String(a.id), label: `${a.code} — ${a.name}` }))} /></FormItem>
        </div>
        <Button variant="primary" type="submit" disabled={shell.busy}>Add asset</Button>
      </Form>
      {note && <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">{note}</p>}
    </Panel>

    <Panel title="Fixed asset register" aside={<Badge>{assets.length}</Badge>}>
      <Table<Asset> size="small" rowKey="id" columns={assetColumns} dataSource={assets} pagination={{ pageSize: 10, hideOnSinglePage: true }}
        locale={{ emptyText: 'No fixed assets yet.' }} />
    </Panel>

    <Panel title="Depreciation" description="One draft journal for all active assets up to the date you choose, pro-rata by days and never below residual value. Runs cannot overlap, so charge it after the period ends."
      aside={<Badge>{runs.length} runs</Badge>}>
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <FormItem label="Depreciate up to" required>
          <DateInput value={periodEnd} onChange={setPeriodEnd} />
        </FormItem>
        <Button variant="primary" disabled={shell.busy || !assets.length || !periodEnd} onClick={() => { void runDepreciation(); }}>Create depreciation journal</Button>
      </div>
      <Table<Run> size="small" rowKey="id" columns={runColumns} dataSource={runs} pagination={{ pageSize: 10, hideOnSinglePage: true }}
        locale={{ emptyText: 'No depreciation runs yet.' }} />
    </Panel>

    <Modal open={!!disposing} title={disposing ? `Dispose of ${disposing.name}` : ''} okText="Record disposal"
      confirmLoading={shell.busy} onOk={() => { void confirmDisposal(); }} onCancel={() => setDisposing(null)}>
      <Form form={disposeForm} layout="vertical">
        <FormItem name="date" label="Disposal date" rules={[{ required: true, message: 'Choose a date' }]}><DateInput /></FormItem>
        <FormItem name="proceeds" label="Sale proceeds in rupees (0 if scrapped)" rules={[{ required: true, message: 'Enter the proceeds' }, nonNegative('Proceeds cannot be negative')]}>
          <InputNumber min={0} step={0.01} stringMode /></FormItem>
        <div className={needsAccount ? '' : 'hidden'}>
          <FormItem name="accountId" label="Account that receives the proceeds (for example your bank account)"
            rules={needsAccount ? [{ required: true, message: 'That is not an asset account.' }] : []}>
            <Select placeholder="Select" options={asAssets.map(x => ({ value: String(x.id), label: `${x.code} — ${x.name}` }))} /></FormItem>
        </div>
      </Form>
    </Modal>
  </>;
}
