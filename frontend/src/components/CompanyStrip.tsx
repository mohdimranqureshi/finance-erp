import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Button, Input, Select } from './ui';
import type { Company } from '../types';

export default function CompanyStrip({ companies, companyId, onSelect, onCreate, busy }: {
  companies: Company[]; companyId: number | ''; onSelect: (id: number | '') => void;
  onCreate: (name: string) => Promise<boolean>; busy: boolean;
}) {
  const [name, setName] = useState('');
  const create = async () => { if (await onCreate(name)) setName(''); };
  return <div className="flex flex-wrap items-end justify-between gap-4">
    <div className="w-full min-w-0 sm:w-80">
      <label htmlFor="active-company" className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">Active company</label>
      <Select<number> id="active-company" value={companyId === '' ? undefined : companyId} placeholder="Select company"
        onChange={value => onSelect(value ?? '')}
        options={companies.map(c => ({ value: c.id, label: `${c.name} · ${c.baseCurrency}` }))} />
    </div>
    <div className="flex w-full gap-2 sm:w-auto">
      <Input value={name} onChange={setName} placeholder="New company name" aria-label="New company name" onEnter={create} className="sm:w-64" />
      <Button variant="primary" icon={<Plus className="size-4" />} disabled={busy} onClick={create}>Create company</Button>
    </div>
  </div>;
}
