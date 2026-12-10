import type { ReactNode } from 'react';
import { Alert as AntAlert } from 'antd';
import { ProCard, StatisticCard } from '@ant-design/pro-components';

export function Panel({ id, title, description, aside, children }: {
  id?: string; title: ReactNode; description?: ReactNode; aside?: ReactNode; children: ReactNode;
}) {
  return <ProCard id={id} title={title} subTitle={description} extra={aside} headerBordered
    style={{ marginBlockStart: 16 }}>
    {children}
  </ProCard>;
}

export function Alert({ kind = 'info', children }: { kind?: 'info' | 'error' | 'success'; children: ReactNode }) {
  return <AntAlert type={kind} showIcon message={children} style={{ marginBlockEnd: 14 }} />;
}

export function Stat({ label, value, note }: { label: string; value: ReactNode; note: ReactNode }) {
  return <StatisticCard statistic={{ title: label, value: value as string | number, description: note }} />;
}
