import { fromSpringUser } from '@msingi/shared';
import { Button } from '@msingi/ui';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, post } from '../../../lib/api';
import { Dialog, Empty, ErrorNote, Field, inputCls, num, Skeleton, Table, useAction } from '../../../lib/ui';
import { useCan } from '../../shell/components/nav';

export interface Material { id: string; code: string; name: string; unit: string; category: string; reorderLevel: number | null }

/** Spring's MaterialView calls the unit `uom`. */
export const useMaterials = () =>
  useQuery({
    queryKey: ['materials'],
    staleTime: 60_000,
    queryFn: async (): Promise<Material[]> =>
      (await api<{ id: string; code: string; name: string; uom?: string; category?: string; reorderLevel?: number | null }[]>('/materials')).map((m) => ({
        id: m.id, code: m.code, name: m.name, unit: m.uom ?? '', category: (m.category ?? '').toLowerCase(), reorderLevel: m.reorderLevel ?? null,
      })),
  });

const CATEGORIES = ['CEMENT', 'AGGREGATES', 'STEEL', 'BLOCKS', 'TIMBER', 'ROOFING', 'PLUMBING', 'ELECTRICAL', 'FINISHES', 'OTHER'];
const UNITS = ['bag', 'tonne', 'm3', 'm2', 'm', 'piece', 'kg', 'litre', 'roll', 'sheet'];
const form = (e: FormEvent<HTMLFormElement>) => Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string> & { name: string; code: string; uom: string };
const optionalNum = (v: string | undefined) => (v ? Number(v) : undefined);

/** The organisation's materials list: what every store, log and order picks from. */
export function MaterialsCatalogue() {
  const can = useCan();
  const q = useMaterials();
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-3">
      {can('materials.manage') && <Button variant="secondary" icon={<Plus size={16} />} onClick={() => setAdding(true)}>Add material</Button>}
      {q.isPending ? <Skeleton /> : (
        <Table<Material>
          rows={q.data ?? []}
          empty={<Empty title="No materials yet." next="Add cement, sand, steel and the rest before stock can come in." />}
          columns={[
            { key: 'code', label: 'Code' },
            { key: 'name', label: 'Material', render: (m) => <b>{m.name}</b> },
            { key: 'category', label: 'Category' },
            { key: 'unit', label: 'Unit' },
            { key: 'reorderLevel', label: 'Reorder at', align: 'right', render: (m) => num(m.reorderLevel) },
          ]}
        />
      )}
      {adding && <NewMaterial onClose={() => setAdding(false)} />}
    </div>
  );
}

function NewMaterial({ onClose }: { onClose: () => void }) {
  const save = useAction((b: Record<string, unknown>) => post('/materials', b), [['materials']]);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = form(e);
    save.mutate({ code: v.code.trim().toUpperCase(), name: v.name.trim(), category: v.category, uom: v.uom.trim(), reorderLevel: optionalNum(v.reorderLevel), wastePct: optionalNum(v.wastePct) }, { onSuccess: onClose });
  };
  return (
    <Dialog open onClose={onClose} title="Add material">
      <form className="space-y-3" onSubmit={submit}>
        <div className="grid grid-cols-[8rem_1fr] gap-2">
          <Field label="Code" hint="Short and unique, e.g. CEM-50"><input name="code" required maxLength={40} className={inputCls} /></Field>
          <Field label="Name"><input name="name" required maxLength={200} className={inputCls} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Category"><select name="category" className={inputCls}>{CATEGORIES.map((c) => <option key={c} value={c}>{c.toLowerCase()}</option>)}</select></Field>
          <Field label="Unit">
            <input name="uom" required list="material-units" className={inputCls} />
            <datalist id="material-units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
          </Field>
          <Field label="Reorder at" hint="Warn when stock falls to this"><input name="reorderLevel" type="number" min={0} step="any" className={inputCls} /></Field>
          <Field label="Allowed waste %"><input name="wastePct" type="number" min={0} max={100} step="any" className={inputCls} /></Field>
        </div>
        <ErrorNote error={save.error} />
        <Button type="submit" loading={save.isPending}>Save material</Button>
      </form>
    </Dialog>
  );
}

/** A store on the site, optionally with its storekeeper. */
export function NewStore({ siteId, onClose }: { siteId: string; onClose: () => void }) {
  const keepers = useQuery({ queryKey: ['users'], queryFn: async () => (await api<Record<string, unknown>[]>('/users').catch(() => [])).map(fromSpringUser) });
  const save = useAction((b: Record<string, unknown>) => post(`/sites/${siteId}/stores`, b), [['stores', siteId]]);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = form(e);
    save.mutate({ name: v.name.trim(), ...(v.storekeeperId ? { storekeeperId: v.storekeeperId } : {}) }, { onSuccess: onClose });
  };
  return (
    <Dialog open onClose={onClose} title="New store">
      <form className="space-y-3" onSubmit={submit}>
        <Field label="Name"><input name="name" required maxLength={100} defaultValue="Main store" className={inputCls} /></Field>
        <Field label="Storekeeper">
          <select name="storekeeperId" className={inputCls}>
            <option value="">Not yet</option>
            {keepers.data?.filter((u) => u.role === 'storekeeper' && u.active).map((u) => <option key={u.id} value={u.id}>{u.name || u.phone}</option>)}
          </select>
        </Field>
        <ErrorNote error={save.error} />
        <Button type="submit" loading={save.isPending}>Create store</Button>
      </form>
    </Dialog>
  );
}

/** Stock that arrives without a purchase order (opening stock, a cash purchase). Orders come in through their delivery. */
export function ReceiveStock({ storeId, onClose }: { storeId: string; onClose: () => void }) {
  const materials = useMaterials();
  // One key per dialog: a double click or a retry after a dropped connection books the stock once.
  const [key] = useState(() => crypto.randomUUID());
  const save = useAction((b: Record<string, unknown>) => api(`/stores/${storeId}/receipts`, { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify(b) }), [['balances', storeId], ['ledger', storeId]]);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = form(e);
    save.mutate({ materialId: v.materialId, qty: Number(v.qty), ...(v.unitCostKes ? { unitCostKes: Math.round(Number(v.unitCostKes)) } : {}) }, { onSuccess: onClose });
  };
  return (
    <Dialog open onClose={onClose} title="Receive stock">
      <form className="space-y-3" onSubmit={submit}>
        <p className="text-sm text-fg-muted">For opening stock or a cash purchase. Stock on a purchase order comes in with its delivery.</p>
        <Field label="Material"><MaterialSelect name="materialId" materials={materials.data} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Quantity"><input name="qty" type="number" min={0} step="any" required className={inputCls} /></Field>
          <Field label="Unit cost (KES)"><input name="unitCostKes" type="number" min={0} className={inputCls} /></Field>
        </div>
        <ErrorNote error={save.error} />
        <Button type="submit" loading={save.isPending}>Receive</Button>
      </form>
    </Dialog>
  );
}

/** A site asks for materials; the project manager approves it and turns it into an order. */
export function NewRequisition({ siteId, onClose }: { siteId: string; onClose: () => void }) {
  const materials = useMaterials();
  const [rows, setRows] = useState([crypto.randomUUID()]);
  const save = useAction((b: Record<string, unknown>) => post('/requisitions', b), [['requisitions']]);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const lines = rows.map((r) => ({ materialId: String(f.get(`m-${r}`)), qty: Number(f.get(`q-${r}`)) })).filter((l) => l.materialId && l.qty > 0);
    const notes = String(f.get('notes') ?? '').trim();
    save.mutate({ siteId, lines, ...(notes ? { notes } : {}) }, { onSuccess: onClose });
  };
  return (
    <Dialog open onClose={onClose} title="New requisition">
      <form className="space-y-3" onSubmit={submit}>
        {rows.map((r, i) => (
          <div key={r} className="grid grid-cols-[1fr_7rem_2.5rem] items-end gap-2">
            <Field label={i === 0 ? 'Material' : ''}><MaterialSelect name={`m-${r}`} materials={materials.data} /></Field>
            <Field label={i === 0 ? 'Quantity' : ''}><input name={`q-${r}`} type="number" min={0} step="any" required className={inputCls} /></Field>
            {rows.length > 1 && <Button type="button" variant="ghost" aria-label="Remove line" icon={<Trash2 size={16} />} onClick={() => setRows(rows.filter((x) => x !== r))} />}
          </div>
        ))}
        <Button type="button" variant="ghost" icon={<Plus size={16} />} onClick={() => setRows([...rows, crypto.randomUUID()])}>Another material</Button>
        <Field label="Notes (optional)"><input name="notes" maxLength={500} className={inputCls} /></Field>
        <ErrorNote error={save.error} />
        <Button type="submit" loading={save.isPending}>Send for approval</Button>
      </form>
    </Dialog>
  );
}

function MaterialSelect({ name, materials }: { name: string; materials: Material[] | undefined }) {
  return (
    <select name={name} required className={inputCls}>
      <option value="">Choose…</option>
      {materials?.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.unit})</option>)}
    </select>
  );
}
