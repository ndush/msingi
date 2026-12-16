import { springLogDetail, springLogSummary, type SpringLookups } from '@msingi/shared';
import { api } from '../../../lib/api';

export type LogSummary = ReturnType<typeof springLogSummary>;
export type LogDetail = ReturnType<typeof springLogDetail>;

type Row = Record<string, unknown>;
const byId = <T,>(rows: Row[], pick: (r: Row) => T): Record<string, T> => Object.fromEntries(rows.map((r) => [String(r.id), pick(r)]));
/** A lookup the caller's role may not read (403) leaves names as "—" instead of failing the whole page. */
const orEmpty = (p: Promise<Row[]>) => p.catch(() => [] as Row[]);
const users = async () => byId(await orEmpty(api<Row[]>('/users')), (u) => String(u.name));

/** Calendar list and approval queue. */
export async function fetchLogs(status: string, siteId: string | null): Promise<LogSummary[]> {
  const [rows, names] = await Promise.all([
    // GET /logs needs a status; "all statuses" for one site comes from the site's own list.
    siteId || !status ? perSite(siteId) : api<Row[]>(`/logs?status=${status.toUpperCase()}`),
    users(),
  ]);
  const siteNames = await sitesOf(rows);
  return rows
    .map((r) => springLogSummary(r, siteNames[String(r.siteId)] ?? '', names))
    .filter((l) => !status || l.status === status)
    .sort((a, b) => b.logDate.localeCompare(a.logDate));
}

/** One site's logs, or every site's when none is chosen. Each row gets its siteId. */
async function perSite(siteId: string | null): Promise<Row[]> {
  // Closed and cancelled projects are out of every list (as in the project picker).
  const live = async () => (await api<Row[]>('/projects')).filter((p) => !['CLOSED', 'CANCELLED'].includes(String(p.status)));
  const ids = siteId ? [siteId] : (await Promise.all((await live()).map((p) => api<Row[]>(`/projects/${String(p.id)}/sites`)))).flat().map((st) => String(st.id));
  return (await Promise.all(ids.map(async (id) => (await api<Row[]>(`/sites/${id}/logs`)).map((r) => ({ ...r, siteId: id }))))).flat();
}

/** Site names for the rows: one request per project the rows belong to. */
async function sitesOf(rows: Row[]): Promise<Record<string, string>> {
  const projects = [...new Set(rows.map((r) => r.projectId).filter(Boolean).map(String))];
  const lists = await Promise.all(projects.map((p) => orEmpty(api<Row[]>(`/projects/${p}/sites`))));
  const named = byId(lists.flat(), (st) => String(st.name ?? ''));
  // Rows from a site's own list carry no projectId: look those sites up one by one.
  const rest = [...new Set(rows.map((r) => String(r.siteId)).filter((id) => !(id in named)))];
  for (const st of await Promise.all(rest.map((id) => api<Row>(`/sites/${id}`).catch(() => ({ id, name: '' }) as Row)))) named[String(st.id)] = String(st.name ?? '');
  return named;
}

/** One log with everything the reviewer needs to see. */
export async function fetchLog(id: string): Promise<LogDetail> {
  const view = await api<Row>(`/logs/${id}`);
  const siteId = String(view.siteId);
  const site = await api<Row>(`/sites/${siteId}`);
  const [names, workers, activities, materials, equipment, incidents] = await Promise.all([
    users(),
    orEmpty(api<Row[]>(`/workers?siteId=${siteId}`)),
    orEmpty(api<Row[]>(`/projects/${String(site.projectId)}/activities`)),
    orEmpty(api<Row[]>('/materials')),
    orEmpty(api<Row[]>(`/sites/${siteId}/equipment`)),
    orEmpty(api<Row[]>(`/sites/${siteId}/incidents`)),
  ]);
  const look: SpringLookups = {
    siteName: String(site.name ?? ''),
    users: names,
    workers: byId(workers, (w) => ({ name: String(w.name), trade: w.trade as string | undefined })),
    activities: byId(activities, (a) => ({ name: String(a.name), uom: a.uom as string | undefined, plannedQty: a.plannedQty as number | undefined })),
    materials: byId(materials, (m) => ({ name: String(m.name), uom: m.uom as string | undefined })),
    equipment: byId(equipment, (e) => String(e.name)),
    incidents: incidents as SpringLookups['incidents'],
  };
  return springLogDetail(view, look);
}
