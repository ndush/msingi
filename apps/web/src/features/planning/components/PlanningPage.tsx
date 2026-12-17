import { useQuery } from '@tanstack/react-query';
import { Button } from '@msingi/ui';
import { Plus } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { springScheduleRow } from '@msingi/shared';
import { api, post } from '../../../lib/api';
import { ScopePicker, useScope } from '../../../lib/scope';
import { useProjectTree } from '../../projects';
import {
  Card,
  day,
  Dialog,
  Empty,
  ErrorNote,
  Field,
  FlagBadge,
  inputCls,
  PageHeader,
  Skeleton,
  StateBadge,
  todayIso,
  useAction,
} from '../../../lib/ui';
import { useCan } from '../../shell/components/nav';

interface Activity {
  id: string;
  code: string;
  name: string;
  phaseName: string | null;
  blockName: string | null;
  unitName: string | null;
  plannedStart: string;
  plannedEnd: string;
  plannedQty: string;
  qtyUnit: string;
  status: string;
  qtyDone: string;
  actualPct: string;
  plannedPct: string | null;
  flag: string | null;
  causes: string[] | null;
}

const DAY = 86_400_000;

async function fetchSchedule(projectId: string): Promise<Activity[]> {
  const rows = await api<Record<string, unknown>[]>(`/projects/${projectId}/activities`);
  return rows.map((a) => springScheduleRow(a, todayIso()));
}
const t = (d: string) => new Date(`${d}T00:00:00`).getTime();

/** Lightweight Gantt: one row per activity, planned bar with the actual % filled in. */
export function PlanningPage() {
  const can = useCan();
  const projectId = useScope((s) => s.projectId);
  const [flagOnly, setFlagOnly] = useState(false);
  const [adding, setAdding] = useState(false);
  const q = useQuery({
    queryKey: ['schedule', projectId],
    enabled: !!projectId,
    queryFn: () => fetchSchedule(projectId ?? ''),
  });
  const verify = useAction((id: string) => post(`/activities/${id}/verify`), [['schedule'], ['progress']]);
  const rows = (q.data ?? []).filter((a) => !flagOnly || a.flag);
  const range = useMemo(() => {
    if (rows.length === 0) return null;
    const start = Math.min(...rows.map((a) => t(a.plannedStart)));
    const end = Math.max(...rows.map((a) => t(a.plannedEnd))) + DAY;
    return { start, span: end - start };
  }, [rows]);
  const pos = (from: number, to: number) =>
    range
      ? {
          left: `${((from - range.start) / range.span) * 100}%`,
          width: `${Math.max(((to - from) / range.span) * 100, 0.8)}%`,
        }
      : {};
  const today = t(todayIso());

  return (
    <div>
      <PageHeader
        title="Planning"
        eyebrow={
          rows.length
            ? `${rows.length} activities${rows.some((a) => a.flag) ? ` · ${rows.filter((a) => a.flag).length} flagged` : ''}`
            : undefined
        }
        subtitle="Planned bars with work done from approved logs. Only an engineer can mark work verified."
        actions={
          <>
            {projectId && can('plan.manage') && (
              <Button variant="secondary" icon={<Plus size={16} />} onClick={() => setAdding(true)}>
                Add activity
              </Button>
            )}
            <ScopePicker />
          </>
        }
      />
      {adding && projectId && <NewActivity projectId={projectId} onClose={() => setAdding(false)} />}
      <label className="mb-4 inline-flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-2 text-sm hover:bg-hover">
        <input type="checkbox" checked={flagOnly} onChange={(e) => setFlagOnly(e.target.checked)} /> Only show
        flagged activities
      </label>
      <ErrorNote error={verify.error} />
      {q.isLoading ? (
        <Skeleton rows={8} />
      ) : q.error ? (
        <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      ) : rows.length === 0 ? (
        <Empty
          title={
            flagOnly
              ? 'No flagged activities.'
              : can('plan.manage')
                ? 'No activities yet. Add units with a unit type on the project page, or add one here.'
                : 'No activities yet.'
          }
        />
      ) : (
        <Card>
          <div role="table" aria-label="Schedule" className="text-sm">
            {rows.map((a) => (
              <div
                role="row"
                key={a.id}
                className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 border-b border-line/60 py-2.5 last:border-b-0 md:grid-cols-[minmax(14rem,22rem)_1fr_9rem] md:gap-y-3"
              >
                <div role="cell">
                  <div className="font-semibold">{a.name}</div>
                  <div className="value-mono text-[11px] text-fg-muted">
                    {a.code} · {day(a.plannedStart)} – {day(a.plannedEnd)} · {a.qtyDone}/{a.plannedQty}{' '}
                    {a.qtyUnit}
                  </div>
                  {a.causes && a.causes.length > 0 && (
                    <div className="text-xs text-danger-text">Likely cause: {a.causes.join(', ')}</div>
                  )}
                </div>
                <div
                  role="cell"
                  className="level-ticks relative col-span-2 row-start-2 h-7 rounded-[3px] bg-surface-sunken md:col-span-1 md:row-start-auto"
                >
                  {range && today >= range.start && today <= range.start + range.span && (
                    <div
                      aria-hidden
                      className="absolute -inset-y-1 z-[1] w-0.5 rounded-full bg-signal shadow-[0_0_8px_var(--color-signal)]"
                      style={{ left: pos(range.start, today).width }}
                    />
                  )}
                  <div
                    className="absolute inset-y-1.5 overflow-hidden rounded-[2px] bg-line-strong/70"
                    style={pos(t(a.plannedStart), t(a.plannedEnd) + DAY)}
                    title={`${a.actualPct}% done${a.plannedPct ? `, ${a.plannedPct}% planned` : ''}`}
                  >
                    <div
                      className={`h-full origin-left animate-grow-x ${a.flag === 'delayed' ? 'bg-danger' : a.flag === 'at_risk' ? 'bg-warn' : 'bg-chart-ink'}`}
                      style={{ width: `${Number(a.actualPct)}%` }}
                    />
                  </div>
                </div>
                <div role="cell" className="flex items-center justify-end gap-1">
                  {a.flag ? <FlagBadge flag={a.flag} /> : <StateBadge state={a.status} />}
                  {a.status === 'done' && can('activity.verify') && (
                    <Button variant="ghost" onClick={() => verify.mutate(a.id)}>
                      Verify
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

/** One activity outside a unit type (site clearance, a boundary wall). It needs a block for the field app to offer it. */
function NewActivity({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const tree = useProjectTree(projectId);
  const [method, setMethod] = useState<'STEPS' | 'QUANTITY'>('STEPS');
  const save = useAction(
    (b: Record<string, unknown>) => post(`/projects/${projectId}/activities`, b),
    [['schedule', projectId]],
  );
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const text = (k: string) => (v[k] ?? '').trim();
    save.mutate(
      {
        name: text('name'),
        plannedStart: v.plannedStart,
        plannedEnd: v.plannedEnd,
        weight: Number(v.weight),
        progressMethod: method,
        weatherSensitive: v.weather === 'on',
        requiresInspection: v.inspect === 'on',
        ...(text('code') ? { code: text('code') } : {}),
        ...(v.blockId ? { blockId: v.blockId } : {}),
        ...(text('trade') ? { trade: text('trade').toLowerCase() } : {}),
        ...(method === 'QUANTITY' ? { plannedQty: Number(v.plannedQty), uom: text('uom') } : {}),
      },
      { onSuccess: onClose },
    );
  };
  const sites = new Map(tree.data?.sites.map((st) => [st.id, st.name]));
  return (
    <Dialog open onClose={onClose} title="Add activity">
      <form className="space-y-3" onSubmit={submit}>
        <div className="grid grid-cols-[6rem_1fr] gap-2">
          <Field label="Code">
            <input name="code" maxLength={40} className={inputCls} />
          </Field>
          <Field label="Name">
            <input name="name" required maxLength={200} placeholder="Boundary wall" className={inputCls} />
          </Field>
        </div>
        <Field label="Block" hint="The field app lists work by block">
          <select name="blockId" className={inputCls}>
            <option value="">Whole project (office only)</option>
            {tree.data?.blocks.map((b) => (
              <option key={b.id} value={b.id}>
                {sites.get(b.siteId)} · {b.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Planned start">
            <input name="plannedStart" type="date" required defaultValue={todayIso()} className={inputCls} />
          </Field>
          <Field label="Planned end">
            <input name="plannedEnd" type="date" required defaultValue={todayIso()} className={inputCls} />
          </Field>
          <Field label="Trade">
            <input name="trade" placeholder="mason" className={inputCls} />
          </Field>
          <Field label="Weight" hint="Share of project progress">
            <input
              name="weight"
              type="number"
              min={0.1}
              step="any"
              defaultValue={1}
              required
              className={inputCls}
            />
          </Field>
          <Field label="Progress by">
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as 'STEPS' | 'QUANTITY')}
              className={inputCls}
            >
              <option value="STEPS">0/25/50/75/100%</option>
              <option value="QUANTITY">quantity</option>
            </select>
          </Field>
          {method === 'QUANTITY' && (
            <div className="grid grid-cols-2 gap-2">
              <Field label="Quantity">
                <input name="plannedQty" type="number" min={0} step="any" required className={inputCls} />
              </Field>
              <Field label="Unit">
                <input name="uom" required placeholder="m2" className={inputCls} />
              </Field>
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="weather" /> Stops in rain
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="inspect" /> Needs inspection
          </label>
        </div>
        <ErrorNote error={save.error} />
        <Button type="submit" loading={save.isPending}>
          Add activity
        </Button>
      </form>
    </Dialog>
  );
}
