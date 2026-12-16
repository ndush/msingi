import { fromSpringWorker, toSpringWorker } from '@msingi/shared';
import { api, patch, post } from '../../../lib/api';
import { todayIso } from '../../../lib/ui';

export type Worker = ReturnType<typeof fromSpringWorker>;

export interface NewWorker {
  name: string;
  nationalId: string;
  phone?: string;
  mpesaPhone?: string;
  trade: string;
  grade?: string;
  workerType: string;
  consent: boolean;
  inductSiteId?: string;
}

export async function fetchWorkers(siteId: string | null, q: string): Promise<Worker[]> {
  // Spring has no name search, so the list is filtered here.
  const rows = await api<Record<string, unknown>[]>(`/workers${siteId ? `?siteId=${siteId}` : ''}`);
  const needle = q.trim().toLowerCase();
  return rows.map(fromSpringWorker).filter((w) => !needle || w.name.toLowerCase().includes(needle));
}

/** Register, then induct on the current site. */
export async function createWorker(w: NewWorker): Promise<void> {
  const created = await post<{ id: string }>('/workers', toSpringWorker(w));
  if (w.inductSiteId) await post(`/workers/${created.id}/inductions`, { siteId: w.inductSiteId, inductedOn: todayIso() });
}

/** Spring stores the current rate on the worker (no dated history). */
export const setRate = (id: string, r: { dailyRateKes: number; overtimeHourlyKes: number }) =>
  patch(`/workers/${id}`, { dailyRateKes: r.dailyRateKes, overtimeRateKes: r.overtimeHourlyKes });
