import { useQuery } from '@tanstack/react-query';
import { roleHas, TRADES, type Role } from '@msingi/shared';
import { Button } from '@msingi/ui';
import { UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { mySpringRole} from '../../../lib/api';
import { createWorker, fetchWorkers, setRate, type NewWorker, type Worker } from '../api/workers';
import { useScope } from '../../../lib/scope';
import { day, Dialog, ErrorNote, Field, inputCls, kes, Skeleton, StateBadge, Table, useAction } from '../../../lib/ui';
import { useCan } from '../../shell/components/nav';


/** Worker register. ID numbers, phones and rates show only for roles allowed to see them (the API decides). */
export function WorkersTab() {
  const can = useCan();
  const siteId = useScope((s) => s.siteId);
  const [params] = useSearchParams();
  const [q, setQ] = useState(() => params.get('q') ?? ''); // the search palette links here with ?q=
  const [dialog, setDialog] = useState<null | 'add' | { rate: Worker }>(null);
  const workers = useQuery({
    queryKey: ['workers', siteId, q],
    queryFn: () => fetchWorkers(siteId, q),
  });
  // Offer rates to roles that may read them, even before any worker has one (else nobody could set the first).
  const role = useQuery({ queryKey: ['my-role'], staleTime: Infinity, queryFn: mySpringRole });
  const seesRates = !!role.data && roleHas(role.data as Role, 'worker.rates.read');
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        <input aria-label="Search workers" placeholder="Search by name" className={`${inputCls} max-w-xs`} value={q} onChange={(e) => setQ(e.target.value)} />
        {can('worker.create') && <Button icon={<UserPlus size={16} />} onClick={() => setDialog('add')}>Register worker</Button>}
      </div>
      {workers.isPending ? <Skeleton /> : workers.error ? <ErrorNote error={workers.error} /> : (
        <Table<Worker>
          rows={workers.data}
          columns={[
            { key: 'name', label: 'Name', render: (w) => <b>{w.name}</b> },
            { key: 'trade', label: 'Trade', render: (w) => `${w.trade.replace('_', ' ')}${w.grade ? ` (${w.grade})` : ''}` },
            { key: 'workerType', label: 'Type' },
            { key: 'status', label: 'Status', render: (w) => <StateBadge state={w.status} /> },
            { key: 'nationalId', label: 'ID number', render: (w) => w.nationalId ?? '•••' },
            { key: 'phone', label: 'Phone', render: (w) => w.phone ?? '•••' },
            ...(seesRates ? [{ key: 'dailyRateKes', label: 'Daily rate', align: 'right' as const, render: (w: Worker) => <button type="button" className="underline" onClick={() => setDialog({ rate: w })}>{w.dailyRateKes === null ? 'Set rate' : kes(w.dailyRateKes)}</button> }] : []),
            { key: 'nextCertExpiry', label: 'Next cert expiry', render: (w) => day(w.nextCertExpiry) },
          ]}
        />
      )}
      {dialog === 'add' && <AddWorker siteId={siteId} onClose={() => setDialog(null)} />}
      {dialog && typeof dialog === 'object' && <SetRate w={dialog.rate} onClose={() => setDialog(null)} />}
    </div>
  );
}

function AddWorker({ siteId, onClose }: { siteId: string | null; onClose: () => void }) {
  const add = useAction((body: NewWorker) => createWorker(body), [['workers']]);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await add.mutateAsync({
      name: String(f.get('name')), nationalId: String(f.get('nationalId')), phone: String(f.get('phone') ?? '') || undefined, mpesaPhone: String(f.get('mpesaPhone') ?? '') || undefined,
      trade: String(f.get('trade')), grade: String(f.get('grade') ?? '') || undefined, workerType: String(f.get('workerType')), consent: f.get('consent') === 'on', inductSiteId: siteId ?? undefined,
    });
    onClose();
  };
  return (
    <Dialog open onClose={onClose} title="Register worker">
      <form onSubmit={(e) => void submit(e)} className="grid grid-cols-2 gap-3">
        <Field label="Full name"><input name="name" required className={inputCls} /></Field>
        <Field label="National ID"><input name="nationalId" required className={inputCls} /></Field>
        <Field label="Phone"><input name="phone" placeholder="07…" className={inputCls} /></Field>
        <Field label="M-Pesa phone" hint="If different"><input name="mpesaPhone" className={inputCls} /></Field>
        <Field label="Trade">
          <select name="trade" className={inputCls}>{TRADES.map((t) => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}</select>
        </Field>
        <Field label="Grade"><select name="grade" className={inputCls}><option value="">—</option><option>A</option><option>B</option><option>C</option></select></Field>
        <Field label="Type"><select name="workerType" className={inputCls}><option value="casual">Casual</option><option value="permanent">Permanent</option><option value="subcontractor">Subcontractor</option></select></Field>
        <label className="col-span-2 flex items-start gap-2 text-sm">
          <input type="checkbox" name="consent" className="mt-1" required />
          The worker agrees to MSINGI storing their ID and phone, and to receive pay SMS.
        </label>
        <div className="col-span-2"><ErrorNote error={add.error} /></div>
        <Button type="submit" loading={add.isPending}>Save and induct on this site</Button>
      </form>
    </Dialog>
  );
}

function SetRate({ w, onClose }: { w: Worker; onClose: () => void }) {
  const save = useAction((body: Parameters<typeof setRate>[1]) => setRate(w.id, body), [['workers']]);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await save.mutateAsync({ dailyRateKes: Number(f.get('rate')), overtimeHourlyKes: Number(f.get('ot') || 0) });
    onClose();
  };
  return (
    <Dialog open onClose={onClose} title={`New rate for ${w.name}`}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <p className="text-sm text-fg-muted">The new rate applies to wage sheets generated from now on.</p>
        <Field label="Daily rate (KES)"><input name="rate" type="number" min={0} required defaultValue={w.dailyRateKes ?? ''} className={inputCls} /></Field>
        <Field label="Overtime per hour (KES)"><input name="ot" type="number" min={0} className={inputCls} /></Field>
        <ErrorNote error={save.error} />
        <Button type="submit" loading={save.isPending}>Save rate</Button>
      </form>
    </Dialog>
  );
}
