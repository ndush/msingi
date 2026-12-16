import { Button } from '@msingi/ui';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, post } from '../../../lib/api';
import { Dialog, Empty, ErrorNote, Field, inputCls, kes, Table, useAction } from '../../../lib/ui';
import { useCan } from '../../shell/components/nav';

interface Equipment { id: string; name: string; equipmentType: string; ownership: string; dailyHireRateKes: number | null; operatorName: string | null; status: string }

const EQUIPMENT_TYPES = ['MIXER', 'EXCAVATOR', 'COMPACTOR', 'VIBRATOR', 'GENERATOR', 'PUMP', 'SCAFFOLD', 'TRUCK', 'OTHER'];

/** The site's machines and plant: what the daily log records hours against. */
export function EquipmentDialog({ siteId, siteName, onClose }: { siteId: string; siteName: string; onClose: () => void }) {
  const can = useCan();
  const q = useQuery({ queryKey: ['equipment', siteId], queryFn: () => api<Equipment[]>(`/sites/${siteId}/equipment`) });
  const save = useAction((b: Record<string, unknown>) => post(`/sites/${siteId}/equipment`, b), [['equipment', siteId]]);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    const v = Object.fromEntries(new FormData(el)) as Record<string, string>;
    save.mutate(
      { name: String(v.name).trim(), equipmentType: v.equipmentType, ownership: v.ownership, ...(v.rate ? { dailyHireRateKes: Math.round(Number(v.rate)) } : {}), ...(v.operator?.trim() ? { operatorName: v.operator.trim() } : {}) },
      { onSuccess: () => el.reset() },
    );
  };
  return (
    <Dialog open onClose={onClose} title={`Equipment on ${siteName}`}>
      <Table<Equipment>
        rows={q.data ?? []}
        empty={<Empty title="No equipment on this site yet." />}
        columns={[
          { key: 'name', label: 'Name', render: (x) => <b>{x.name}</b> },
          { key: 'equipmentType', label: 'Type', render: (x) => x.equipmentType.toLowerCase() },
          { key: 'ownership', label: 'Owned / hired', render: (x) => x.ownership.toLowerCase() },
          { key: 'dailyHireRateKes', label: 'Hire / day', align: 'right', render: (x) => (x.dailyHireRateKes ? kes(x.dailyHireRateKes) : '—') },
        ]}
      />
      {can('equipment.manage') && <form className="mt-4 space-y-2 border-t border-line pt-3" onSubmit={submit}>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Name"><input name="name" required maxLength={100} placeholder="Mixer 1" className={inputCls} /></Field>
          <Field label="Type"><select name="equipmentType" className={inputCls}>{EQUIPMENT_TYPES.map((t) => <option key={t} value={t}>{t.toLowerCase()}</option>)}</select></Field>
          <Field label="Owned or hired"><select name="ownership" className={inputCls}><option value="HIRED">hired</option><option value="OWNED">owned</option></select></Field>
          <Field label="Hire rate per day (KES)"><input name="rate" type="number" min={0} className={inputCls} /></Field>
          <Field label="Operator (optional)"><input name="operator" maxLength={120} className={inputCls} /></Field>
        </div>
        <ErrorNote error={save.error} />
        <Button type="submit" loading={save.isPending}>Add equipment</Button>
      </form>}
    </Dialog>
  );
}

interface Step { key: string; code: string; name: string; phase: string; trade: string; days: number; weight: number; method: 'STEPS' | 'QUANTITY'; qty: string; uom: string; weather: boolean; inspect: boolean }
const step = (n: number, prev?: Step): Step => ({ key: crypto.randomUUID(), code: `A${n}`, name: '', phase: prev?.phase ?? '', trade: '', days: 3, weight: 1, method: 'STEPS', qty: '', uom: '', weather: false, inspect: false });

/** A unit type: the house (or flat) and the activities every unit of it goes through, in order. Each step depends on the one above.
 *  ponytail: no material norms per step yet (TemplateMaterial); add them here when plan-vs-actual usage is wanted. */
export function NewUnitType({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [steps, setSteps] = useState<Step[]>([step(1)]);
  const set = (key: string, patch: Partial<Step>) => setSteps((all) => all.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  const save = useAction((b: Record<string, unknown>) => post('/unit-types', b), [['unit-types']]);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const activities = steps.map((s, i) => ({
      code: s.code.trim(), name: s.name.trim(), durationDays: s.days, weight: s.weight, progressMethod: s.method,
      ...(s.phase.trim() ? { phase: s.phase.trim() } : {}), ...(s.trade.trim() ? { trade: s.trade.trim().toLowerCase() } : {}),
      ...(s.method === 'QUANTITY' && s.qty ? { qty: Number(s.qty), uom: s.uom.trim() } : {}),
      weatherSensitive: s.weather, requiresInspection: s.inspect,
      ...(i > 0 ? { dependsOn: steps[i - 1]?.code.trim() } : {}),
    }));
    save.mutate({ name: name.trim(), template: { activities } }, { onSuccess: onClose });
  };
  const small = `${inputCls} min-w-0`;
  return (
    <Dialog open onClose={onClose} title="New unit type">
      <form className="space-y-3" onSubmit={submit}>
        <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} placeholder="2-bedroom house" className={inputCls} /></Field>
        <p className="text-sm text-fg-muted">The work every unit goes through, first to last. Each step starts when the one above ends.</p>
        <ol className="space-y-3">
          {steps.map((s, i) => (
            <li key={s.key} className="rounded-md border border-line p-2">
              <div className="grid grid-cols-[4.5rem_1fr_2.5rem] items-end gap-2">
                <Field label="Code"><input value={s.code} onChange={(e) => set(s.key, { code: e.target.value })} required maxLength={40} className={small} /></Field>
                <Field label={`Step ${i + 1}`}><input value={s.name} onChange={(e) => set(s.key, { name: e.target.value })} required maxLength={200} placeholder="Foundation concrete" className={small} /></Field>
                {steps.length > 1 && <Button type="button" variant="ghost" aria-label={`Remove step ${i + 1}`} icon={<Trash2 size={16} />} onClick={() => setSteps(steps.filter((x) => x.key !== s.key))} />}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Field label="Phase"><input value={s.phase} onChange={(e) => set(s.key, { phase: e.target.value })} maxLength={100} placeholder="Substructure" className={small} /></Field>
                <Field label="Trade"><input value={s.trade} onChange={(e) => set(s.key, { trade: e.target.value })} placeholder="mason" className={small} /></Field>
                <Field label="Days"><input type="number" min={1} value={s.days} onChange={(e) => set(s.key, { days: Number(e.target.value) })} required className={small} /></Field>
                <Field label="Weight" hint="Share of the unit's progress"><input type="number" min={0.1} step="any" value={s.weight} onChange={(e) => set(s.key, { weight: Number(e.target.value) })} required className={small} /></Field>
                <div className="col-span-2"><Field label="Progress by">
                  <select value={s.method} onChange={(e) => set(s.key, { method: e.target.value as Step['method'] })} className={small}>
                    <option value="STEPS">0/25/50/75/100%</option>
                    <option value="QUANTITY">quantity</option>
                  </select>
                </Field></div>
                {s.method === 'QUANTITY' && (
                  <>
                    <Field label="Quantity"><input type="number" min={0} step="any" value={s.qty} onChange={(e) => set(s.key, { qty: e.target.value })} required className={small} /></Field>
                    <Field label="Unit"><input value={s.uom} onChange={(e) => set(s.key, { uom: e.target.value })} required placeholder="m3" className={small} /></Field>
                  </>
                )}
              </div>
              <div className="mt-2 flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2"><input type="checkbox" checked={s.weather} onChange={(e) => set(s.key, { weather: e.target.checked })} /> Stops in rain</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={s.inspect} onChange={(e) => set(s.key, { inspect: e.target.checked })} /> Needs inspection</label>
              </div>
            </li>
          ))}
        </ol>
        <Button type="button" variant="ghost" icon={<Plus size={16} />} onClick={() => setSteps([...steps, step(steps.length + 1, steps.at(-1))])}>Add step</Button>
        <ErrorNote error={save.error} />
        <Button type="submit" loading={save.isPending}>Save unit type</Button>
      </form>
    </Dialog>
  );
}
