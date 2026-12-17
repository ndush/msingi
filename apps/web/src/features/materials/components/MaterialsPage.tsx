import { useQuery } from '@tanstack/react-query';
import { Button } from '@msingi/ui';
import { PackagePlus, Plus, Warehouse } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fromSpringUser, fromSpringWriteOff } from '@msingi/shared';
import { api, post } from '../../../lib/api';
import { ScopePicker, useScope, useSites } from '../../../lib/scope';
import { MaterialsCatalogue, NewRequisition, NewStore, ReceiveStock, useMaterials } from './MaterialSetup';
import {
  day,
  Dialog,
  Empty,
  ErrorNote,
  Field,
  inputCls,
  kes,
  num,
  PageHeader,
  Skeleton,
  StateBadge,
  Table,
  Tabs,
  useAction,
} from '../../../lib/ui';
import { useCan } from '../../shell/components/nav';

interface Store {
  id: string;
  name: string;
  siteId: string;
}
interface Balance {
  materialId: string;
  code: string;
  name: string;
  unit: string;
  balance: number;
  reorderLevel: number | null;
  daysLeft: number | null;
  low: boolean;
}
type Row = Record<string, unknown>;
interface Line {
  materialId: string;
  name: string;
  unit: string;
  qty: number;
}
interface Requisition {
  id: string;
  siteId: string;
  siteName: string;
  status: string;
  requestedByName: string;
  createdAt: string;
  lines: Line[];
}
interface Order {
  id: string;
  siteId: string;
  siteName: string;
  supplierName: string;
  status: string;
  ownerMustApprove: boolean;
  totalKes: number;
  createdAt: string;
  lines: (Line & { unitPriceKes: number; received: number })[];
}
type WriteOff = ReturnType<typeof fromSpringWriteOff>;

const lower = (v: unknown) => String(v ?? '').toLowerCase();
const lines = (rows: unknown): Line[] =>
  ((rows as Row[] | undefined) ?? []).map((l) => ({
    materialId: String(l.materialId),
    name: String(l.name ?? '—'),
    unit: String(l.uom ?? ''),
    qty: Number(l.qty ?? 0),
  }));

/** Names for ids: people, the chosen project's sites, suppliers. A list the role may not read leaves "—". */
function useNames() {
  const projectId = useScope((s) => s.projectId);
  const users = useQuery({
    queryKey: ['users'],
    queryFn: async () => (await api<Row[]>('/users').catch(() => [])).map(fromSpringUser),
  });
  const sites = useSites(projectId);
  const suppliers = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => api<{ id: string; name: string }[]>('/suppliers').catch(() => []),
  });
  return {
    user: (id: unknown) => users.data?.find((u) => u.id === id)?.name ?? '—',
    site: (id: unknown) => sites.data?.find((st) => st.id === id)?.name ?? '',
    supplier: (id: unknown) => suppliers.data?.find((x) => x.id === id)?.name ?? '—',
    suppliers: suppliers.data ?? [],
    users: new Map((users.data ?? []).map((u) => [u.id, u.name])),
  };
}

type Tab = 'stores' | 'requisitions' | 'orders' | 'write-offs' | 'catalogue';

export function MaterialsPage() {
  const [params] = useSearchParams();
  const [tab, setTab] = useState<Tab>(params.get('status') === 'awaiting_owner' ? 'orders' : 'stores');
  return (
    <div>
      <PageHeader
        title="Materials"
        subtitle="Stock is the sum of movements: deliveries in, issues out, counts and write-offs"
        actions={<ScopePicker withSite />}
      />
      <Tabs<Tab>
        tabs={[
          ['stores', 'Stores'],
          ['requisitions', 'Requisitions'],
          ['orders', 'Purchase orders'],
          ['write-offs', 'Write-offs'],
          ['catalogue', 'Materials list'],
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'stores' && <StoresTab />}
      {tab === 'requisitions' && <RequisitionsTab />}
      {tab === 'orders' && <OrdersTab />}
      {tab === 'write-offs' && <WriteOffsTab />}
      {tab === 'catalogue' && <MaterialsCatalogue />}
    </div>
  );
}

type Movement = {
  id: string;
  createdAt: string;
  type: string;
  qty: number;
  runningBalance: number;
  activityName: string | null;
  userName: string | null;
  note: string | null;
};

const fetchStores = (siteId: string): Promise<Store[]> => api<Store[]>(`/sites/${siteId}/stores`);

/** Spring's Balance → ours. Spring has no usage forecast, so "days left" shows a dash. */
async function fetchBalances(storeId: string): Promise<Balance[]> {
  const rows = await api<
    {
      materialId: string;
      code?: string;
      name?: string;
      uom?: string;
      qtyOnHand?: number;
      reorderLevel?: number | null;
      belowReorder?: boolean;
    }[]
  >(`/stores/${storeId}/balance`);
  return rows.map((r) => ({
    materialId: r.materialId,
    code: r.code ?? '',
    name: r.name ?? '—',
    unit: r.uom ?? '',
    balance: r.qtyOnHand ?? 0,
    reorderLevel: r.reorderLevel ?? null,
    daysLeft: null,
    low: !!r.belowReorder,
  }));
}

/** Spring sends movements without a running balance: it is summed here from the rows, oldest first.
 *  Spring signs qty (issues and write-offs negative; checked on the live server 16 December 2026). */
async function fetchLedger(storeId: string, materialId: string): Promise<Movement[]> {
  const rows = await api<
    { id: string; createdAt: string; movementType: string; qty: number; receivedByName?: string | null }[]
  >(`/stores/${storeId}/ledger?materialId=${materialId}`);
  let running = 0;
  return [...rows]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((m) => {
      running += Number(m.qty);
      return {
        id: m.id,
        createdAt: m.createdAt,
        type: m.movementType.toLowerCase(),
        qty: Number(m.qty),
        runningBalance: running,
        activityName: null,
        userName: m.receivedByName ?? null,
        note: null,
      };
    })
    .reverse();
}

function StoresTab() {
  const can = useCan();
  const siteId = useScope((s) => s.siteId);
  const stores = useQuery({
    queryKey: ['stores', siteId],
    enabled: !!siteId,
    queryFn: () => fetchStores(siteId ?? ''),
  });
  const [storeId, setStoreId] = useState<string | null>(null);
  const current = storeId ?? stores.data?.[0]?.id ?? null;
  const balances = useQuery({
    queryKey: ['balances', current],
    enabled: !!current,
    queryFn: () => fetchBalances(current ?? ''),
  });
  const [ledgerFor, setLedgerFor] = useState<Balance | null>(null);
  const [dialog, setDialog] = useState<null | 'store' | 'receive'>(null);
  if (!siteId) return <Empty title="Choose a site to see its stores." />;
  const newStore = can('materials.manage') && (
    <Button variant="secondary" icon={<Warehouse size={16} />} onClick={() => setDialog('store')}>
      New store
    </Button>
  );
  return (
    <div className="space-y-3">
      {stores.data?.length === 0 ? (
        <Empty title="This site has no store yet." next={newStore} />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Store"
            className={`${inputCls} max-w-xs`}
            value={current ?? ''}
            onChange={(e) => setStoreId(e.target.value)}
          >
            {stores.data?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {current && can('materials.manage', 'delivery.record') && (
            <Button variant="secondary" icon={<PackagePlus size={16} />} onClick={() => setDialog('receive')}>
              Receive stock
            </Button>
          )}
          {newStore}
        </div>
      )}
      {dialog === 'store' && <NewStore siteId={siteId} onClose={() => setDialog(null)} />}
      {dialog === 'receive' && current && <ReceiveStock storeId={current} onClose={() => setDialog(null)} />}
      {/* isLoading, not isPending: with no store chosen the query is off and would show a skeleton forever. */}
      {!current ? null : balances.isLoading ? (
        <Skeleton />
      ) : (
        <Table<Balance>
          rows={balances.data ?? []}
          rowKey={(b) => b.materialId}
          onRowClick={setLedgerFor}
          columns={[
            {
              key: 'name',
              label: 'Material',
              render: (b) => (
                <>
                  <b>{b.name}</b> <span className="text-fg-muted">{b.code}</span>
                </>
              ),
            },
            {
              key: 'balance',
              label: 'In store',
              align: 'right',
              render: (b) => (
                <span className={b.low ? 'font-bold text-danger-text' : ''}>
                  {num(b.balance, 2)} {b.unit}
                </span>
              ),
              sortValue: (b) => b.balance,
            },
            { key: 'reorderLevel', label: 'Reorder at', align: 'right', render: (b) => num(b.reorderLevel) },
            {
              key: 'daysLeft',
              label: 'Days left',
              align: 'right',
              render: (b) => (b.daysLeft === null ? '—' : num(b.daysLeft, 0)),
              sortValue: (b) => b.daysLeft ?? 9999,
            },
          ]}
        />
      )}
      {ledgerFor && current && <Ledger storeId={current} b={ledgerFor} onClose={() => setLedgerFor(null)} />}
    </div>
  );
}

function Ledger({ storeId, b, onClose }: { storeId: string; b: Balance; onClose: () => void }) {
  const q = useQuery({
    queryKey: ['ledger', storeId, b.materialId],
    queryFn: () => fetchLedger(storeId, b.materialId),
  });
  return (
    <Dialog open onClose={onClose} title={`${b.name}: every movement`}>
      <div className="max-h-[60vh] overflow-y-auto text-sm">
        {q.data?.map((m) => (
          <div key={m.id} className="flex justify-between border-b border-line/50 py-1">
            <span>
              {day(m.createdAt)} · {m.type.replace('_', ' ')}
              {m.activityName ? ` · ${m.activityName}` : ''}
              {m.note ? ` · ${m.note}` : ''}
            </span>
            <span className="tabular">
              {m.qty > 0 ? '+' : ''}
              {num(m.qty, 2)} → {num(m.runningBalance, 2)}
            </span>
          </div>
        ))}
      </div>
    </Dialog>
  );
}

function RequisitionsTab() {
  const can = useCan();
  const siteId = useScope((s) => s.siteId);
  const names = useNames();
  const q = useQuery({
    queryKey: ['requisitions', siteId],
    queryFn: () =>
      api<{ requisition: Row; lines: Row[] }[]>(`/requisitions${siteId ? `?siteId=${siteId}` : ''}`),
  });
  const rows: Requisition[] = (q.data ?? []).map(({ requisition: r, lines: l }) => ({
    id: String(r.id),
    siteId: String(r.siteId),
    siteName: names.site(r.siteId),
    status: lower(r.status),
    requestedByName: names.user(r.requestedBy),
    createdAt: String(r.requestedAt ?? ''),
    lines: lines(l),
  }));
  const decide = useAction(
    ({ id, approve }: { id: string; approve: boolean }) =>
      post(`/requisitions/${id}/decide`, { decision: approve ? 'APPROVED' : 'REJECTED' }),
    [['requisitions']],
  );
  const [ordering, setOrdering] = useState<Requisition | null>(null);
  const [asking, setAsking] = useState(false);
  return (
    <div>
      {siteId ? (
        can('requisition.create', 'requisition.approve') && (
          <Button
            className="mb-3"
            variant="secondary"
            icon={<Plus size={16} />}
            onClick={() => setAsking(true)}
          >
            New requisition
          </Button>
        )
      ) : (
        <p className="mb-3 text-sm text-fg-muted">Choose a site to raise a requisition.</p>
      )}
      {asking && siteId && <NewRequisition siteId={siteId} onClose={() => setAsking(false)} />}
      <ErrorNote error={decide.error} />
      {q.isPending ? (
        <Skeleton />
      ) : (
        <Table<Requisition>
          rows={rows}
          columns={[
            { key: 'createdAt', label: 'Raised', render: (r) => day(r.createdAt) },
            { key: 'siteName', label: 'Site' },
            { key: 'requestedByName', label: 'By' },
            {
              key: 'lines',
              label: 'Materials',
              render: (r) =>
                r.lines.map((l) => (
                  <div key={l.materialId}>
                    {l.name}: <b className="tabular">{num(l.qty)}</b> {l.unit}
                  </div>
                )),
            },
            { key: 'status', label: 'Status', render: (r) => <StateBadge state={r.status} /> },
            {
              key: 'act',
              label: '',
              render: (r) =>
                !['approved', 'rejected', 'ordered', 'closed', 'cancelled'].includes(r.status) ? (
                  can('requisition.approve') && (
                    <span className="flex gap-1">
                      <Button onClick={() => decide.mutate({ id: r.id, approve: true })}>Approve</Button>
                      <Button variant="ghost" onClick={() => decide.mutate({ id: r.id, approve: false })}>
                        Reject
                      </Button>
                    </span>
                  )
                ) : r.status === 'approved' && can('po.create') ? (
                  <Button variant="secondary" onClick={() => setOrdering(r)}>
                    Create order
                  </Button>
                ) : null,
            },
          ]}
        />
      )}
      {ordering && <NewOrder req={ordering} onClose={() => setOrdering(null)} />}
    </div>
  );
}

function NewOrder({ req, onClose }: { req: Requisition; onClose: () => void }) {
  const { suppliers } = useNames();
  const create = useAction(
    (b: Record<string, unknown>) => post<{ needsOwnerApproval?: boolean }>('/purchase-orders', b),
    [['requisitions'], ['orders']],
  );
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await create.mutateAsync({
      requisitionId: req.id,
      supplierId: f.get('supplierId'),
      siteId: req.siteId,
      lines: req.lines.map((l) => ({
        materialId: l.materialId,
        qty: Number(f.get(`qty-${l.materialId}`)),
        unitPriceKes: Math.round(Number(f.get(`price-${l.materialId}`))),
      })),
    });
  };
  return (
    <Dialog open onClose={onClose} title="Purchase order">
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        {suppliers.length === 0 && (
          <p className="text-sm text-warn-text">No suppliers yet. Add one under Purchase orders first.</p>
        )}
        <Field label="Supplier">
          <select name="supplierId" required className={inputCls}>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        {req.lines.map((l) => (
          <div key={l.materialId} className="grid grid-cols-2 gap-2">
            <Field label={`${l.name} (${l.unit})`}>
              <input
                name={`qty-${l.materialId}`}
                type="number"
                step="any"
                defaultValue={l.qty}
                className={inputCls}
              />
            </Field>
            <Field label="Unit price (KES)">
              <input name={`price-${l.materialId}`} type="number" min={1} required className={inputCls} />
            </Field>
          </div>
        ))}
        <ErrorNote error={create.error} />
        {create.data ? (
          <div role="status" className="text-sm">
            Order {create.data.needsOwnerApproval ? 'is waiting for the owner (above your limit)' : 'is open'}
            .
            <Button className="mt-2" variant="secondary" onClick={onClose}>
              Done
            </Button>
          </div>
        ) : (
          <Button type="submit" loading={create.isPending}>
            Create order
          </Button>
        )}
      </form>
    </Dialog>
  );
}

function OrdersTab() {
  const can = useCan();
  const siteId = useScope((s) => s.siteId);
  const names = useNames();
  const q = useQuery({
    queryKey: ['orders', siteId],
    queryFn: () =>
      api<{ order: Row; needsOwnerApproval?: boolean; lines: Row[] }[]>(
        `/purchase-orders${siteId ? `?siteId=${siteId}` : ''}`,
      ),
  });
  const rows: Order[] = (q.data ?? []).map(({ order: o, needsOwnerApproval, lines: l }) => ({
    id: String(o.id),
    siteId: String(o.siteId),
    siteName: names.site(o.siteId),
    supplierName: names.supplier(o.supplierId),
    status: lower(o.status),
    ownerMustApprove: !!needsOwnerApproval && !o.approvedBy,
    totalKes: Number(o.totalKes ?? 0),
    createdAt: String(o.createdAt ?? ''),
    lines: (l ?? []).map((x) => ({
      ...(lines([x])[0] as Line),
      unitPriceKes: Number(x.unitPriceKes ?? 0),
      received: Number(x.qtyReceived ?? 0),
    })),
  }));
  const approve = useAction(
    (id: string) => post(`/purchase-orders/${id}/owner-approve`, {}),
    [['orders'], ['portfolio']],
  );
  const [receiving, setReceiving] = useState<Order | null>(null);
  const [addingSupplier, setAddingSupplier] = useState(false);
  return (
    <div>
      {can('suppliers.manage') && (
        <Button className="mb-3" variant="secondary" onClick={() => setAddingSupplier(true)}>
          Add supplier
        </Button>
      )}
      <ErrorNote error={approve.error ?? q.error} />
      {q.isPending ? (
        <Skeleton />
      ) : (
        <Table<Order>
          rows={rows}
          empty={
            <Empty
              title="No purchase orders yet."
              next="Approve a requisition, then create an order from it."
            />
          }
          columns={[
            { key: 'createdAt', label: 'Date', render: (o) => day(o.createdAt) },
            { key: 'supplierName', label: 'Supplier' },
            { key: 'siteName', label: 'Site' },
            {
              key: 'lines',
              label: 'Lines',
              render: (o) =>
                o.lines.map((l) => (
                  <div key={l.materialId}>
                    {l.name}: {num(l.received)}/{num(l.qty)} {l.unit} @ {kes(l.unitPriceKes)}
                  </div>
                )),
            },
            { key: 'totalKes', label: 'Total', align: 'right', render: (o) => kes(o.totalKes) },
            {
              key: 'status',
              label: 'Status',
              render: (o) => <StateBadge state={o.ownerMustApprove ? 'awaiting_owner' : o.status} />,
            },
            {
              key: 'act',
              label: '',
              render: (o) =>
                o.ownerMustApprove ? (
                  can('org.update') && <Button onClick={() => approve.mutate(o.id)}>Approve order</Button>
                ) : o.lines.some((l) => l.received < l.qty) &&
                  !['cancelled', 'closed'].includes(o.status) &&
                  can('delivery.record', 'materials.manage') ? (
                  <Button variant="secondary" onClick={() => setReceiving(o)}>
                    Record delivery
                  </Button>
                ) : null,
            },
          ]}
        />
      )}
      {receiving && <Delivery order={receiving} onClose={() => setReceiving(null)} />}
      {addingSupplier && <NewSupplier onClose={() => setAddingSupplier(false)} />}
    </div>
  );
}

/** What arrived against an order: quantities in, anything rejected, and why. Stock moves in on save. */
function Delivery({ order, onClose }: { order: Order; onClose: () => void }) {
  const stores = useQuery({ queryKey: ['stores', order.siteId], queryFn: () => fetchStores(order.siteId) });
  const save = useAction(
    (b: Record<string, unknown>) => post(`/purchase-orders/${order.id}/deliveries`, b),
    [['orders'], ['balances']],
  );
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? '').trim();
    save.mutate(
      {
        storeId: text('storeId'),
        ...(text('note') ? { deliveryNoteNo: text('note') } : {}),
        ...(text('vehicle') ? { vehicleNo: text('vehicle') } : {}),
        ...(text('driver') ? { deliveredByName: text('driver') } : {}),
        lines: order.lines.map((l) => {
          const rejected = Number(f.get(`rej-${l.materialId}`) || 0);
          return {
            materialId: l.materialId,
            qtyReceived: Number(f.get(`got-${l.materialId}`) || 0),
            ...(rejected ? { qtyRejected: rejected, condition: 'DAMAGED' } : {}),
            ...(text(`why-${l.materialId}`) ? { discrepancy: text(`why-${l.materialId}`) } : {}),
          };
        }),
      },
      { onSuccess: onClose },
    );
  };
  return (
    <Dialog open onClose={onClose} title={`Delivery from ${order.supplierName}`}>
      <form className="space-y-3" onSubmit={submit}>
        <Field label="Into store">
          <select name="storeId" required className={inputCls}>
            {stores.data?.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Delivery note no.">
            <input name="note" className={inputCls} />
          </Field>
          <Field label="Vehicle">
            <input name="vehicle" className={inputCls} />
          </Field>
          <Field label="Driver">
            <input name="driver" className={inputCls} />
          </Field>
        </div>
        {order.lines.map((l) => (
          <fieldset key={l.materialId} className="grid grid-cols-3 gap-2 border-t border-line pt-2">
            <legend className="text-sm font-semibold">
              {l.name} ({num(l.qty - l.received)} {l.unit} still due)
            </legend>
            <Field label="Received">
              <input
                name={`got-${l.materialId}`}
                type="number"
                min={0}
                step="any"
                defaultValue={Math.max(0, l.qty - l.received)}
                className={inputCls}
              />
            </Field>
            <Field label="Rejected">
              <input name={`rej-${l.materialId}`} type="number" min={0} step="any" className={inputCls} />
            </Field>
            <Field label="What was wrong">
              <input name={`why-${l.materialId}`} maxLength={500} className={inputCls} />
            </Field>
          </fieldset>
        ))}
        <ErrorNote error={save.error} />
        <Button type="submit" loading={save.isPending}>
          Save delivery
        </Button>
      </form>
    </Dialog>
  );
}

function NewSupplier({ onClose }: { onClose: () => void }) {
  const save = useAction((b: Record<string, unknown>) => post('/suppliers', b), [['suppliers']]);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    save.mutate(
      Object.fromEntries(
        Object.entries({ ...v, leadTimeDays: v.leadTimeDays ? Number(v.leadTimeDays) : '' }).filter(
          ([, x]) => x !== '',
        ),
      ),
      { onSuccess: onClose },
    );
  };
  return (
    <Dialog open onClose={onClose} title="Add supplier">
      <form className="space-y-2" onSubmit={submit}>
        <Field label="Name">
          <input name="name" required maxLength={200} className={inputCls} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Contact person">
            <input name="contactName" maxLength={120} className={inputCls} />
          </Field>
          <Field label="Phone">
            <input name="phone" maxLength={30} className={inputCls} />
          </Field>
          <Field label="Email">
            <input name="email" type="email" className={inputCls} />
          </Field>
          <Field label="KRA PIN">
            <input name="kraPin" maxLength={20} className={inputCls} />
          </Field>
          <Field label="Lead time (days)">
            <input name="leadTimeDays" type="number" min={0} className={inputCls} />
          </Field>
        </div>
        <ErrorNote error={save.error} />
        <Button type="submit" loading={save.isPending}>
          Save
        </Button>
      </form>
    </Dialog>
  );
}

function WriteOffsTab() {
  const can = useCan();
  const siteId = useScope((s) => s.siteId);
  const names = useNames();
  const materials = useMaterials();
  const stores = useQuery({
    queryKey: ['stores', siteId],
    enabled: !!siteId,
    queryFn: () => fetchStores(siteId ?? ''),
  });
  const q = useQuery({ queryKey: ['write-offs'], queryFn: () => api<Row[]>('/write-offs?status=PENDING') });
  const look = {
    materials: new Map((materials.data ?? []).map((m) => [m.id, { name: m.name, unit: m.unit }])),
    stores: new Map((stores.data ?? []).map((st) => [st.id, st.name])),
    users: names.users,
  };
  const rows = (q.data ?? []).map((w) => fromSpringWriteOff(w, look));
  const decide = useAction(
    ({ id, approve }: { id: string; approve: boolean }) =>
      post(`/write-offs/${id}/${approve ? 'approve' : 'reject'}`, {}),
    [['write-offs'], ['balances']],
  );
  if (q.error) return <ErrorNote error={q.error} onRetry={() => void q.refetch()} />;
  return (
    <div>
      <ErrorNote error={decide.error} />
      <Table<WriteOff>
        rows={rows}
        empty={<p className="py-8 text-center text-fg-muted">No write-offs waiting.</p>}
        columns={[
          { key: 'storeName', label: 'Store' },
          {
            key: 'materialName',
            label: 'Material',
            render: (w) => `${w.materialName}: ${num(w.qty)} ${w.unit}`,
          },
          { key: 'reason', label: 'Reason' },
          { key: 'requestedByName', label: 'By' },
          {
            key: 'act',
            label: '',
            render: (w) =>
              can('stock.writeoff.approve') && (
                <span className="flex gap-1">
                  <Button onClick={() => decide.mutate({ id: w.id, approve: true })}>Approve</Button>
                  <Button variant="ghost" onClick={() => decide.mutate({ id: w.id, approve: false })}>
                    Reject
                  </Button>
                </span>
              ),
          },
        ]}
      />
    </div>
  );
}
