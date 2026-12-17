import { useQuery } from '@tanstack/react-query';
import { fromSpringUser } from '@msingi/shared';
import { Button } from '@msingi/ui';
import { useState, type FormEvent } from 'react';
import { api, post } from '../../../lib/api';
import { ScopePicker, useScope, useSites } from '../../../lib/scope';
import {
  day,
  Dialog,
  Empty,
  ErrorNote,
  Field,
  inputCls,
  kes,
  PageHeader,
  Skeleton,
  StateBadge,
  Table,
  Tabs,
  todayIso,
  useAction,
} from '../../../lib/ui';
import { useCan } from '../../shell/components/nav';

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
const lower = (v: unknown) => String(v ?? '').toLowerCase();

/** Everyone in the organisation, by id. A role that may not list users (403) sees ids as "—". */
const useUsers = () =>
  useQuery({
    queryKey: ['users'],
    queryFn: async () => (await api<Row[]>('/users').catch(() => [])).map(fromSpringUser),
  });

/** Spring IssueView → the row and dialog shape. Names come from the users and sites lists. */
function toIssue(v: Row, names: Map<string, string>, sites: Map<string, string>) {
  const due = str(v.dueOn);
  const status = lower(v.status);
  return {
    id: String(v.id),
    siteName: sites.get(String(v.siteId)) ?? '',
    title: String(v.title ?? ''),
    description: str(v.description),
    category: lower(v.category).replace('_', ' '),
    severity: lower(v.severity),
    status,
    due,
    escalationLevel: Number(v.escalationLevel ?? 0),
    impactDays: str(v.impactDaysEst),
    impactCostKes:
      v.impactCostEstKes === undefined || v.impactCostEstKes === null ? null : Number(v.impactCostEstKes),
    ownerName: v.ownerId ? (names.get(String(v.ownerId)) ?? '—') : null,
    raisedByName: names.get(String(v.raisedBy)) ?? '—',
    overdue: !!due && due < todayIso() && !['resolved', 'closed'].includes(status),
    updates: ((v.updates as Row[] | undefined) ?? []).map((u) => ({
      id: String(u.id),
      comment: String(u.body ?? ''),
      authorName: names.get(String(u.authorId)) ?? '—',
      createdAt: String(u.createdAt ?? ''),
    })),
  };
}

const severityCls = (s: string) => (s === 'critical' || s === 'high' ? 'font-bold text-danger-text' : '');

export function IssuesPage() {
  const [tab, setTab] = useState<'issues' | 'risks'>('issues');
  return (
    <div>
      <PageHeader
        title="Issues and risks"
        subtitle="Issues are problems now; risks are problems that might happen. Overdue issues escalate every night."
        actions={<ScopePicker withSite />}
      />
      <Tabs
        tabs={[
          ['issues', 'Issues'],
          ['risks', 'Risk register'],
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'issues' ? <Issues /> : <Risks />}
    </div>
  );
}

function Issues() {
  const { projectId, siteId } = useScope();
  const [status, setStatus] = useState('open');
  const users = useUsers();
  const sites = useSites(projectId);
  const q = useQuery({
    queryKey: ['issues', projectId, siteId, status],
    queryFn: () =>
      api<Row[]>(
        `/issues?${new URLSearchParams({ ...(siteId ? { siteId } : projectId ? { projectId } : {}), ...(status ? { status: status.toUpperCase() } : {}) }).toString()}`,
      ),
  });
  const names = new Map((users.data ?? []).map((u) => [u.id, u.name]));
  const siteNames = new Map((sites.data ?? []).map((st) => [st.id, st.name]));
  const rows = (q.data ?? []).map((v) => toIssue(v, names, siteNames));
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <select
        aria-label="Status"
        className={`${inputCls} mb-3 max-w-48`}
        value={status}
        onChange={(e) => setStatus(e.target.value)}
      >
        <option value="">All</option>
        <option value="open">Open</option>
        <option value="in_progress">In progress</option>
        <option value="escalated">Escalated</option>
        <option value="resolved">Resolved</option>
        <option value="closed">Closed</option>
      </select>
      {q.isPending ? (
        <Skeleton />
      ) : (
        <Table
          rows={rows}
          onRowClick={(i) => setOpen(i.id)}
          empty={<Empty title="No issues here." />}
          columns={[
            {
              key: 'title',
              label: 'Issue',
              render: (i) => (
                <>
                  <b>{i.title}</b>
                  <div className="text-xs text-fg-muted">
                    {[i.siteName, i.category].filter(Boolean).join(' · ')}
                  </div>
                </>
              ),
            },
            {
              key: 'severity',
              label: 'Severity',
              render: (i) => <span className={severityCls(i.severity)}>{i.severity}</span>,
            },
            {
              key: 'ownerName',
              label: 'Owner',
              render: (i) => i.ownerName ?? <span className="text-warn-text">Nobody yet</span>,
            },
            {
              key: 'due',
              label: 'Due',
              render: (i) => (
                <span className={i.overdue ? 'font-bold text-danger-text' : ''}>
                  {day(i.due)}
                  {i.overdue ? ' (overdue)' : ''}
                </span>
              ),
              sortValue: (i) => i.due ?? '9999',
            },
            {
              key: 'impactDays',
              label: 'Impact',
              render: (i) =>
                [i.impactDays && `${i.impactDays} days`, i.impactCostKes && kes(i.impactCostKes)]
                  .filter(Boolean)
                  .join(', ') || '—',
            },
            {
              key: 'escalationLevel',
              label: 'Escalated',
              align: 'right',
              render: (i) => (i.escalationLevel ? `Level ${i.escalationLevel}` : '—'),
            },
            { key: 'status', label: 'Status', render: (i) => <StateBadge state={i.status} /> },
          ]}
        />
      )}
      {open && <IssueDialog id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function IssueDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const can = useCan();
  const projectId = useScope((s) => s.projectId);
  const q = useQuery({ queryKey: ['issue', id], queryFn: () => api<Row>(`/issues/${id}`) });
  const users = useUsers();
  const sites = useSites(projectId);
  const update = useAction(
    (b: Record<string, unknown>) => post(`/issues/${id}/updates`, b),
    [['issue', id], ['issues']],
  );
  const assign = useAction(
    (b: Record<string, unknown>) => post(`/issues/${id}/assign`, b),
    [['issue', id], ['issues']],
  );
  const i =
    q.data &&
    toIssue(
      q.data,
      new Map((users.data ?? []).map((u) => [u.id, u.name])),
      new Map((sites.data ?? []).map((st) => [st.id, st.name])),
    );
  const f = (e: FormEvent<HTMLFormElement>) =>
    Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
  return (
    <Dialog open onClose={onClose} title={i?.title ?? 'Issue'}>
      {!i ? (
        <Skeleton />
      ) : (
        <div className="max-h-[75vh] space-y-3 overflow-y-auto text-sm">
          <p>{i.description}</p>
          <p className="text-fg-muted">
            Raised by {i.raisedByName}
            {i.siteName && ` · ${i.siteName}`} · <span className={severityCls(i.severity)}>{i.severity}</span>{' '}
            · <StateBadge state={i.status} />
          </p>
          <ErrorNote error={update.error ?? assign.error} />
          {can('issue.manage') && (
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const v = f(e);
                assign.mutate({ ownerId: v.ownerId, dueOn: v.due });
              }}
            >
              <Field label="Owner">
                <select name="ownerId" className={inputCls}>
                  {users.data
                    ?.filter((u) => u.active)
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Due">
                <input
                  type="date"
                  name="due"
                  required
                  defaultValue={i.due ?? todayIso()}
                  className={inputCls}
                />
              </Field>
              <Button type="submit" variant="secondary">
                Assign
              </Button>
            </form>
          )}
          <ol className="space-y-2 border-l-2 border-line pl-3">
            {i.updates.map((u) => (
              <li key={u.id}>
                <b>{u.authorName}</b> <span className="text-fg-muted">{day(u.createdAt)}</span>
                <p>{u.comment}</p>
              </li>
            ))}
          </ol>
          {can('issue.raise', 'issue.manage') && (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                const v = f(e);
                update.mutate({ body: v.comment, ...(v.status ? { status: v.status } : {}) });
                e.currentTarget.reset();
              }}
            >
              <Field label="Update">
                <textarea name="comment" required className={inputCls} />
              </Field>
              <div className="flex gap-2">
                <select name="status" aria-label="New status" className={`${inputCls} max-w-48`}>
                  <option value="">Keep status</option>
                  <option value="IN_PROGRESS">In progress</option>
                  <option value="ESCALATED">Escalated</option>
                  <option value="RESOLVED">Resolved</option>
                  <option value="CLOSED">Closed</option>
                </select>
                <Button type="submit" loading={update.isPending}>
                  Post update
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </Dialog>
  );
}

function Risks() {
  const can = useCan();
  const projectId = useScope((s) => s.projectId);
  const q = useQuery({
    queryKey: ['risks', projectId],
    enabled: !!projectId,
    queryFn: async () =>
      (await api<Row[]>(`/risks?projectId=${projectId}`)).map((v) => ({
        id: String(v.id),
        title: String(v.title ?? ''),
        description: str(v.description),
        probability: Number(v.probability ?? 0),
        impact: Number(v.impact ?? 0),
        score: Number(v.score ?? Number(v.probability ?? 0) * Number(v.impact ?? 0)),
        mitigation: str(v.mitigation),
        status: lower(v.status),
        reviewOn: str(v.reviewOn),
      })),
  });
  const [adding, setAdding] = useState(false);
  const add = useAction((b: Record<string, unknown>) => post('/risks', b), [['risks']]);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    add.mutate(
      {
        projectId,
        title: v.title,
        ...(v.description ? { description: v.description } : {}),
        probability: Number(v.probability),
        impact: Number(v.impact),
        ...(v.mitigation ? { mitigation: v.mitigation } : {}),
        ...(v.reviewOn ? { reviewOn: v.reviewOn } : {}),
      },
      { onSuccess: () => setAdding(false) },
    );
  };
  return (
    <>
      {can('risk.manage') && (
        <Button className="mb-3" variant="secondary" onClick={() => setAdding(true)}>
          Add risk
        </Button>
      )}
      <Table
        rows={q.data ?? []}
        empty={<Empty title="No risks recorded for this project." />}
        columns={[
          {
            key: 'score',
            label: 'Score',
            align: 'right',
            render: (r) => (
              <span
                className={r.score >= 15 ? 'font-bold text-danger-text' : r.score >= 8 ? 'font-semibold' : ''}
              >
                {r.score}
              </span>
            ),
          },
          {
            key: 'title',
            label: 'Risk',
            render: (r) => (
              <>
                <b>{r.title}</b>
                <div className="text-xs text-fg-muted">
                  likelihood {r.probability}/5 · impact {r.impact}/5
                  {r.reviewOn ? ` · review ${day(r.reviewOn)}` : ''}
                </div>
              </>
            ),
          },
          { key: 'mitigation', label: 'Mitigation' },
          { key: 'status', label: 'Status', render: (r) => <StateBadge state={r.status} /> },
        ]}
      />
      {adding && (
        <Dialog open onClose={() => setAdding(false)} title="Add risk">
          <form className="space-y-2" onSubmit={submit}>
            <Field label="Risk">
              <input name="title" required className={inputCls} />
            </Field>
            <Field label="What could happen">
              <textarea name="description" className={inputCls} />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Likelihood (1–5)">
                <input
                  name="probability"
                  type="number"
                  min={1}
                  max={5}
                  defaultValue={3}
                  className={inputCls}
                />
              </Field>
              <Field label="Impact (1–5)">
                <input name="impact" type="number" min={1} max={5} defaultValue={3} className={inputCls} />
              </Field>
            </div>
            <Field label="Mitigation">
              <textarea name="mitigation" className={inputCls} />
            </Field>
            <Field label="Review by">
              <input type="date" name="reviewOn" className={inputCls} />
            </Field>
            <ErrorNote error={add.error} />
            <Button type="submit" loading={add.isPending}>
              Save
            </Button>
          </form>
        </Dialog>
      )}
    </>
  );
}
