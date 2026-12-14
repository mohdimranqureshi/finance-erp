import { ArrowDownToLine, ArrowUpFromLine, BookOpen, ListTree } from 'lucide-react';
import { money } from '../api';
import { Stat } from '../components/ui';
import IndiaModule from '../IndiaModule';
import IndiaOps from '../IndiaOps';
import type { Account, Journal } from '../types';

export default function OverviewView({ companyId, accounts, journals, debits, credits, reload }: {
  companyId: number | ''; accounts: Account[]; journals: Journal[];
  debits: number; credits: number; reload: () => Promise<void>;
}) {
  const posted = journals.filter(j => j.status === 'POSTED').length;
  return <>
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Stat icon={<ListTree />} label="Chart of accounts" value={accounts.length} note="Configured accounts" />
      <Stat icon={<BookOpen />} label="Journal entries" value={journals.length} note={`${posted} posted`} />
      <Stat icon={<ArrowDownToLine />} label="Debits posted" value={money(debits)} note="Calendar year to date" />
      <Stat icon={<ArrowUpFromLine />} label="Credits posted" value={money(credits)} note="Calendar year to date" />
    </div>

    {companyId !== '' && <>
      <IndiaModule companyId={Number(companyId)} accounts={accounts} onLedgerChanged={reload} />
      <IndiaOps companyId={Number(companyId)} accounts={accounts} onLedgerChanged={reload} />
    </>}
  </>;
}
