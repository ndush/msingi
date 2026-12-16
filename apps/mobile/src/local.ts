/** Shapes of the rows the phone keeps offline (from /sync/pull) and small selectors over them. */
import type { SqliteStore } from './sync/sqlite';

export interface Site { id: string; projectId: string; name: string; timezone: string }
export interface Block { id: string; siteId: string; name: string }
export interface Activity { id: string; blockId: string | null; unitId: string | null; code: string; name: string; plannedStart: string; plannedEnd: string; plannedQty: string; qtyUnit: string; status: string }
export interface Worker { id: string; name: string; trade: string; status: string }
export interface Material { id: string; code: string; name: string; unit: string; reorderLevel: string | null }
export interface Store { id: string; siteId: string; name: string }
export interface Flag { id: string; flag: string; plannedPct: string | null; actualPct: string | null; causes: string[] | null }

export interface Weather { morning: string; midday: string; afternoon: string; rainHours: number; workStopped: 'none' | 'partial' | 'full'; hoursLost: number; stoppageReason?: string }
export interface Attendance { id: string; workerId: string; status: 'present' | 'half_day' | 'absent'; hours: number; overtimeHours: number; overtimeNote?: string; activityId?: string; crew?: string }
export interface WorkEntry { id: string; activityId: string; qtyDone?: number; pctStep?: 0 | 25 | 50 | 75 | 100 }
export interface MaterialEntry { id: string; materialId: string; storeId: string; qtyUsed: number; activityId?: string }
/** The log exactly as POST /sync/push takes it (logSchema + submit). */
export interface LogInput {
  id: string; siteId: string; logDate: string; weather: Weather; noWorkReason?: string; incidentReported: boolean; visitors?: string; notes?: string;
  attendance: Attendance[]; activities: WorkEntry[]; materials: MaterialEntry[]; equipment: { id: string; equipmentId: string; hoursUsed: number; idleHours: number }[];
  submit?: boolean;
}
/** A pulled log also carries server fields. */
export interface PulledLog extends Omit<LogInput, 'submit'> { status: string; returnedComment: string | null; warnings: { message: string }[] | null; rowVersion: number }

export const todayIn = (timezone = 'Africa/Nairobi'): string => new Date().toLocaleDateString('en-CA', { timeZone: timezone });

const num = (v: unknown) => (v === null || v === undefined ? undefined : Number(v));
const opt = <T,>(v: T | null | undefined): T | undefined => (v === null ? undefined : v);

/** Strip a pulled log back to the strict push shape (server rejects unknown fields). */
export function toLogInput(l: PulledLog | LogInput): LogInput {
  return {
    id: l.id,
    siteId: l.siteId,
    logDate: l.logDate,
    weather: l.weather,
    noWorkReason: opt(l.noWorkReason),
    incidentReported: !!l.incidentReported,
    visitors: opt(l.visitors),
    notes: opt(l.notes),
    attendance: l.attendance.map((a) => ({ id: a.id, workerId: a.workerId, status: a.status, hours: Number(a.hours), overtimeHours: Number(a.overtimeHours ?? 0), overtimeNote: opt(a.overtimeNote), activityId: opt(a.activityId), crew: opt(a.crew) })),
    activities: l.activities.map((a) => ({ id: a.id, activityId: a.activityId, qtyDone: num(a.qtyDone), pctStep: opt(a.pctStep) as WorkEntry['pctStep'] })),
    materials: l.materials.map((m) => ({ id: m.id, materialId: m.materialId, storeId: m.storeId, qtyUsed: Number(m.qtyUsed), activityId: opt(m.activityId) })),
    equipment: l.equipment.map((e) => ({ id: e.id, equipmentId: e.equipmentId, hoursUsed: Number(e.hoursUsed), idleHours: Number(e.idleHours ?? 0) })),
  };
}

export type TodayLog = { input: LogInput; pulled: PulledLog | null; state: string | null; submitted: boolean };

/** Today's log for a site: the unsent local copy wins over the pulled one. */
export async function findLog(store: SqliteStore, siteId: string, date: string): Promise<TodayLog | null> {
  const local = await store.localLog(siteId, date);
  const pulled = (await store.list<PulledLog>('daily_logs')).find((l) => l.siteId === siteId && l.logDate === date && !('amendsLogId' in l && l.amendsLogId)) ?? null;
  if (local && local.state !== 'synced') return { input: local.data as unknown as LogInput, pulled, state: local.state, submitted: !!local.data.submit };
  if (pulled) return { input: toLogInput(pulled), pulled, state: local?.state ?? 'synced', submitted: pulled.status !== 'draft' && pulled.status !== 'returned' };
  if (local) return { input: local.data as unknown as LogInput, pulled: null, state: local.state, submitted: !!local.data.submit };
  return null;
}

/** Active workers inducted on this site and not expired on `date`. Spring refuses attendance for anyone else on submit. */
export async function siteWorkers(store: SqliteStore, siteId: string, date: string): Promise<Worker[]> {
  const inductions = await store.list<{ workerId: string; siteId: string; inductedOn?: string | null; expiresOn?: string | null }>('inductions');
  // ponytail: a phone synced before Spring sent inductions has none until a full resync; list everyone then.
  const ok = inductions.length ? new Set(inductions.filter((i) => i.siteId === siteId && (!i.inductedOn || i.inductedOn <= date) && (!i.expiresOn || i.expiresOn >= date)).map((i) => i.workerId)) : null;
  return (await store.list<Worker>('workers')).filter((w) => w.status === 'active' && (!ok || ok.has(w.id))).sort((a, b) => a.name.localeCompare(b.name));
}

/** Work planned around today (a week either side) that is not finished. */
export async function siteActivities(store: SqliteStore, siteId: string, date: string): Promise<Activity[]> {
  const blocks = new Set((await store.list<Block>('blocks')).filter((b) => b.siteId === siteId).map((b) => b.id));
  const d = new Date(`${date}T00:00:00Z`).getTime();
  const near = (iso: string, days: number) => new Date(`${iso}T00:00:00Z`).getTime() + days * 86_400_000;
  return (await store.list<Activity>('activities'))
    .filter((a) => a.blockId && blocks.has(a.blockId) && (a.status === 'not_started' || a.status === 'in_progress') && near(a.plannedStart, -7) <= d && near(a.plannedEnd, 7) >= d)
    .sort((a, b) => a.plannedStart.localeCompare(b.plannedStart) || a.code.localeCompare(b.code));
}

export interface Equipment { id: string; name: string; siteId: string | null; status: string }
export interface Incident { id: string; siteId: string; occurredAt: string }


/** Wizard steps, in order. Review checks point back at them. */
export const LOG_STEPS = ['log.weather', 'log.attendance', 'log.work', 'log.materials', 'log.equipment', 'log.problems', 'log.photos', 'log.review'] as const;
const step = (k: (typeof LOG_STEPS)[number]) => LOG_STEPS.indexOf(k);

export interface LogCheck { key: 'log.incidentNeeded' | 'log.warnNoAttendance' | 'log.warnNoWork' | 'log.warnUnmarked' | 'log.warnStopPhoto' | 'log.warnNoPhotos'; step: number; blocking: boolean; count?: number }

/** What the review screen asks the foreman to fix. Blocking checks are the blueprint 5.3 rules; the rest are warnings. */
export function logChecks(log: LogInput, ctx: { workers: number; photos: number; incidentOpened: boolean }): LogCheck[] {
  const out: LogCheck[] = [];
  const present = log.attendance.filter((a) => a.status !== 'absent').length;
  if (log.incidentReported && !ctx.incidentOpened) out.push({ key: 'log.incidentNeeded', step: step('log.problems'), blocking: true });
  if (present === 0 && !log.noWorkReason?.trim()) out.push({ key: 'log.warnNoAttendance', step: step('log.review'), blocking: true });
  const unmarked = ctx.workers - log.attendance.length;
  if (unmarked > 0) out.push({ key: 'log.warnUnmarked', step: step('log.attendance'), blocking: false, count: unmarked });
  if (present > 0 && log.activities.length === 0) out.push({ key: 'log.warnNoWork', step: step('log.work'), blocking: false });
  if (log.weather.workStopped !== 'none' && ctx.photos === 0) out.push({ key: 'log.warnStopPhoto', step: step('log.photos'), blocking: false });
  else if (ctx.photos === 0) out.push({ key: 'log.warnNoPhotos', step: step('log.photos'), blocking: false });
  return out;
}
