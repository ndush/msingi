import { useState } from 'react';
import { ScopePicker } from '../../../lib/scope';
import { PageHeader, Tabs } from '../../../lib/ui';
import { WagesTab } from './WagesTab';
import { WorkersTab } from './WorkersPage';

export function LabourPage() {
  const [tab, setTab] = useState<'workers' | 'wages'>('workers');
  return (
    <div>
      <PageHeader title="Labour" subtitle="Worker register and wage sheets" actions={<ScopePicker withSite />} />
      <Tabs tabs={[['workers', 'Workers'], ['wages', 'Wage sheets']]} value={tab} onChange={setTab} />
      {tab === 'workers' ? <WorkersTab /> : <WagesTab />}
    </div>
  );
}
