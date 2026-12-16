/** Nightly delay flags (blueprint 6.3). */
export type DelayFlag = 'not_started' | 'on_track' | 'at_risk' | 'delayed' | 'blocked';

export interface DelayInput {
  plannedPct: number;
  actualPct: number;
  plannedStart: string | null;
  plannedEnd: string | null;
  today: string;
  status: string;
  hasBlockingIssue: boolean;
}

export function delayFlag(a: DelayInput): DelayFlag {
  if (a.status === 'done' || a.status === 'verified') return 'on_track';
  if (a.hasBlockingIssue || a.status === 'blocked') return 'blocked';
  const gap = a.plannedPct - a.actualPct;
  if (a.plannedEnd && a.today > a.plannedEnd && a.actualPct < 100) return 'delayed';
  if (gap > 15) return 'delayed';
  const startLate = a.plannedStart !== null && a.today > a.plannedStart && a.actualPct === 0;
  if (gap >= 5 || startLate) return 'at_risk';
  if (a.actualPct === 0 && (a.plannedStart === null || a.today <= a.plannedStart)) return 'not_started';
  return 'on_track';
}

export type DelayCause = 'weather' | 'material_shortage' | 'labour_shortfall' | 'open_issue';

/** Likely causes shown next to a delay so the manager does not have to guess. */
export function likelyCauses(c: { weatherLostDays: number; materialShortage: boolean; labourShortfallPct: number; openIssue: boolean }): DelayCause[] {
  const out: DelayCause[] = [];
  if (c.weatherLostDays > 0) out.push('weather');
  if (c.materialShortage) out.push('material_shortage');
  if (c.labourShortfallPct >= 20) out.push('labour_shortfall');
  if (c.openIssue) out.push('open_issue');
  return out;
}

/** A lost day: weather stopped work for more than the project's threshold (blueprint 9.1). */
export const isLostDay = (hoursLost: number, thresholdHours: number, workStopped: 'none' | 'partial' | 'full'): boolean =>
  workStopped === 'full' || (workStopped !== 'none' && hoursLost > thresholdHours);
