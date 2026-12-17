import { useQuery } from '@tanstack/react-query';
import { fromSpringInspection } from '@msingi/shared';
import { api } from '../../../lib/api';
import { ScopePicker, useScope } from '../../../lib/scope';
import { day, Empty, ErrorNote, PageHeader, Skeleton, StateBadge, Table } from '../../../lib/ui';

interface Inspection {
  id: string;
  checklist: string;
  result: string;
  inspectedAt: string;
  inspectedByName: string;
  unitName: string | null;
  activityName: string | null;
  failedItems: number;
}
export function QualityPage() {
  // ponytail: Spring has inspections only; snags and the handover pack come back when it has endpoints for them.
  return (
    <div>
      <PageHeader
        title="Quality"
        subtitle="Inspections recorded against each activity"
        actions={<ScopePicker withSite />}
      />
      <Inspections />
    </div>
  );
}

/** One site: GET /sites/{id}/inspections. A whole project: walk its activities. Activity names from the project. */
async function fetchInspections(siteId: string | null, projectId: string | null): Promise<Inspection[]> {
  if (!siteId) return perActivity(projectId);
  const [rows, activities, users] = await Promise.all([
    api<Record<string, unknown>[]>(`/sites/${siteId}/inspections`),
    projectId
      ? api<{ id: string; name: string }[]>(`/projects/${projectId}/activities`).catch(() => [])
      : Promise.resolve([]),
    api<{ id: string; name: string }[]>('/users').catch(() => []),
  ]);
  const names = new Map(users.map((u) => [u.id, u.name]));
  const acts = new Map(activities.map((a) => [a.id, a.name]));
  return rows
    .map((v) => fromSpringInspection(v, acts.get(String(v.activityId)) ?? null, names))
    .sort((a, b) => b.inspectedAt.localeCompare(a.inspectedAt));
}

async function perActivity(projectId: string | null): Promise<Inspection[]> {
  if (!projectId) return [];
  const [activities, users] = await Promise.all([
    api<{ id: string; name: string }[]>(`/projects/${projectId}/activities`),
    api<{ id: string; name: string }[]>('/users').catch(() => []),
  ]);
  const names = new Map(users.map((u) => [u.id, u.name]));
  // ponytail: one request per activity; ask the Spring team for a site-level inspections list if projects grow large.
  const lists = await Promise.all(
    activities.map((a) => api<Record<string, unknown>[]>(`/activities/${a.id}/inspections`)),
  );
  return lists
    .flatMap((rows, i) => rows.map((v) => fromSpringInspection(v, activities[i]?.name ?? null, names)))
    .sort((a, b) => b.inspectedAt.localeCompare(a.inspectedAt));
}

function Inspections() {
  const siteId = useScope((s) => s.siteId);
  const projectId = useScope((s) => s.projectId);
  const q = useQuery({
    queryKey: ['inspections', siteId, projectId],
    queryFn: () => fetchInspections(siteId, projectId),
  });
  if (q.isPending) return <Skeleton />;
  if (q.error) return <ErrorNote error={q.error} onRetry={() => void q.refetch()} />;
  return (
    <Table
      rows={q.data ?? []}
      empty={<Empty title="No inspections recorded yet." />}
      columns={[
        { key: 'inspectedAt', label: 'Date', render: (i) => day(i.inspectedAt) },
        { key: 'checklist', label: 'Checklist', render: (i) => i.checklist.replace(/_/g, ' ') },
        {
          key: 'unitName',
          label: 'Unit / activity',
          render: (i) => [i.unitName, i.activityName].filter(Boolean).join(' · ') || '—',
        },
        {
          key: 'result',
          label: 'Result',
          render: (i) =>
            i.result === 'pass' || i.result === 'fail' ? (
              <span className={i.result === 'fail' ? 'font-bold text-danger-text' : 'text-ok-text'}>
                {i.result === 'fail' ? 'Fail' : 'Pass'}
              </span>
            ) : (
              <StateBadge state={i.result} />
            ),
        },
        { key: 'inspectedByName', label: 'Inspector' },
      ]}
    />
  );
}
