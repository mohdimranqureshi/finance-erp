import { useState } from 'react';
import { Button, Flex, Input, Select, Space, Typography } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import type { Company } from '../types';

export default function CompanyStrip({ companies, companyId, onSelect, onCreate, busy }: {
  companies: Company[]; companyId: number | ''; onSelect: (id: number | '') => void;
  onCreate: (name: string) => Promise<boolean>; busy: boolean;
}) {
  const [name, setName] = useState('');
  return <Flex justify="space-between" align="end" gap={16} wrap>
    <Space direction="vertical" size={4} style={{ minWidth: 280 }}>
      <Typography.Text type="secondary">Active company</Typography.Text>
      <Select<number | ''> style={{ width: '100%' }} value={companyId === '' ? undefined : companyId}
        placeholder="Select company" aria-label="Active company"
        onChange={value => onSelect(value ?? '')}
        options={companies.map(c => ({ value: c.id, label: `${c.name} · ${c.baseCurrency}` }))} />
    </Space>
    <Space.Compact>
      <Input value={name} onChange={e => setName(e.target.value)} placeholder="New company name"
        aria-label="New company name" onPressEnter={async () => { if (await onCreate(name)) setName(''); }} />
      <Button type="primary" icon={<PlusOutlined />} disabled={busy}
        onClick={async () => { if (await onCreate(name)) setName(''); }}>Create company</Button>
    </Space.Compact>
  </Flex>;
}
