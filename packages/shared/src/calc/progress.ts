/** Progress maths (blueprint 6.2). All percentages are 0–100 numbers rounded to 2 decimals. */

export const round2 = (n: number): number => Math.round(n * 100) / 100;
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

export interface ActivityProgressInput {
  plannedQty: number | null;
  /** Sum of qty_done from approved logs. */
  qtyDoneToDate: number;
  /** Latest percent step (0/25/50/75/100) from approved logs, for work that cannot be measured. */
  latestPctStep: number | null;
  verified: boolean;
}

/**
 * Quantity done / planned quantity; percent steps where quantity is not measurable.
 * Work only counts as 100 once Verified (second sign-off), so unverified work caps at 99.
 */
export function activityProgress(a: ActivityProgressInput): number {
  if (a.verified) return 100;
  const raw = a.plannedQty && a.plannedQty > 0 ? (a.qtyDoneToDate / a.plannedQty) * 100 : (a.latestPctStep ?? 0);
  return round2(Math.min(clamp(raw, 0, 100), 99));
}

/** Weighted average used for unit, block, site and project roll-up. */
export function rollUp(items: readonly { weight: number; pct: number }[]): number {
  const total = items.reduce((s, i) => s + Math.max(i.weight, 0), 0);
  if (total === 0) return 0;
  return round2(items.reduce((s, i) => s + Math.max(i.weight, 0) * i.pct, 0) / total);
}

const DAY = 86_400_000;
const toDay = (d: string): number => Date.parse(`${d}T00:00:00Z`) / DAY;

/** Planned percent on a date: linear between planned start and end, inclusive of both days. */
export function plannedPct(plannedStart: string | null, plannedEnd: string | null, onDate: string): number {
  if (!plannedStart || !plannedEnd) return 0;
  const s = toDay(plannedStart);
  const e = toDay(plannedEnd);
  const d = toDay(onDate);
  if (d < s) return 0;
  if (d >= e) return 100;
  return round2(((d - s + 1) / (e - s + 1)) * 100);
}

export interface CurveActivity {
  id: string;
  weight: number;
  plannedStart: string | null;
  plannedEnd: string | null;
  plannedQty: number | null;
}
export interface ProgressEvent {
  activityId: string;
  date: string;
  qtyDone: number | null;
  pctStep: number | null;
}
export interface CurvePoint {
  date: string;
  planned: number;
  actual: number | null;
}

/** Planned vs actual S-curve, one point per `stepDays`. Actual is null for future dates. */
export function sCurve(activities: readonly CurveActivity[], events: readonly ProgressEvent[], from: string, to: string, today: string, stepDays = 7): CurvePoint[] {
  const points: CurvePoint[] = [];
  const sorted = [...events].sort((a, b) => a.date.localeCompare(b.date));
  for (let d = toDay(from); d <= toDay(to) + stepDays - 1; d += stepDays) {
    const date = new Date(Math.min(d, toDay(to)) * DAY).toISOString().slice(0, 10);
    const planned = rollUp(activities.map((a) => ({ weight: a.weight, pct: plannedPct(a.plannedStart, a.plannedEnd, date) })));
    let actual: number | null = null;
    if (date <= today) {
      actual = rollUp(
        activities.map((a) => {
          const mine = sorted.filter((e) => e.activityId === a.id && e.date <= date);
          const qty = mine.reduce((s, e) => s + (e.qtyDone ?? 0), 0);
          const step = [...mine].reverse().find((e) => e.pctStep !== null)?.pctStep ?? null;
          return { weight: a.weight, pct: activityProgress({ plannedQty: a.plannedQty, qtyDoneToDate: qty, latestPctStep: step, verified: false }) };
        }),
      );
    }
    points.push({ date, planned, actual });
    if (date === to) break;
  }
  return points;
}
