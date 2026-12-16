/**
 * Adapter for the MSINGI Spring API (docs/api/spring-openapi.json). Pure functions only, so web and the field app
 * translate the same way and every mapping runs under Vitest.
 *
 * The Spring contract differs from ours mainly in casing (FOREMAN, DAILY_LOG), field names (progress vs
 * activities, uom vs qtyUnit), the error body (RFC 9457) and the sync envelope. See docs/SPRING_API.md.
 */
import { ERROR_CODES, type ApiError, type ErrorCode } from './errors.js';
import type { SyncResult } from './schemas/domain.js';
import { delayFlag } from './calc/delay.js';
import { plannedPct, rollUp } from './calc/progress.js';

/* ---------- errors ---------- */

/** RFC 9457 problem details as the Spring API sends them. */
export interface SpringProblem {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  code?: string;
  errors?: { field: string; message: string }[];
}

/** Spring codes that mean the same as one of ours. Anything else keeps the server's own message. */
const SPRING_CODES: Record<string, ErrorCode> = {
  SEPARATION_OF_DUTIES: 'author_cannot_approve',
  STALE_VERSION: 'conflict',
  HOLD_POINT: 'record_locked',
  VALIDATION_FAILED: 'validation_failed',
  BAD_CREDENTIALS: 'invalid_credentials',
  INVALID_CREDENTIALS: 'invalid_credentials',
  ACCOUNT_LOCKED: 'account_locked',
  TOO_MANY_REQUESTS: 'rate_limited',
};

const BY_STATUS: Record<number, ErrorCode> = { 400: 'validation_failed', 401: 'unauthenticated', 403: 'forbidden', 404: 'not_found', 409: 'conflict', 422: 'validation_failed', 429: 'rate_limited', 502: 'server_unreachable', 503: 'server_unreachable', 504: 'server_unreachable' };

/** Any error body (Spring problem details or our own shape) → our ApiError, so screens keep one error path. */
export function toApiError(body: unknown, status: number): ApiError {
  const b = (body ?? {}) as SpringProblem & Partial<ApiError>;
  if (b.errors?.length) {
    const fieldErrors: Record<string, string[]> = {};
    for (const e of b.errors) (fieldErrors[e.field] ??= []).push(e.message);
    return { code: 'validation_failed', message: b.detail ?? b.title ?? 'Some fields need fixing.', fieldErrors };
  }
  // Spring answers an endpoint it doesn't have with "No static resource api/v1/…". Say so in plain words.
  if (status === 404 && b.detail?.startsWith('No static resource')) {
    return { code: 'not_found', message: "This page needs a part of the Spring server that isn't built yet (see docs/SPRING_API.md)." };
  }
  const raw = b.code ?? '';
  const known = (ERROR_CODES as readonly string[]).includes(raw.toLowerCase()) ? (raw.toLowerCase() as ErrorCode) : undefined;
  const code = known ?? SPRING_CODES[raw.toUpperCase()] ?? BY_STATUS[status] ?? 'internal_error';
  return { code, message: b.detail ?? b.message ?? b.title ?? '', ...(b.fieldErrors ? { fieldErrors: b.fieldErrors } : {}) };
}

/* ---------- auth ---------- */

/** Spring takes one `login` (email or +254 phone), one `secret` (password or PIN) and, once enrolled, a `totp`. */
export function toSpringLogin(body: { email?: string; password?: string; totp?: string; phone?: string; pin?: string }): { login: string; secret: string; totp?: string } {
  // One box takes an email or a phone. Spring stores phones as +2547…, so 0712…, 254712… and +254 712… all become that.
  if (body.email) {
    const login = body.email.trim();
    const isPhone = /^[+\d][\d\s-]{8,}$/.test(login);
    return { login: login.includes('@') ? login.toLowerCase() : isPhone ? toE164(login) : login, secret: body.password ?? '', ...(body.totp ? { totp: body.totp } : {}) };
  }
  return { login: toE164(body.phone ?? ''), secret: body.pin ?? '' };
}

/** 0712…, 712…, 254712…, +254712… → +254712… (the Spring phone pattern). */
export function toE164(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  const local = digits.startsWith('254') ? digits.slice(3) : digits.startsWith('0') ? digits.slice(1) : digits;
  return `+254${local}`;
}

/* ---------- casing ---------- */

/** Enum-like fields that Spring sends in upper case and we keep in lower case. */
const ENUM_FIELDS = new Set(['status', 'trade', 'workerType', 'incidentType', 'severity', 'workStopped', 'progressMethod', 'role', 'ownership', 'payBasis', 'involvement']);
/** Spring field name → ours, where they differ. */
const RENAME: Record<string, string> = { uom: 'qtyUnit', expiresOn: 'expiresAt', incidentType: 'type', incidentFlag: 'incidentReported', returnComment: 'returnedComment' };

/** One pulled Spring row → our local shape: enum values lower-cased, differing names renamed. */
export function fromSpringRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  // Sync pulls carry raw database columns (project_id, worker_type), unlike the camelCase REST views.
  for (const [raw, v] of Object.entries(row)) {
    const k = raw.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
    const value = ENUM_FIELDS.has(k) && typeof v === 'string' ? v.toLowerCase() : v;
    out[RENAME[k] ?? k] = value;
  }
  return out;
}

/** project_id → projectId, one level deep plus arrays of objects (log lines). */
function camelKeys(row: Record<string, unknown>): Record<string, unknown> {
  const camel = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
  const fix = (v: unknown): unknown => (Array.isArray(v) ? v.map((x) => (x && typeof x === 'object' && !Array.isArray(x) ? camelKeys(x as Record<string, unknown>) : x)) : v);
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [camel(k), fix(v)]));
}

/** DAILY_LOG → daily_logs, ACTIVITY → activities: the local table names the field app reads. */
export function localEntity(entityType: string): string {
  const e = entityType.toLowerCase();
  return e.endsWith('y') ? `${e.slice(0, -1)}ies` : e.endsWith('s') ? e : `${e}s`;
}

/* ---------- daily log ---------- */

interface OurLog {
  id: string;
  siteId: string;
  logDate: string;
  weather: { morning: string; midday: string; afternoon: string; rainHours: number; workStopped: string; hoursLost: number; stoppageReason?: string };
  noWorkReason?: string;
  incidentReported?: boolean;
  notes?: string;
  attendance: { workerId: string; status: string; hours: number; overtimeHours?: number; overtimeNote?: string; activityId?: string; crew?: string }[];
  activities: { activityId: string; qtyDone?: number; pctStep?: number }[];
  materials: { materialId: string; storeId: string; qtyUsed: number; activityId?: string }[];
  equipment: { equipmentId: string; hoursUsed: number; idleHours?: number }[];
  submit?: boolean;
}

/** Our log (as the field app stores it) → Spring LogContent. */
export function toSpringLog(l: OurLog): Record<string, unknown> {
  const { rainHours, workStopped, hoursLost, ...weather } = l.weather;
  return {
    id: l.id,
    logDate: l.logDate,
    weather,
    rainHours,
    workStopped: workStopped.toUpperCase(),
    hoursLost,
    ...(l.noWorkReason ? { noWorkReason: l.noWorkReason } : {}),
    incidentFlag: !!l.incidentReported,
    ...(l.notes ? { notes: l.notes } : {}),
    attendance: l.attendance.map((a) => ({ workerId: a.workerId, status: a.status.toUpperCase(), hours: a.hours, overtimeHours: a.overtimeHours ?? 0, ...(a.overtimeNote ? { overtimeNote: a.overtimeNote } : {}), ...(a.activityId ? { activityId: a.activityId } : {}), ...(a.crew ? { crew: a.crew } : {}) })),
    progress: l.activities.map((a) => ({ activityId: a.activityId, ...(a.qtyDone !== undefined ? { qtyDone: a.qtyDone } : {}), ...(a.pctStep !== undefined ? { stepPct: String(a.pctStep) } : {}) })),
    materials: l.materials.map((m) => ({ materialId: m.materialId, storeId: m.storeId, qtyUsed: m.qtyUsed, ...(m.activityId ? { activityId: m.activityId } : {}) })),
    equipment: l.equipment.map((e) => ({ equipmentId: e.equipmentId, hoursUsed: e.hoursUsed, idleHours: e.idleHours ?? 0 })),
    submit: !!l.submit,
  };
}

/**
 * Spring LogView → the log shape the field app keeps. Line ids are not in LogView, so they are made from the
 * log id and the referenced id (stable across pulls, which is all the phone needs them for).
 */
export function fromSpringLog(v: Record<string, unknown>, syncVersion: number): Record<string, unknown> {
  const id = String(v.id);
  const weather = (v.weather ?? {}) as Record<string, string>;
  const lines = <T>(k: string) => (Array.isArray(v[k]) ? (v[k] as T[]) : []);
  return {
    id,
    siteId: v.siteId,
    logDate: v.logDate,
    status: String(v.status ?? 'draft').toLowerCase(),
    amendsLogId: v.amendsLogId ?? null,
    returnedComment: v.returnComment ?? null,
    warnings: lines<string>('warnings').map((message) => ({ message })),
    rowVersion: syncVersion,
    incidentReported: !!v.incidentFlag,
    ...(v.notes ? { notes: v.notes } : {}),
    ...(v.noWorkReason ? { noWorkReason: v.noWorkReason } : {}),
    weather: {
      morning: weather.morning ?? 'sunny',
      midday: weather.midday ?? 'sunny',
      afternoon: weather.afternoon ?? 'sunny',
      rainHours: Number(v.rainHours ?? 0),
      workStopped: String(v.workStopped ?? 'NONE').toLowerCase(),
      hoursLost: Number(v.hoursLost ?? 0),
      ...(weather.stoppageReason ? { stoppageReason: weather.stoppageReason } : {}),
    },
    attendance: lines<Record<string, unknown>>('attendance').map((a) => ({ ...a, id: `${id}:${String(a.workerId)}`, status: String(a.status).toLowerCase() })),
    activities: lines<Record<string, unknown>>('progress').map((p) => ({ id: `${id}:${String(p.activityId)}`, activityId: p.activityId, qtyDone: p.qtyDone ?? null, pctStep: p.stepPct === undefined ? null : Number(p.stepPct) })),
    materials: lines<Record<string, unknown>>('materials').map((m) => ({ ...m, id: `${id}:${String(m.materialId)}:${String(m.storeId)}` })),
    equipment: lines<Record<string, unknown>>('equipment').map((e) => ({ ...e, id: `${id}:${String(e.equipmentId)}` })),
  };
}

/* ---------- office log review ---------- */

/** Names the office screens show next to ids. LogView carries ids only, so the web app looks these up. */
export interface SpringLookups {
  siteName: string;
  users: Record<string, string>;
  workers: Record<string, { name: string; trade?: string }>;
  activities: Record<string, { name: string; uom?: string; plannedQty?: number }>;
  materials: Record<string, { name: string; uom?: string }>;
  equipment: Record<string, string>;
  incidents: { id: string; logId?: string; incidentType?: string; severity?: string; status?: string }[];
}

const UNKNOWN = '—';
const optNum = (v: unknown): number | null => (typeof v === 'number' ? v : null);
const lower = (v: unknown, fallback: string) => (typeof v === 'string' ? v.toLowerCase() : fallback);

/** Spring LogSummary → a row of the office log list. */
export function springLogSummary(s: Record<string, unknown>, siteName: string, users: Record<string, string>) {
  return {
    id: String(s.id),
    // LogSummary has ids only; the caller joins the site and author names.
    siteName: (s.siteName as string | undefined) ?? siteName,
    logDate: String(s.logDate),
    status: lower(s.status, 'draft'),
    authorId: String(s.authorId ?? ''),
    authorName: (s.authorName as string | undefined) ?? users[String(s.authorId)] ?? UNKNOWN,
    submittedAt: (s.submittedAt as string | undefined) ?? null,
    amendsLogId: (s.amendsLogId as string | undefined) ?? null,
    warningCount: optNum(s.warningCount),
    headcount: optNum(s.headcount),
    photoCount: optNum(s.photoCount),
  };
}

/** A photo the phone took → Spring PhotoInput (POST /sites/{siteId}/photos). The file follows as PUT /photos/{id}/file. */
export function toSpringPhoto(m: Record<string, unknown>) {
  const opt = (k: string, v: unknown) => (v === undefined || v === null ? {} : { [k]: v });
  return {
    id: String(m.id),
    ...opt('logId', m.logId), ...opt('activityId', m.activityId), ...opt('subjectId', m.refId),
    subjectType: String(m.purpose ?? 'progress').toUpperCase(),
    takenAt: String(m.takenAt),
    ...opt('lat', m.lat), ...opt('lng', m.lng),
  };
}

/** Spring PhotoView → a photo tile. A photo with no file bytes yet is still on its way from the phone. */
export const fromSpringPhoto = (p: Record<string, unknown>) => ({
  id: String(p.id),
  purpose: lower(p.subjectType, 'progress'),
  takenAt: String(p.takenAt ?? ''),
  lat: optNum(p.lat),
  lng: optNum(p.lng),
  uploadStatus: p.sizeBytes != null || p.downloadUrl ? 'uploaded' : 'pending',
});
const photosOf = (v: Record<string, unknown>) => (Array.isArray(v.photos) ? (v.photos as Record<string, unknown>[]).map(fromSpringPhoto) : []);

/** Spring LogView → the office review shape, with names joined from the lookups. */
export function springLogDetail(v: Record<string, unknown>, look: SpringLookups) {
  const l = fromSpringLog(v, 0) as ReturnType<typeof fromSpringLog> & {
    weather: { morning: string; midday: string; afternoon: string; rainHours: number; workStopped: string; hoursLost: number; stoppageReason?: string };
    attendance: Record<string, unknown>[];
    activities: { id: string; activityId: string; qtyDone: number | null; pctStep: number | null }[];
    materials: Record<string, unknown>[];
    equipment: Record<string, unknown>[];
    warnings: { message: string }[];
  };
  const id = String(v.id);
  const visitors = Array.isArray(v.visitors) ? (v.visitors as Record<string, unknown>[]).map((x) => String(x.name ?? Object.values(x).join(' '))).join(', ') : null;
  return {
    id,
    siteName: look.siteName,
    logDate: String(v.logDate),
    status: String(l.status),
    authorId: String(v.authorId ?? ''),
    authorName: look.users[String(v.authorId)] ?? UNKNOWN,
    approverName: v.approvedBy ? (look.users[String(v.approvedBy)] ?? UNKNOWN) : null,
    weather: l.weather,
    notes: (v.notes as string | undefined) ?? null,
    visitors: visitors || null,
    noWorkReason: (v.noWorkReason as string | undefined) ?? null,
    returnedComment: (v.returnComment as string | undefined) ?? null,
    amendmentReason: (v.amendmentReason as string | undefined) ?? null,
    warnings: l.warnings.map((w) => ({ code: 'warning', message: w.message })),
    attendance: l.attendance.map((a) => {
      const w = look.workers[String(a.workerId)];
      return { id: String(a.id), workerName: w?.name ?? UNKNOWN, trade: lower(w?.trade, ''), status: String(a.status), hours: Number(a.hours ?? 0), overtimeHours: Number(a.overtimeHours ?? 0), overtimeNote: (a.overtimeNote as string | undefined) ?? null };
    }),
    activities: l.activities.map((a) => {
      const act = look.activities[a.activityId];
      return { id: a.id, activityName: act?.name ?? UNKNOWN, qtyDone: a.qtyDone, qtyUnit: act?.uom ?? null, pctStep: a.pctStep, plannedQty: act?.plannedQty ?? null };
    }),
    materials: l.materials.map((m) => {
      const mat = look.materials[String(m.materialId)];
      return { id: String(m.id), materialName: mat?.name ?? UNKNOWN, unit: mat?.uom ?? '', qtyUsed: Number(m.qtyUsed) };
    }),
    equipment: l.equipment.map((e) => ({ id: String(e.id), equipmentName: look.equipment[String(e.equipmentId)] ?? UNKNOWN, hoursUsed: Number(e.hoursUsed ?? 0), idleHours: Number(e.idleHours ?? 0) })),
    photos: photosOf(v),
    incidents: look.incidents.filter((i) => i.logId === id).map((i) => ({ id: i.id, type: lower(i.incidentType, 'other'), severity: i.severity ? i.severity.toLowerCase() : null, status: lower(i.status, 'reported') })),
    issues: [] as { id: string; title: string; severity: string; status: string }[],
    amendments: [] as { id: string; status: string; amendmentReason: string }[],
  };
}

/* ---------- workers ---------- */

/** Our worker form → Spring CreateWorker. Consent and employer have no Spring field (docs/SPRING_API.md). */
export function toSpringWorker(w: { name: string; nationalId: string; phone?: string; mpesaPhone?: string; trade: string; grade?: string; workerType: string; consent?: boolean }, now = new Date()) {
  return {
    name: w.name.trim(),
    nationalId: w.nationalId.trim(),
    ...(w.phone ? { phone: toE164(w.phone) } : {}),
    // The form says "M-Pesa phone: if different", so a blank one means the worker's own phone gets paid.
    ...(w.mpesaPhone || w.phone ? { mpesaPhone: toE164(w.mpesaPhone || w.phone || '') } : {}),
    trade: w.trade.toUpperCase(),
    ...(w.grade ? { grade: w.grade } : {}),
    workerType: w.workerType.toUpperCase(),
    // The register form's tick box: the worker agreed to SMS and data use (Kenya DPA); Spring keeps when and which wording.
    ...(w.consent ? { consentGivenAt: now.toISOString(), consentVersion: WORKER_CONSENT_VERSION } : {}),
  };
}
/** Bump when the consent wording on the worker form changes. */
export const WORKER_CONSENT_VERSION = 'sms-data-2026-12';

/** Spring WorkerView → a row of the office worker register. Hidden fields (ID, phone, rates) stay null. */
export function fromSpringWorker(v: Record<string, unknown>) {
  return {
    id: String(v.id),
    name: String(v.name ?? ''),
    trade: lower(v.trade, ''),
    grade: (v.grade as string | undefined) ?? null,
    workerType: lower(v.workerType, ''),
    status: lower(v.status, 'active'),
    nationalId: (v.nationalId as string | undefined) ?? null,
    phone: (v.phone as string | undefined) ?? null,
    dailyRateKes: (v.dailyRateKes as number | undefined) ?? null,
    nextCertExpiry: null,
    inductions: [] as { siteId: string; inductedOn: string }[],
  };
}

/* ---------- people ---------- */

/** Our role names → Spring's; the rest only differ in case. */
const ROLE_TO_SPRING: Record<string, string> = { qs_accountant: 'ACCOUNTANT' };
export const toSpringRole = (role: string): string => ROLE_TO_SPRING[role] ?? role.toUpperCase();
export const fromSpringRole = (role: unknown): string => (role === 'ACCOUNTANT' ? 'qs_accountant' : lower(role, ''));

/** Spring UserView → a row of the office People list. Spring has no MFA, last sign-in or memberships per user. */
export function fromSpringUser(v: Record<string, unknown>) {
  return {
    id: String(v.id),
    name: String(v.name ?? ''),
    role: fromSpringRole(v.role),
    phone: (v.phone as string | null | undefined) ?? null,
    email: (v.email as string | null | undefined) ?? null,
    active: v.status !== 'DISABLED',
    mfa_enabled: v.totpEnabled === true,
    last_login_at: null,
    project_ids: [] as string[],
  };
}

/** Add person. Office staff need a password up front; site staff may get their first PIN by SMS code instead. */
export function toSpringNewUser(u: { name: string; role: string; contact: string; secret: string }) {
  const email = u.contact.includes('@');
  return {
    name: u.name.trim(),
    role: toSpringRole(u.role),
    ...(email ? { email: u.contact.trim().toLowerCase(), password: u.secret } : { phone: toE164(u.contact), ...(u.secret ? { pin: u.secret } : {}) }),
  };
}

/* ---------- owner portfolio ---------- */

/** What the web app fetched for one project; the card is built from these. */
export interface SpringProjectData {
  project: Record<string, unknown>;
  progressPct: number;
  activities: Record<string, unknown>[];
  siteIds: string[];
  /** LogSummary rows of every site, each with its siteId added. */
  logs: Record<string, unknown>[];
  incidents: Record<string, unknown>[];
  lostDays30d: number;
  today: string;
  /** Open high and critical issues, and the project's committed and spent money (GET /projects/{id}/costs). */
  highIssues: number;
  costs: { committedKes?: number; spentKes?: number };
}

/**
 * One portfolio card from Spring rows, with the dashboard's maths: planned % and delay flags per
 * activity rolled up by weight.
 */
export function springPortfolioCard(d: SpringProjectData) {
  const flags = d.activities.map((a) => {
    const start = (a.plannedStart as string | undefined) ?? null;
    const end = (a.plannedEnd as string | undefined) ?? null;
    const planned = plannedPct(start, end, d.today);
    const flag = delayFlag({ plannedPct: planned, actualPct: Number(a.progressPct ?? 0), plannedStart: start, plannedEnd: end, today: d.today, status: lower(a.status, 'not_started'), hasBlockingIssue: false });
    return { weight: Number(a.weight ?? 1), planned, flag };
  });
  const count = (f: string) => flags.filter((x) => x.flag === f).length;
  const loggedToday = new Set(d.logs.filter((l) => l.logDate === d.today).map((l) => String(l.siteId)));
  const card = {
    id: String(d.project.id),
    name: String(d.project.name ?? ''),
    endDate: (d.project.endDate as string | undefined) ?? null,
    actualPct: d.progressPct,
    plannedPct: rollUp(flags.map((x) => ({ weight: x.weight, pct: x.planned }))),
    delayed: count('delayed'),
    atRisk: count('at_risk'),
    blocked: count('blocked'),
    openIncidents: d.incidents.filter((i) => lower(i.status, '') !== 'closed').length,
    criticalIssues: d.highIssues,
    lostDays30d: d.lostDays30d,
    missingLogsToday: d.siteIds.filter((s) => !loggedToday.has(s)).length,
    budgetKes: (d.project.budgetKes as number | undefined) ?? null,
    spentKes: Number(d.costs.spentKes ?? 0),
    committedKes: Number(d.costs.committedKes ?? 0),
    waitingLogs: d.logs.filter((l) => lower(l.status, '') === 'submitted').length,
  };
  return { ...card, attention: card.blocked * 3 + card.delayed * 3 + card.openIncidents * 2 + card.atRisk + card.waitingLogs + card.missingLogsToday };
}

/** Cards ranked by attention, plus the "Needs my attention" queue. */
export function springPortfolio(cards: ReturnType<typeof springPortfolioCard>[]) {
  const total = (k: 'waitingLogs' | 'openIncidents') => cards.reduce((t, c) => t + c[k], 0);
  const attention = [
    { kind: 'logs', label: 'Daily logs waiting for approval', count: total('waitingLogs'), link: '/logs?status=submitted' },
    { kind: 'incidents', label: 'Open safety incidents', count: total('openIncidents'), link: '/safety' },
  ].filter((a) => a.count > 0);
  return { projects: [...cards].sort((a, b) => b.attention - a.attention), attention, money: null };
}

/* ---------- sync ---------- */

export interface OurPushRecord {
  entity: 'daily_log' | 'incident' | 'issue';
  baseVersion: number | null;
  data: Record<string, unknown>;
}

/** Our outbox records → Spring PushItems. The record id doubles as clientId, so a resend is recognised.
 *  A log's content always goes as CREATE / UPDATE; its SUBMIT is a second push (springSubmits), sent only once the
 *  content was accepted, so a conflicting edit can never submit the server's older copy. */
export function toSpringPush(records: OurPushRecord[]): Record<string, unknown>[] {
  return records
    .map((r) => {
      const id = String(r.data.id);
      const isLog = r.entity === 'daily_log';
      return {
        clientId: id,
        entityType: r.entity.toUpperCase(),
        operation: r.baseVersion === null ? 'CREATE' : 'UPDATE',
        siteId: r.data.siteId,
        entityId: id,
        ...(r.baseVersion !== null ? { baseSyncVersion: r.baseVersion } : {}),
        payload: isLog ? { ...toSpringLog(r.data as unknown as OurLog), submit: false } : r.entity === 'issue' ? toSpringIssue(r.data) : toSpringIncident(r.data),
      };
    });
}

/** A problem raised on the phone → Spring NewIssue (the PushItem payload for ISSUE). */
function toSpringIssue(d: Record<string, unknown>): Record<string, unknown> {
  return {
    id: d.id,
    siteId: d.siteId,
    title: d.title,
    ...(d.description ? { description: d.description } : {}),
    // Spring calls our "permits" AUTHORITY_PERMITS.
    category: d.category === 'permits' ? 'AUTHORITY_PERMITS' : String(d.category).toUpperCase(),
    severity: String(d.severity).toUpperCase(),
    ...(d.due ? { dueOn: d.due } : {}),
    ...(d.logId ? { logId: d.logId } : {}),
  };
}

function toSpringIncident(d: Record<string, unknown>): Record<string, unknown> {
  return {
    id: d.id,
    incidentType: String(d.type).toUpperCase(),
    ...(d.severity ? { severity: String(d.severity).toUpperCase() } : {}),
    occurredAt: d.occurredAt,
    description: d.description,
    ...(d.immediateAction ? { immediateAction: d.immediateAction } : {}),
    ...(d.logId ? { logId: d.logId } : {}),
  };
}

/** The SUBMIT's own clientId: the log id with its last 12 hex digits flipped. Still a UUID, never the log's id,
 *  and the same on every retry. */
export function submitClientId(id: string): string {
  const flip = (c: string) => {
    const n = parseInt(c, 16);
    return Number.isNaN(n) ? c : (15 - n).toString(16);
  };
  return id.slice(0, -12) + [...id.slice(-12)].map(flip).join('');
}

export interface SpringItemResult {
  clientId: string;
  status: string;
  entityId?: string;
  syncVersion?: number;
  code?: string;
  message?: string;
  conflictId?: string;
}

/** Second push: SUBMIT for each submitted log whose content the first push accepted. */
export function springSubmits(records: OurPushRecord[], first: SpringItemResult[]): Record<string, unknown>[] {
  const ok = new Set(first.filter((x) => okStatus(x.status)).map((x) => x.clientId));
  return records
    .filter((r) => r.entity === 'daily_log' && r.data.submit && ok.has(String(r.data.id)))
    .map((r) => ({ clientId: submitClientId(String(r.data.id)), entityType: 'DAILY_LOG', operation: 'SUBMIT', siteId: r.data.siteId, entityId: String(r.data.id) }));
}

const okStatus = (s: string) => ['accepted', 'applied', 'duplicate'].includes(s.toLowerCase());

/** One answer per record, from the results of both pushes. The first failure wins; the newest accepted
 *  syncVersion is always passed on, so the next edit is based on what the server now holds. */
export function fromSpringPush(records: OurPushRecord[], results: SpringItemResult[]): SyncResult[] {
  return records.map((r) => {
    const id = String(r.data.id);
    const wantSubmit = r.entity === 'daily_log' && !!r.data.submit;
    const xs = results.filter((y) => y.clientId === id || (wantSubmit && y.clientId === submitClientId(id)));
    const versions = xs.filter((x) => okStatus(x.status) && x.syncVersion !== undefined).map((x) => Number(x.syncVersion));
    const rowVersion = versions.length ? { rowVersion: Math.max(...versions) } : {};
    const x = xs.find((y) => !okStatus(y.status)) ?? (xs.length === (wantSubmit ? 2 : 1) ? xs[xs.length - 1] : undefined);
    if (!x) return { entity: r.entity, id, status: 'rejected', code: 'internal_error', message: 'The server did not answer for this record.', ...rowVersion };
    const status = x.status.toLowerCase();
    const mapped: SyncResult['status'] = status === 'conflict' ? 'conflict' : okStatus(status) ? 'accepted' : 'rejected';
    return {
      entity: r.entity,
      id,
      status: mapped,
      ...rowVersion,
      ...(x.code ? { code: toApiError({ code: x.code }, 400).code } : {}),
      ...(x.message ? { message: x.message } : {}),
      ...(x.conflictId ? { server: { conflictId: x.conflictId } } : {}),
    };
  });
}

export interface SpringPull {
  changes: { entityType: string; id: string; syncVersion: number; data: Record<string, unknown> }[];
  nextSince: number;
  hasMore: boolean;
}

/** Spring Pull → the grouped pull the phone store applies. Spring does not send stock balances in a pull. */
export function fromSpringPull(p: SpringPull): { token: string; more: boolean; changes: Record<string, Record<string, unknown>[]>; stock: [] } {
  const changes: Record<string, Record<string, unknown>[]> = {};
  for (const c of p.changes) {
    const entity = localEntity(c.entityType);
    const row = entity === 'daily_logs' ? fromSpringLog({ ...camelKeys(c.data), id: c.id }, c.syncVersion) : { ...fromSpringRow(c.data), id: c.id, rowVersion: c.syncVersion };
    (changes[entity] ??= []).push(row);
  }
  return { token: String(p.nextSince), more: p.hasMore, changes, stock: [] };
}

// ---------- Planning, safety and quality screens ----------

/** Spring ActivityView → a planning row, with planned % and delay flag from the same maths as the dashboard. */
export function springScheduleRow(a: Record<string, unknown>, today: string) {
  const start = (a.plannedStart as string | undefined) ?? null;
  const end = (a.plannedEnd as string | undefined) ?? null;
  const planned = plannedPct(start, end, today);
  const actual = Number(a.progressPct ?? 0);
  const status = lower(a.status, 'not_started');
  const flag = delayFlag({ plannedPct: planned, actualPct: actual, plannedStart: start, plannedEnd: end, today, status, hasBlockingIssue: false });
  const qty = a.plannedQty === undefined || a.plannedQty === null ? null : Number(a.plannedQty);
  return {
    id: String(a.id),
    code: String(a.code ?? ''),
    name: String(a.name ?? ''),
    phaseName: null,
    blockName: null,
    unitName: null,
    // The Gantt needs dates: an unscheduled activity is drawn as today.
    plannedStart: start ?? end ?? today,
    plannedEnd: end ?? start ?? today,
    plannedQty: qty === null ? '—' : String(qty),
    qtyUnit: String(a.uom ?? ''),
    status,
    qtyDone: qty === null ? '—' : String(Math.round(qty * actual) / 100),
    actualPct: String(actual),
    plannedPct: String(planned),
    flag: flag === 'at_risk' || flag === 'delayed' || flag === 'blocked' ? flag : null,
    causes: null,
  };
}

const SEVERITY_TO_SPRING: Record<string, string> = { medical: 'MEDICAL_TREATMENT' };
const SEVERITY_FROM_SPRING: Record<string, string> = { medical_treatment: 'medical' };
export const toSpringSeverity = (s: string) => SEVERITY_TO_SPRING[s] ?? s.toUpperCase();
const fromSpringSeverity = (s: unknown) => (typeof s === 'string' ? (SEVERITY_FROM_SPRING[s.toLowerCase()] ?? s.toLowerCase()) : null);

/** Spring IncidentView → the safety list row and detail. Spring does not list the people involved. */
export function fromSpringIncident(v: Record<string, unknown>, siteName: string, names: Map<string, string>) {
  return {
    id: String(v.id),
    siteName,
    type: lower(v.incidentType, ''),
    severity: fromSpringSeverity(v.severity),
    status: lower(v.status, 'reported'),
    occurredAt: String(v.occurredAt ?? ''),
    description: String(v.description ?? ''),
    reportedByName: names.get(String(v.reportedBy)) ?? '—',
    immediateAction: (v.immediateAction as string | undefined) ?? null,
    rootCause: (v.rootCause as string | undefined) ?? null,
    closedBy: (v.closedBy as string | undefined) ?? null,
    people: [] as { workerId: string; name: string }[],
    actions: (Array.isArray(v.actions) ? (v.actions as Record<string, unknown>[]) : []).map((a) => ({
      id: String(a.id),
      description: String(a.description ?? ''),
      ownerName: (a.ownerName as string | undefined) ?? names.get(String(a.ownerId)) ?? '—',
      due: String(a.dueOn ?? ''),
      preventive: a.actionType === 'PREVENTIVE',
      doneAt: (a.doneAt as string | undefined) ?? (a.status === 'DONE' ? 'done' : null),
    })),
    photos: photosOf(v),
  };
}

/** Our "add action" form → Spring AddAction. */
export const toSpringAction = (b: { description: string; ownerId: string; due: string; preventive: boolean }) => ({
  actionType: b.preventive ? 'PREVENTIVE' : 'CORRECTIVE',
  description: b.description,
  ownerId: b.ownerId,
  dueOn: b.due,
});

/** Spring InspectionView → the quality list row. Spring keeps a category and a result, not checklist items. */
export function fromSpringInspection(v: Record<string, unknown>, activityName: string | null, names: Map<string, string>) {
  return {
    id: String(v.id),
    checklist: lower(v.category, 'inspection'),
    result: lower(v.result, 'requested'),
    inspectedAt: String(v.inspectedAt ?? v.createdAt ?? ''),
    inspectedByName: (v.inspectedByName as string | undefined) ?? names.get(String(v.inspectedBy)) ?? '—',
    unitName: null,
    activityName: (v.activityName as string | undefined) ?? activityName,
    failedItems: 0,
  };
}

/** Stores and their balances (GET /sites/{id}/stores, /stores/{id}/balance) → the rows and stock snapshot the phone keeps.
 *  Spring's sync pull carries no stock, so the phone fetches this after each full pull. */
export function springStockSnapshot(stores: { id: string; siteId: string; name: string }[], balances: Map<string, Record<string, unknown>[]>) {
  const materials = new Map<string, Record<string, unknown>>();
  const stock: { storeId: string; materialId: string; balance: number }[] = [];
  for (const st of stores) {
    for (const b of balances.get(st.id) ?? []) {
      const id = String(b.materialId);
      materials.set(id, { id, code: String(b.code ?? ''), name: String(b.name ?? ''), unit: String(b.uom ?? ''), reorderLevel: b.reorderLevel === undefined || b.reorderLevel === null ? null : String(b.reorderLevel), rowVersion: 0 });
      stock.push({ storeId: st.id, materialId: id, balance: Number(b.qtyOnHand ?? 0) });
    }
  }
  return { stores: stores.map((s) => ({ id: s.id, siteId: s.siteId, name: s.name, rowVersion: 0 })), materials: [...materials.values()], stock };
}

/** Proposed GET /write-offs (WriteOffViewV2) → the office approval row. */
export function fromSpringWriteOff(v: Record<string, unknown>, look: { materials?: Map<string, { name: string; unit: string }>; stores?: Map<string, string>; users?: Map<string, string> } = {}) {
  const m = look.materials?.get(String(v.materialId));
  return {
    id: String(v.id),
    materialName: String(v.materialName ?? m?.name ?? '—'),
    unit: String(v.uom ?? m?.unit ?? ''),
    storeName: String(v.storeName ?? look.stores?.get(String(v.storeId)) ?? '—'),
    qty: Number(v.qty ?? 0),
    reason: String(v.reason ?? ''),
    requestedByName: String(v.requestedByName ?? look.users?.get(String(v.requestedBy)) ?? '—'),
    // WriteOffView has no date; the list keeps the server's order.
    createdAt: (v.requestedAt as string | undefined) ?? null,
  };
}

/** One forecast day as both apps show it. */
export interface DayForecast { date: string; rainMm: number | null; rainChancePct: number | null; maxTempC: number | null; risk: boolean; sensitiveActivities: string[] }
/** Daily rain at or above this (mm) is a likely stoppage for weather-sensitive work, when Spring gives no `rainRisk`. */
const HEAVY_RAIN_MM = 10;

/** Spring's Forecast (`GET /sites/{id}/forecast`). */
export function fromSpringForecast(raw: unknown): { days: DayForecast[]; warnings: string[]; stale: boolean; fetchedAt: string | null } {
  const r = (raw ?? {}) as { days?: Record<string, unknown>[]; warnings?: unknown[]; stale?: boolean; fetchedAt?: string };
  const n = (v: unknown) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
  const days = (r.days ?? []).filter((d) => typeof d.date === 'string').map((d) => {
    // ForecastDay.data has no schema; the live server sends Open-Meteo's daily names (checked 16 Dec 2026).
    const x = (d.data ?? {}) as Record<string, unknown>;
    const rainMm = n(x.rainMm ?? x.precipitation_sum);
    return {
      date: String(d.date),
      rainMm,
      rainChancePct: n(x.rainChancePct ?? x.precipitation_probability_max),
      maxTempC: n(x.maxTempC ?? x.temperature_2m_max),
      risk: typeof d.rainRisk === 'boolean' ? d.rainRisk : (rainMm ?? 0) >= HEAVY_RAIN_MM,
      sensitiveActivities: Array.isArray(d.sensitiveActivities) ? d.sensitiveActivities.map(String) : [],
    };
  });
  return { days, warnings: (r.warnings ?? []).map(String), stale: !!r.stale, fetchedAt: r.fetchedAt ?? null };
}
