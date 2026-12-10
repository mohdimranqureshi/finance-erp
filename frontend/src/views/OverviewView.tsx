import { Col, Row } from 'antd';
import { money } from '../api';
import { Stat } from '../ui';
import IndiaModule from '../IndiaModule';
import IndiaOps from '../IndiaOps';
import type { Account, Journal } from '../types';

export default function OverviewView({ companyId, accounts, journals, debits, credits, reload }: {
  companyId: number | ''; accounts: Account[]; journals: Journal[];
  debits: number; credits: number; reload: () => Promise<void>;
}) {
  const posted = journals.filter(j => j.status === 'POSTED').length;
  return <>
    <Row gutter={[16, 16]}>
      <Col xs={24} sm={12} xl={6}><Stat label="Chart of accounts" value={accounts.length} note="Configured accounts" /></Col>
      <Col xs={24} sm={12} xl={6}><Stat label="Journal entries" value={journals.length} note={`${posted} posted`} /></Col>
      <Col xs={24} sm={12} xl={6}><Stat label="Debits posted" value={money(debits)} note="Calendar year to date" /></Col>
      <Col xs={24} sm={12} xl={6}><Stat label="Credits posted" value={money(credits)} note="Calendar year to date" /></Col>
    </Row>

    {companyId !== '' && <>
      <IndiaModule companyId={Number(companyId)} accounts={accounts} onLedgerChanged={reload} />
      <IndiaOps companyId={Number(companyId)} accounts={accounts} onLedgerChanged={reload} />
    </>}
  </>;
}
