import { plannedPct, rollUp } from '@msingi/shared';
import { api, del, patch, post } from '../../../lib/api';
import type { Project } from '../../../lib/scope';
import { todayIso } from '../../../lib/ui';

type Row = Record<string, unknown>;
export interface ProjectTree {
  project: Project;
  sites: { id: string; name: string; lat: number | null; lng: number | null }[];
  blocks: { id: string; siteId: string; name: string }[];
  units: { id: string; blockId: string; name: string; status: string; unitType: string | null; progressPct: number }[];
}

const lower = (v: unknown) => String(v ?? '').toLowerCase();

/** Spring has no tree endpoint: project, then its sites, their blocks and their units. */
export async function fetchTree(id: string): Promise<ProjectTree> {
  const [p, sites] = await Promise.all([api<Row>(`/projects/${id}`), api<Row[]>(`/projects/${id}/sites`)]);
  const blocks = (await Promise.all(sites.map(async (s) => (await api<Row[]>(`/sites/${String(s.id)}/blocks`)).map((b) => ({ id: String(b.id), siteId: String(s.id), name: String(b.name)}))))).flat();
  const units = (await Promise.all(blocks.map((b) => api<Row[]>(`/blocks/${b.id}/units`)))).flat();
  return {
    project: { id, name: String(p.name ?? ''), status: lower(p.status), location: null, startDate: (p.startDate as string | undefined) ?? null, endDate: (p.endDate as string | undefined) ?? null, budgetKes: (p.budgetKes as number | undefined) ?? null },
    sites: sites.map((s) => ({ id: String(s.id), name: String(s.name), lat: (s.lat as number | null | undefined) ?? null, lng: (s.lng as number | null | undefined) ?? null })),
    blocks,
    units: units.map((u) => ({ id: String(u.id), blockId: String(u.blockId), name: String(u.code ?? ''), status: lower(u.status) || 'not_started', unitType: (u.unitTypeId as string | undefined) ?? null, progressPct: Number(u.progressPct ?? 0) })),
  };
}

/** Actual and planned today. Spring gives the actual; planned uses the same weighted maths over its activities. */
export async function fetchProgress(id: string): Promise<{ actual: number; planned: number }> {
  const [p, acts] = await Promise.all([api<Row>(`/projects/${id}/progress`), api<Row[]>(`/projects/${id}/activities`)]);
  const today = todayIso();
  const planned = rollUp(acts.map((a) => ({ weight: Number(a.weight ?? 1), pct: plannedPct((a.plannedStart as string | undefined) ?? null, (a.plannedEnd as string | undefined) ?? null, today) })));
  return { actual: Number(p.progressPct ?? 0), planned };
}

export const addSite = (projectId: string, s: { name: string; lat?: number; lng?: number }) => post(`/projects/${projectId}/sites`, s);
export const addBlock = (siteId: string, name: string) => post(`/sites/${siteId}/blocks`, { name });

/** Create the units, then lay the unit type's activities onto them (Spring has no stagger). */
export async function addUnits(blockId: string, b: { unitTypeId: string; unitNames: string[]; startDate: string }) {
  const units = await post<Row[]>(`/blocks/${blockId}/units`, { codes: b.unitNames, ...(b.unitTypeId ? { unitTypeId: b.unitTypeId } : {}) });
  if (!b.unitTypeId) return { units: units.length, activities: 0, missingMaterialCodes: [] };
  const r = await post<Row>(`/blocks/${blockId}/apply-template`, { unitTypeId: b.unitTypeId, startDate: b.startDate, unitIds: units.map((u) => String(u.id)) });
  return { units: units.length, activities: Number(r.activitiesCreated ?? 0), missingMaterialCodes: [] };
}

export const fetchUnitTypes = async () => (await api<Row[]>('/unit-types')).map((t) => ({ id: String(t.id), name: String(t.name) }));

/** Dates, budget and status: PATCH /projects/{id}. */
export const updateProject = (id: string, b: { startDate?: string; endDate?: string; budgetKes?: number; status?: string }) => patch(`/projects/${id}`, b);
/** Proposed DELETE /projects/{id}: only a project with no sites. */
export const deleteProject = (id: string) => del(`/projects/${id}`);
