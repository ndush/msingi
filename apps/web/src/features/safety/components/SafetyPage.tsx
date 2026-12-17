import { useQuery } from '@tanstack/react-query';
import { Button } from '@msingi/ui';
import { Eye, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { post } from '../../../lib/api';
import {
  addAction as addActionCall,
  fetchIncident,
  fetchIncidents,
  fetchStats,
  fetchUsers,
  triage as triageCall,
} from '../api/safety';
import { ScopePicker, useScope } from '../../../lib/scope';
import {
  Card,
  day,
  Dialog,
  Empty,
  ErrorNote,
  Field,
  inputCls,
  Kpi,
  KpiStrip,
  PageHeader,
  Skeleton,
  StateBadge,
  Table,
  todayIso,
  useAction,
} from '../../../lib/ui';
import { useCan } from '../../shell/components/nav';

interface Action {
  id: string;
  description: string;
  ownerName: string;
  due: string;
  preventive: boolean;
  doneAt: string | null;
}

// "none" is a near miss with no harm.
const SEVERITIES = ['none', 'first_aid', 'medical', 'lost_time', 'serious', 'fatal'];
const label = (s: string | null) => (s ? s.replace(/_/g, ' ') : 'not triaged');

export function SafetyPage() {
  const projectId = useScope((s) => s.projectId);
  const stats = useQuery({ queryKey: ['safety-stats', projectId], queryFn: () => fetchStats(projectId) });
  return (
    <div>
      <PageHeader
        title="Safety"
        subtitle="Incidents are reported in the field app; triage, investigation and closure happen here"
        actions={<ScopePicker />}
      />
      <KpiStrip className="mb-6 md:grid-cols-3">
        <Kpi
          icon={ShieldCheck}
          label="Days without lost time"
          value={stats.data?.daysWithoutLostTime ?? '—'}
          foot="Since the last lost-time injury"
        />
        <Kpi
          icon={ShieldAlert}
          label="Open incidents"
          value={stats.data?.openIncidents ?? '—'}
          tone={stats.data?.openIncidents ? 'warn' : undefined}
          foot="Not yet closed"
        />
        <Kpi
          icon={Eye}
          label="Near misses (30 days)"
          value={stats.data?.nearMisses30d ?? '—'}
          foot="Reported with no harm done"
        />
      </KpiStrip>
      {/* ponytail: toolbox talks, overdue actions and an investigation step come back when Spring has endpoints for them. */}
      <Incidents />
    </div>
  );
}

function Incidents() {
  const siteId = useScope((s) => s.siteId);
  const projectId = useScope((s) => s.projectId);
  const q = useQuery({
    queryKey: ['incidents', siteId, projectId],
    queryFn: () => fetchIncidents(siteId, projectId),
  });
  const [open, setOpen] = useState<string | null>(null);
  if (q.isPending) return <Skeleton />;
  if (q.error) return <ErrorNote error={q.error} onRetry={() => void q.refetch()} />;
  return (
    <>
      <Table
        rows={q.data ?? []}
        onRowClick={(i) => setOpen(i.id)}
        empty={<Empty title="No incidents reported." />}
        columns={[
          { key: 'occurredAt', label: 'When', render: (i) => day(i.occurredAt) },
          { key: 'siteName', label: 'Site' },
          { key: 'type', label: 'Type', render: (i) => label(i.type) },
          {
            key: 'severity',
            label: 'Severity',
            render: (i) => (
              <span
                className={
                  i.severity && ['serious', 'fatal', 'lost_time'].includes(i.severity)
                    ? 'font-bold text-danger-text'
                    : ''
                }
              >
                {label(i.severity)}
              </span>
            ),
          },
          {
            key: 'description',
            label: 'What happened',
            render: (i) => <span className="line-clamp-1">{i.description}</span>,
          },
          { key: 'status', label: 'Status', render: (i) => <StateBadge state={i.status} /> },
        ]}
      />
      {open && <IncidentDialog id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function IncidentDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const can = useCan();
  const q = useQuery({ queryKey: ['incident', id], queryFn: () => fetchIncident(id) });
  const users = useQuery({ queryKey: ['users', 'active'], queryFn: fetchUsers });
  // ponytail: Spring does not list an incident's actions, so only the ones added in this window can be marked done.
  const [added, setAdded] = useState<Action[]>([]);
  const inv = [['incident', id], ['incidents'], ['safety-stats']];
  const triage = useAction(
    (b: { severity: string; rootCause?: string; statutory?: boolean }) => triageCall(id, b),
    inv,
  );
  const addAction = useAction(
    async (b: { description: string; ownerId: string; due: string; preventive: boolean }) => {
      const r = await addActionCall(id, b);
      setAdded((xs) => [
        ...xs,
        {
          id: r.id,
          description: b.description,
          ownerName: users.data?.find((u) => u.id === b.ownerId)?.name ?? '—',
          due: b.due,
          preventive: b.preventive,
          doneAt: null,
        },
      ]);
    },
    inv,
  );
  const [doneIds, setDoneIds] = useState<string[]>([]);
  const done = useAction(async (actionId: string) => {
    await post(`/incident-actions/${actionId}/done`);
    setDoneIds((xs) => [...xs, actionId]);
  }, inv);
  const close = useAction(() => post<{ awaitingSecondCloser?: boolean }>(`/incidents/${id}/close`), inv);
  const error = triage.error ?? addAction.error ?? done.error ?? close.error;
  const i = q.data;
  // Once Spring lists actions on the incident (proposed IncidentViewV2), the ones added here come back from it too.
  const actions = [...(i?.actions ?? []), ...added.filter((a) => !i?.actions.some((x) => x.id === a.id))].map(
    (a) => (doneIds.includes(a.id) ? { ...a, doneAt: a.doneAt ?? 'now' } : a),
  );
  // Once triaged, an open incident can be closed when its actions are done (the server checks).
  const closable = i && !['reported', 'closed'].includes(i.status);
  const form = (e: FormEvent<HTMLFormElement>) =>
    Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;

  return (
    <Dialog open onClose={onClose} title="Incident">
      {q.error ? (
        <ErrorNote error={q.error} />
      ) : !i ? (
        <Skeleton />
      ) : (
        <div className="max-h-[75vh] space-y-4 overflow-y-auto text-sm">
          <div>
            <p className="font-semibold">
              {label(i.type)} · {day(i.occurredAt)} <StateBadge state={i.status} />
            </p>
            <p>{i.description}</p>
            {i.immediateAction && <p className="text-fg-muted">Done at once: {i.immediateAction}</p>}
            {i.people.length > 0 && <p>People involved: {i.people.map((p) => p.name).join(', ')}</p>}
            <p className="text-fg-muted">{i.photos.length} photo(s)</p>
          </div>
          <ErrorNote error={error} />
          {i.status === 'reported' && can('incident.triage') && (
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const f = form(e);
                triage.mutate({
                  severity: f.severity ?? 'first_aid',
                  rootCause: f.rootCause,
                  statutory: f.statutory === 'on',
                });
              }}
            >
              <Field label="Severity">
                <select name="severity" className={inputCls}>
                  {SEVERITIES.map((s) => (
                    <option key={s} value={s}>
                      {label(s)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Root cause (optional)">
                <input name="rootCause" className={inputCls} />
              </Field>
              <label className="flex min-h-10 items-center gap-2 text-sm">
                <input type="checkbox" name="statutory" /> Must be reported to DOSH
              </label>
              <Button type="submit" loading={triage.isPending}>
                Triage
              </Button>
            </form>
          )}
          <Card title="Actions">
            {!i.actions.length && (
              <p className="mb-1 text-xs text-fg-muted">
                The server does not list earlier actions yet; actions added here can be marked done until you
                close this window.
              </p>
            )}
            {actions.map((a) => (
              <div key={a.id} className="flex items-center justify-between border-b border-line/50 py-1">
                <span>
                  {a.description} · {a.ownerName} · due {day(a.due)}
                  {a.preventive ? ' · preventive' : ''}
                </span>
                {a.doneAt ? (
                  <span className="text-ok-text">Done</span>
                ) : (
                  can('incident.investigate') && (
                    <Button variant="ghost" onClick={() => done.mutate(a.id)}>
                      Mark done
                    </Button>
                  )
                )}
              </div>
            ))}
            {i.status !== 'closed' && can('incident.investigate') && (
              <form
                className="mt-2 grid grid-cols-[1fr_10rem_9rem_auto] items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = form(e);
                  addAction.mutate({
                    description: f.description ?? '',
                    ownerId: f.ownerId ?? '',
                    due: f.due ?? '',
                    preventive: f.preventive === 'on',
                  });
                  e.currentTarget.reset();
                }}
              >
                <Field label="New action">
                  <input name="description" required className={inputCls} />
                </Field>
                <Field label="Owner">
                  <select name="ownerId" className={inputCls}>
                    {users.data?.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Due">
                  <input name="due" type="date" required defaultValue={todayIso()} className={inputCls} />
                </Field>
                <Button type="submit">Add</Button>
                <label className="col-span-4 flex items-center gap-1">
                  <input type="checkbox" name="preventive" /> Stops it happening again
                </label>
              </form>
            )}
          </Card>
          {(close.data?.awaitingSecondCloser ?? i.closedBy) && i.status !== 'closed' && (
            <p role="status" className="font-semibold">
              First sign-off recorded. A second person must close it.
            </p>
          )}
          {closable && can('incident.close') && (
            <div>
              <p className="mb-1 text-fg-muted">
                Serious and fatal incidents need a second person to close them, after every action is done.
              </p>
              <Button onClick={() => close.mutate(undefined)} loading={close.isPending}>
                Close incident
              </Button>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}
