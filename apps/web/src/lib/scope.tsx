import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { api } from './api';
import { inputCls } from './ui';

export interface Project {
  id: string;
  name: string;
  status: string;
  location: string | null;
  startDate: string | null;
  endDate: string | null;
  budgetKes: number | null;
}
export interface Site {
  id: string;
  projectId: string;
  name: string;
  lat: number | null;
  lng: number | null;
}

/** The project/site the user is looking at: a sticky filter shared by every page. */
export const useScope = create<{ projectId: string | null; siteId: string | null; set: (s: { projectId?: string | null; siteId?: string | null }) => void }>()(
  persist((set) => ({ projectId: null, siteId: null, set: (s) => set(s) }), { name: 'msingi-scope' }),
);

// The Spring API returns plain arrays and nests sites under their project.
export const useProjects = () =>
  useQuery({
    queryKey: ['projects'],
    // Spring: closed and cancelled projects drop out of every list and picker.
    queryFn: async () =>
      (await api<Project[]>('/projects')).map((p) => ({ ...p, status: String(p.status ?? '').toLowerCase() })).filter((p) => p.status !== 'closed' && p.status !== 'cancelled'),
  });
export const useSites = (projectId: string | null) =>
  useQuery({
    queryKey: ['sites', projectId],
    enabled: !!projectId,
    queryFn: () => api<Site[]>(`/projects/${projectId}/sites`),
  });

/** Picks the first active project (and its first site) when none is chosen yet. */
/** allSites: the site picker also offers "All sites (every project)" (siteId null), for cross-site lists. */
export function ScopePicker({ withSite = false, allSites = false }: { withSite?: boolean; allSites?: boolean }) {
  const { projectId, siteId, set } = useScope();
  const projects = useProjects();
  const sites = useSites(projectId);
  useEffect(() => {
    // An active project first: one still in planning has little to show yet.
    const first = projects.data?.find((p) => p.status === 'active') ?? projects.data?.[0];
    if (first && (!projectId || !projects.data?.some((p) => p.id === projectId))) set({ projectId: first.id, siteId: null });
  }, [projects.data, projectId, set]);
  useEffect(() => {
    const first = sites.data?.[0];
    if (withSite && first && ((!siteId && !allSites) || (siteId && !sites.data?.some((s) => s.id === siteId)))) set({ siteId: allSites ? null : first.id });
  }, [sites.data, siteId, set, withSite, allSites]);
  return (
    <div className="flex w-full gap-2 sm:w-auto">
      <select aria-label="Project" className={`${inputCls} sm:w-48`} value={projectId ?? ''} onChange={(e) => set({ projectId: e.target.value, siteId: null })}>
        {projects.data?.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      {withSite && (
        <select aria-label="Site" className={`${inputCls} sm:w-56`} value={siteId ?? ''} onChange={(e) => set({ siteId: e.target.value || null })}>
          {allSites && <option value="">All sites (every project)</option>}
          {sites.data?.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
