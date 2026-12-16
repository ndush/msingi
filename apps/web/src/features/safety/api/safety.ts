import { fromSpringIncident, fromSpringUser, toSpringAction, toSpringSeverity } from '@msingi/shared';
import { api, post } from '../../../lib/api';

export type Incident = ReturnType<typeof fromSpringIncident>;
export interface Stats { daysWithoutLostTime: number | null; nearMisses30d: number; openIncidents: number }
export interface User { id: string; name: string; active: boolean }
type Site = { id: string; name: string };

const DAY = 86_400_000;

async function names(): Promise<Map<string, string>> {
  // Only owners and project managers may list users; for anyone else names show as "—".
  const users = await api<Record<string, unknown>[]>('/users').catch(() => []);
  return new Map(users.map((u) => [String(u.id), String(u.name ?? '')]));
}

/** Spring lists incidents per site: the chosen site, or every site of the chosen project. */
async function springIncidents(siteId: string | null, projectId: string | null): Promise<Incident[]> {
  const sites: Site[] = siteId ? [await api<Site>(`/sites/${siteId}`)] : projectId ? await api<Site[]>(`/projects/${projectId}/sites`) : [];
  const [lists, who] = await Promise.all([Promise.all(sites.map((s) => api<Record<string, unknown>[]>(`/sites/${s.id}/incidents`))), names()]);
  return lists.flatMap((rows, i) => rows.map((v) => fromSpringIncident(v, sites[i]?.name ?? '', who))).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
}

export const fetchIncidents = springIncidents;

export async function fetchIncident(id: string): Promise<Incident> {
  const v = await api<Record<string, unknown>>(`/incidents/${id}`);
  const site = await api<Site>(`/sites/${String(v.siteId)}`);
  return fromSpringIncident(v, site.name, await names());
}

/** Spring has no safety summary: count what its incident lists show. */
export async function fetchStats(projectId: string | null): Promise<Stats> {
  const all = await springIncidents(null, projectId);
  const now = Date.now();
  const lastLostTime = all.find((i) => i.severity && ['lost_time', 'serious', 'fatal'].includes(i.severity));
  return {
    daysWithoutLostTime: lastLostTime ? Math.floor((now - new Date(lastLostTime.occurredAt).getTime()) / DAY) : null,
    nearMisses30d: all.filter((i) => i.type === 'near_miss' && now - new Date(i.occurredAt).getTime() <= 30 * DAY).length,
    openIncidents: all.filter((i) => i.status !== 'closed').length,
  };
}

export async function fetchUsers(): Promise<User[]> {
  const rows = (await api<Record<string, unknown>[]>('/users')).map(fromSpringUser);
  return rows.filter((u) => u.active);
}

/** Spring has no separate investigation step: the root cause goes with the triage. */
// Spring refuses the body without statutoryNoticeRequired, though its spec marks it optional.
export const triage = (id: string, b: { severity: string; rootCause?: string; statutory?: boolean }) =>
  post(`/incidents/${id}/triage`, { severity: toSpringSeverity(b.severity), statutoryNoticeRequired: !!b.statutory, ...(b.rootCause ? { rootCause: b.rootCause } : {}) });

export const addAction = (id: string, b: { description: string; ownerId: string; due: string; preventive: boolean }) =>
  post<{ id: string }>(`/incidents/${id}/actions`, toSpringAction(b));
