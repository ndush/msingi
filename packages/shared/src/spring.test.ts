import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { fromSpringLog, fromSpringPull, fromSpringPush, springSubmits, submitClientId, fromSpringRow, localEntity, springLogDetail, springLogSummary, springPortfolio, springPortfolioCard, toSpringWorker, fromSpringWorker, toSpringRole, fromSpringRole, fromSpringUser, toSpringNewUser, toApiError, toE164, toSpringLog, toSpringLogin, toSpringPush, springScheduleRow, springStockSnapshot, fromSpringWriteOff, fromSpringIncident, toSpringAction, toSpringSeverity, fromSpringInspection, fromSpringForecast, toSpringPhoto, type OurPushRecord } from './spring.js';

const log = {
  id: 'l1', siteId: 's1', logDate: '2026-12-14', incidentReported: false, notes: 'Slab poured',
  weather: { morning: 'sunny', midday: 'light_rain', afternoon: 'sunny', rainHours: 1.5, workStopped: 'partial', hoursLost: 2 },
  attendance: [{ id: 'a1', workerId: 'w1', status: 'half_day', hours: 4, overtimeHours: 0 }],
  activities: [{ id: 'p1', activityId: 'act1', pctStep: 50 }, { id: 'p2', activityId: 'act2', qtyDone: 18 }],
  materials: [{ id: 'm1', materialId: 'cem', storeId: 'st1', qtyUsed: 10 }],
  equipment: [], submit: true,
};

describe('toApiError', () => {
  it('explains an endpoint the Spring server does not have', () => expect(toApiError({ status: 404, detail: 'No static resource api/v1/dashboard/portfolio.' }, 404)).toMatchObject({ code: 'not_found', message: expect.stringContaining("isn't built yet") }));
  it('says the server cannot be reached on a gateway error', () => expect(toApiError(null, 502).code).toBe('server_unreachable'));
  it.each([
    ['Spring validation → field errors', { title: 'Bad', errors: [{ field: 'pin', message: 'too short' }, { field: 'pin', message: 'digits only' }] }, 400, 'validation_failed', { pin: ['too short', 'digits only'] }],
    ['separation of duties → author_cannot_approve', { code: 'SEPARATION_OF_DUTIES', detail: 'You wrote this log.' }, 403, 'author_cannot_approve', undefined],
    ['stale version → conflict', { code: 'STALE_VERSION' }, 409, 'conflict', undefined],
    ['unknown code falls back to the status', { code: 'SOMETHING_NEW', detail: 'x' }, 404, 'not_found', undefined],
    ['our own shape passes through', { code: 'forbidden', message: 'no' }, 403, 'forbidden', undefined],
    ['empty body on a 500', null, 500, 'internal_error', undefined],
  ])('%s', (_n, body, status, code, fieldErrors) => {
    const e = toApiError(body, status);
    expect(e.code).toBe(code);
    expect(e.fieldErrors).toEqual(fieldErrors);
  });
  it('keeps the server message for the screen', () => expect(toApiError({ code: 'HOLD_POINT', detail: 'Inspection needed first.' }, 409).message).toBe('Inspection needed first.'));
});

describe('login and phones', () => {
  it.each([['0711000001'], ['711000001'], ['254711000001'], ['+254 711 000 001']])('%s → +254711000001', (p) => expect(toE164(p)).toBe('+254711000001'));
  it('field login sends phone + PIN as login + secret', () => expect(toSpringLogin({ phone: '0711000001', pin: '2580' })).toEqual({ login: '+254711000001', secret: '2580' }));
  it('office login sends email + password', () => expect(toSpringLogin({ email: ' PM@Demo.co.ke ', password: 'pw' })).toEqual({ login: 'pm@demo.co.ke', secret: 'pw' }));
  it.each(['254710560190', '0710560190', '+254 710 560 190', '0710-560-190'])('a phone in the one login box (%s) goes as +254', (typed) =>
    expect(toSpringLogin({ email: ` ${typed} `, password: 'pw' })).toEqual({ login: '+254710560190', secret: 'pw' }));
});

describe('rows and entities', () => {
  it.each([['DAILY_LOG', 'daily_logs'], ['ACTIVITY', 'activities'], ['WORKER', 'workers'], ['SITE', 'sites'], ['ACTIVITY_FLAGS', 'activity_flags']])('%s → %s', (a, b) => expect(localEntity(a)).toBe(b));
  it('lower-cases enum fields and renames differing names', () => {
    expect(fromSpringRow({ id: 'x', status: 'NOT_STARTED', uom: 'm2', name: 'Blockwork KEEP', expiresOn: '2027-01-01' })).toEqual({ id: 'x', status: 'not_started', qtyUnit: 'm2', name: 'Blockwork KEEP', expiresAt: '2027-01-01' });
  });
});

describe('push', () => {
  const records: OurPushRecord[] = [
    { entity: 'daily_log', baseVersion: null, data: log },
    { entity: 'incident', baseVersion: 3, data: { id: 'i1', siteId: 's1', type: 'near_miss', occurredAt: '2026-12-14T08:00:00Z', description: 'Plank fell' } },
    { entity: 'issue', baseVersion: null, data: { id: 'q1', siteId: 's1', title: 'No water', description: 'Tank empty', category: 'permits', severity: 'high', due: '2026-12-15' } },
  ];

  it('maps records to Spring push items', () => {
    const items = toSpringPush(records);
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({ clientId: 'l1', entityType: 'DAILY_LOG', operation: 'CREATE', siteId: 's1', entityId: 'l1' });
    expect(items[0]).not.toHaveProperty('baseSyncVersion');
    expect(items[0]?.payload).toMatchObject({
      workStopped: 'PARTIAL', rainHours: 1.5, hoursLost: 2, weather: { morning: 'sunny', midday: 'light_rain', afternoon: 'sunny' }, incidentFlag: false,
      attendance: [{ workerId: 'w1', status: 'HALF_DAY', hours: 4, overtimeHours: 0 }],
      progress: [{ activityId: 'act1', stepPct: '50' }, { activityId: 'act2', qtyDone: 18 }],
      materials: [{ materialId: 'cem', storeId: 'st1', qtyUsed: 10 }], submit: false,
    });
    expect(items[1]).toMatchObject({ entityType: 'INCIDENT', operation: 'UPDATE', baseSyncVersion: 3, payload: { incidentType: 'NEAR_MISS', description: 'Plank fell' } });
    expect(items[2]).toMatchObject({ entityType: 'ISSUE', operation: 'CREATE', payload: { id: 'q1', siteId: 's1', title: 'No water', description: 'Tank empty', category: 'AUTHORITY_PERMITS', severity: 'HIGH', dueOn: '2026-12-15' } });
    expect(check(items[2]?.payload, { $ref: '#/components/schemas/NewIssue' })).toEqual([]);
  });

  it('maps results back to the records', () => {
    const out = fromSpringPush(records, [
      { clientId: 'l1', status: 'ACCEPTED', entityId: 'l1', syncVersion: 40 },
      { clientId: submitClientId('l1'), status: 'ACCEPTED', entityId: 'l1', syncVersion: 41 },
      { clientId: 'i1', status: 'CONFLICT', conflictId: 'c9' },
      { clientId: 'q1', status: 'ACCEPTED', entityId: 'q1', syncVersion: 5 },
    ]);
    expect(out).toEqual([
      { entity: 'daily_log', id: 'l1', status: 'accepted', rowVersion: 41 },
      { entity: 'incident', id: 'i1', status: 'conflict', server: { conflictId: 'c9' } },
      { entity: 'issue', id: 'q1', status: 'accepted', rowVersion: 5 },
    ]);
  });

  it('a record the server skipped is not silently marked sent', () => {
    expect(fromSpringPush(records.slice(0, 1), [])[0]?.status).toBe('rejected');
  });

  // The bug found in the browser test (14 Dec 2026): every save after the first was sent as a CREATE or SUBMIT
  // the server could not apply, and the log stayed a draft behind 11 conflicts.
  const uuid = '950fe114-587b-4425-9985-be634ff3642d';
  const submitted: OurPushRecord = { entity: 'daily_log', baseVersion: 9, data: { ...log, id: uuid, submit: true } };

  it('a submitted log sends its content as UPDATE, then SUBMIT only after the content is accepted', () => {
    expect(toSpringPush([submitted])[0]).toMatchObject({ operation: 'UPDATE', baseSyncVersion: 9, payload: { submit: false } });
    expect(springSubmits([submitted], [{ clientId: uuid, status: 'ACCEPTED', syncVersion: 10 }])).toEqual([
      { clientId: submitClientId(uuid), entityType: 'DAILY_LOG', operation: 'SUBMIT', siteId: 's1', entityId: uuid },
    ]);
    expect(springSubmits([submitted], [{ clientId: uuid, status: 'CONFLICT', conflictId: 'c1' }])).toEqual([]);
    expect(springSubmits([{ ...submitted, data: { ...submitted.data, submit: false } }], [{ clientId: uuid, status: 'ACCEPTED' }])).toEqual([]);
  });

  it('the submit clientId is a different, stable UUID', () => {
    expect(submitClientId(uuid)).toBe('950fe114-587b-4425-9985-419cb00c9bd2');
    expect(submitClientId(uuid)).toBe(submitClientId(uuid));
  });

  it('a rejected submit keeps the content version, so the next edit is not a false conflict', () => {
    const [r] = fromSpringPush([submitted], [
      { clientId: uuid, status: 'ACCEPTED', syncVersion: 10 },
      { clientId: submitClientId(uuid), status: 'REJECTED', code: 'PHOTO_REQUIRED', message: 'A stoppage needs a photo' },
    ]);
    expect(r).toMatchObject({ status: 'rejected', rowVersion: 10, message: 'A stoppage needs a photo' });
  });

  it('accepted content with a missing submit answer is not marked sent', () => {
    expect(fromSpringPush([submitted], [{ clientId: uuid, status: 'ACCEPTED', syncVersion: 10 }])[0]).toMatchObject({ status: 'rejected', code: 'internal_error', rowVersion: 10 });
  });
});

describe('pull', () => {
  it('groups changes by local table and converts logs to the phone shape', () => {
    const p = fromSpringPull({
      nextSince: 120, hasMore: true,
      changes: [
        { entityType: 'WORKER', id: 'w1', syncVersion: 100, data: { name: 'Amani', trade: 'MASON', status: 'ACTIVE' } },
        { entityType: 'DAILY_LOG', id: 'l1', syncVersion: 119, data: { siteId: 's1', logDate: '2026-12-14', status: 'SUBMITTED', workStopped: 'FULL', rainHours: 6, hoursLost: 8, weather: { morning: 'heavy_rain' }, attendance: [{ workerId: 'w1', status: 'ABSENT', hours: 0 }], progress: [{ activityId: 'a1', stepPct: '25' }], warnings: ['Cement high'] } },
      ],
    });
    expect(p.token).toBe('120');
    expect(p.more).toBe(true);
    expect(p.changes.workers).toEqual([{ id: 'w1', name: 'Amani', trade: 'mason', status: 'active', rowVersion: 100 }]);
    expect(p.changes.daily_logs?.[0]).toMatchObject({
      id: 'l1', status: 'submitted', rowVersion: 119, warnings: [{ message: 'Cement high' }],
      weather: { morning: 'heavy_rain', midday: 'sunny', workStopped: 'full', rainHours: 6, hoursLost: 8 },
      attendance: [{ id: 'l1:w1', workerId: 'w1', status: 'absent', hours: 0 }],
      activities: [{ id: 'l1:a1', activityId: 'a1', qtyDone: null, pctStep: 25 }],
    });
  });

  it('a pulled log round-trips back to the same Spring payload', () => {
    const pulled = fromSpringLog({ ...toSpringLog(log), siteId: 's1' }, 5);
    expect(pulled).toMatchObject({ weather: { workStopped: 'partial', rainHours: 1.5 }, attendance: [{ status: 'half_day' }] });
  });
});

describe('optional fields and defaults', () => {
  it('carries every optional log and incident field', () => {
    const [l, i] = toSpringPush([
      { entity: 'daily_log', baseVersion: 2, data: { ...log, submit: false, noWorkReason: 'Holiday', incidentReported: true, notes: undefined,
        weather: { ...log.weather, stoppageReason: 'Rain' },
        attendance: [{ workerId: 'w1', status: 'present', hours: 8, overtimeNote: 'Pour', activityId: 'a1', crew: 'B' }],
        materials: [{ materialId: 'm', storeId: 's', qtyUsed: 1, activityId: 'a1' }], equipment: [{ equipmentId: 'e1', hoursUsed: 3 }] } },
      { entity: 'incident', baseVersion: null, data: { id: 'i2', siteId: 's1', type: 'injury', severity: 'first_aid', immediateAction: 'Cleaned', logId: 'l1', occurredAt: 'x', description: 'Cut' } },
    ]);
    expect(l).toMatchObject({ operation: 'UPDATE', payload: { noWorkReason: 'Holiday', incidentFlag: true, weather: { stoppageReason: 'Rain' },
      attendance: [{ overtimeHours: 0, overtimeNote: 'Pour', activityId: 'a1', crew: 'B' }], materials: [{ activityId: 'a1' }], equipment: [{ equipmentId: 'e1', hoursUsed: 3, idleHours: 0 }] } });
    expect(l?.payload).not.toHaveProperty('notes');
    expect(i).toMatchObject({ operation: 'CREATE', payload: { severity: 'FIRST_AID', immediateAction: 'Cleaned', logId: 'l1' } });
  });

  it('fills a sparse pulled log with safe defaults', () => {
    expect(fromSpringLog({ id: 'l9', notes: 'n', noWorkReason: 'r', weather: { stoppageReason: 'Flood' }, materials: [{ materialId: 'm', storeId: 's' }], equipment: [{ equipmentId: 'e' }] }, 1)).toMatchObject({
      status: 'draft', amendsLogId: null, returnedComment: null, warnings: [], notes: 'n', noWorkReason: 'r',
      weather: { morning: 'sunny', rainHours: 0, workStopped: 'none', hoursLost: 0, stoppageReason: 'Flood' },
      attendance: [], materials: [{ id: 'l9:m:s' }], equipment: [{ id: 'l9:e' }],
    });
  });

  it.each([
    ['DUPLICATE', 'accepted'], ['APPLIED', 'accepted'], ['REJECTED', 'rejected'],
  ])('result status %s → %s', (status, mapped) => {
    const [r] = fromSpringPush([{ entity: 'daily_log', baseVersion: null, data: { ...log, submit: false } }], [{ clientId: 'l1', status, code: 'STALE_VERSION', message: 'Old copy' }]);
    expect(r).toMatchObject({ status: mapped, code: 'conflict', message: 'Old copy' });
  });

  it('office login with no password sends an empty secret, and non-text enum values pass through', () => {
    expect(toSpringLogin({ email: 'a@b.co' })).toEqual({ login: 'a@b.co', secret: '' });
    expect(toSpringLogin({})).toEqual({ login: '+254', secret: '' });
    expect(fromSpringRow({ status: null })).toEqual({ status: null });
  });

  it('error bodies without text still give a code', () => {
    expect(toApiError({ errors: [{ field: 'x', message: 'bad' }] }, 400).message).toBe('Some fields need fixing.');
    expect(toApiError({ title: 'Nope' }, 418)).toEqual({ code: 'internal_error', message: 'Nope' });
    expect(toApiError({ code: 'forbidden', fieldErrors: { a: ['b'] } }, 403).fieldErrors).toEqual({ a: ['b'] });
  });
});

/* ---------- contract: what we send must fit docs/api/spring-openapi.json ---------- */

type Schema = { $ref?: string; type?: string; properties?: Record<string, Schema>; required?: string[]; pattern?: string; items?: Schema; additionalProperties?: unknown };
const load = (f: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../docs/api/${f}`, import.meta.url)), 'utf8')) as { components: { schemas: Record<string, Schema> } };
// Today's spec, plus the additions we asked the Spring team for that it does not have yet (docs/api/spring-openapi-proposed.json).
const spec = load('spring-openapi.json');
spec.components.schemas = { ...load('spring-openapi-proposed.json').components.schemas, ...spec.components.schemas };

/** Small structural check: known fields only, required present, string patterns met. Returns the problems. */
function check(value: unknown, schema: Schema, path = '$'): string[] {
  const s = schema.$ref ? spec.components.schemas[schema.$ref.split('/').pop() ?? ''] ?? {} : schema;
  if (Array.isArray(value)) return s.items ? value.flatMap((v, i) => check(v, s.items as Schema, `${path}[${i}]`)) : [];
  if (value && typeof value === 'object' && s.properties) {
    const obj = value as Record<string, unknown>;
    const unknown = Object.keys(obj).filter((k) => !(k in (s.properties ?? {}))).map((k) => `${path}.${k} is not in the spec`);
    const missing = (s.required ?? []).filter((k) => obj[k] === undefined).map((k) => `${path}.${k} is required`);
    const nested = Object.entries(obj).flatMap(([k, v]) => (s.properties?.[k] ? check(v, s.properties[k] as Schema, `${path}.${k}`) : []));
    return [...unknown, ...missing, ...nested];
  }
  if (typeof value === 'string' && s.pattern && !new RegExp(`^(?:${s.pattern})$`).test(value)) return [`${path} "${value}" does not match ${s.pattern}`];
  return [];
}

describe('proposed endpoints (docs/api/spring-openapi-proposed.json)', () => {
  const names = new Map([['u1', 'TEST foreman']]);
  it('samples fit the proposed schemas', () => {
    expect(check(LOG_V2, { $ref: '#/components/schemas/LogSummaryV2' })).toEqual([]);
    expect(check(WRITE_OFF, { $ref: '#/components/schemas/WriteOffViewV2' })).toEqual([]);
    expect(check(ACTION, { $ref: '#/components/schemas/ActionViewV2' })).toEqual([]);
    expect(check(STOCK, { $ref: '#/components/schemas/StockLine' })).toEqual([]);
    expect(check({ periodStart: '2026-12-14', periodEnd: '2026-12-14' }, { $ref: '#/components/schemas/UpdatePeriod' })).toEqual([]);
    expect(check({ status: 'CLOSED' }, { $ref: '#/components/schemas/UpdateProjectStatus' })).toEqual([]);
  });
  it('a queue row uses the names and counts the server sends', () => {
    expect(springLogSummary(LOG_V2, 'ignored', {})).toMatchObject({ siteName: 'TEST site 2', authorName: 'TEST foreman', headcount: 1, photoCount: 0, warningCount: 2, submittedAt: '2026-12-14T09:30:00Z' });
  });
  it('incident actions, write-offs, portfolio cards and stock lines map to our shapes', () => {
    expect(fromSpringIncident({ id: 'i1', actions: [ACTION, { ...ACTION, id: 'a2', status: 'DONE', actionType: 'CORRECTIVE', ownerName: undefined }] }, 's', names).actions).toEqual([
      { id: 'a1', description: 'Tie boards', ownerName: 'TEST foreman', due: '2026-12-20', preventive: true, doneAt: null },
      { id: 'a2', description: 'Tie boards', ownerName: 'TEST foreman', due: '2026-12-20', preventive: false, doneAt: 'done' },
    ]);
    expect(fromSpringWriteOff(WRITE_OFF)).toEqual({ id: 'w1', materialName: 'Cement', unit: 'bag', storeName: 'Main store', qty: 2, reason: 'Wet', requestedByName: 'Mary', createdAt: '2026-12-14T08:00:00Z' });
    // Today's WriteOffView has ids only: names come from the lookups.
    const live = { id: 'w2', storeId: 'st1', materialId: 'm1', qty: 1, reason: 'Torn', status: 'PENDING', requestedBy: 'u2' };
    expect(check(live, { $ref: '#/components/schemas/WriteOffView' })).toEqual([]);
    expect(fromSpringWriteOff(live, { materials: new Map([['m1', { name: 'Cement', unit: 'bag' }]]), stores: new Map([['st1', 'Main store']]), users: new Map([['u2', 'Mary']]) })).toEqual({ id: 'w2', materialName: 'Cement', unit: 'bag', storeName: 'Main store', qty: 1, reason: 'Torn', requestedByName: 'Mary', createdAt: null });
  });
});

const LOG_V2 = { id: 'l1', siteId: 's2', siteName: 'TEST site 2', logDate: '2026-12-14', status: 'SUBMITTED', authorId: 'u1', authorName: 'TEST foreman', headcount: 1, photoCount: 0, warningCount: 2, submittedAt: '2026-12-14T09:30:00Z' };
const WRITE_OFF = { id: 'w1', storeId: 'st1', storeName: 'Main store', materialId: 'm1', materialName: 'Cement', uom: 'bag', qty: 2, reason: 'Wet', status: 'REQUESTED', requestedBy: 'u2', requestedByName: 'Mary', requestedAt: '2026-12-14T08:00:00Z' };
const ACTION = { id: 'a1', actionType: 'PREVENTIVE', description: 'Tie boards', ownerId: 'u1', ownerName: 'TEST foreman', dueOn: '2026-12-20', status: 'OPEN' };
const STOCK = { storeId: 'st1', storeName: 'Main store', siteId: 's1', materialId: 'm1', code: 'CEM', name: 'Cement', uom: 'bag', qtyOnHand: 40, reorderLevel: 50 };

describe('stock for the phone', () => {
  it('turns stores and balances into store and material rows plus the stock snapshot', () => {
    const snap = springStockSnapshot([{ id: 'st1', siteId: 's1', name: 'Main store' }], new Map([['st1', [{ materialId: 'm1', code: 'CEM', name: 'Cement', uom: 'bag', qtyOnHand: 40, reorderLevel: 50 }, { materialId: 'm2', name: 'Sand' }]]]));
    expect(snap.stores).toEqual([{ id: 'st1', siteId: 's1', name: 'Main store', rowVersion: 0 }]);
    expect(snap.materials).toEqual([
      { id: 'm1', code: 'CEM', name: 'Cement', unit: 'bag', reorderLevel: '50', rowVersion: 0 },
      { id: 'm2', code: '', name: 'Sand', unit: '', reorderLevel: null, rowVersion: 0 },
    ]);
    expect(snap.stock).toEqual([{ storeId: 'st1', materialId: 'm1', balance: 40 }, { storeId: 'st1', materialId: 'm2', balance: 0 }]);
  });
});

describe('planning, safety and quality', () => {
  it('a schedule row gets planned % and a delay flag from the shared maths', () => {
    const row = springScheduleRow({ id: 'a1', code: 'BW', name: 'Blockwork', plannedStart: '2026-12-01', plannedEnd: '2026-12-10', plannedQty: 200, uom: 'm2', status: 'IN_PROGRESS', progressPct: 10 }, '2026-12-10');
    expect(row).toMatchObject({ id: 'a1', status: 'in_progress', plannedPct: '100', actualPct: '10', qtyDone: '20', qtyUnit: 'm2', flag: 'delayed' });
    expect(springScheduleRow({ id: 'a2', name: 'Roof', status: 'NOT_STARTED' }, '2026-12-10')).toMatchObject({ plannedStart: '2026-12-10', plannedEnd: '2026-12-10', plannedQty: '—', flag: null });
  });

  it('incidents and inspections read in our shape, with names looked up', () => {
    const names = new Map([['u1', 'TEST foreman']]);
    expect(fromSpringIncident({ id: 'i1', incidentType: 'NEAR_MISS', severity: 'MEDICAL_TREATMENT', status: 'REPORTED', reportedBy: 'u1', occurredAt: 't', description: 'd' }, 'TEST site', names))
      .toMatchObject({ type: 'near_miss', severity: 'medical', status: 'reported', reportedByName: 'TEST foreman', siteName: 'TEST site', actions: [] });
    expect(fromSpringIncident({ id: 'i2' }, 's', names)).toMatchObject({ severity: null, reportedByName: '—', status: 'reported' });
    expect(fromSpringInspection({ id: 'x', category: 'HOLD_POINT', result: 'PASS', inspectedBy: 'u1', inspectedAt: 't' }, 'Slab', names)).toMatchObject({ checklist: 'hold_point', result: 'pass', inspectedByName: 'TEST foreman', activityName: 'Slab' });
    expect(fromSpringInspection({ id: 'y', createdAt: 'c' }, null, names)).toMatchObject({ result: 'requested', inspectedAt: 'c', checklist: 'inspection' });
  });
});

describe('contract with the Spring OpenAPI spec', () => {
  it('triage and new incident action fit Triage and AddAction', () => {
    for (const s of ['none', 'first_aid', 'medical', 'lost_time', 'serious', 'fatal']) expect(check({ severity: toSpringSeverity(s), rootCause: 'r' }, { $ref: '#/components/schemas/Triage' })).toEqual([]);
    for (const preventive of [true, false]) expect(check(toSpringAction({ description: 'Tie boards', ownerId: '6ee2cf27-7d76-4cc8-a7a8-0001deaf6e60', due: '2026-12-20', preventive }), { $ref: '#/components/schemas/AddAction' })).toEqual([]);
  });

  it('push items and their log / incident payloads fit PushItem, LogContent and ReportIncident', () => {
    const items = toSpringPush([
      { entity: 'daily_log', baseVersion: 4, data: { ...log, noWorkReason: 'n', attendance: [{ workerId: 'w', status: 'present', hours: 8, overtimeNote: 'x', activityId: 'a', crew: 'c' }], equipment: [{ equipmentId: 'e', hoursUsed: 1 }] } },
      { entity: 'incident', baseVersion: null, data: { id: 'i', siteId: 's', type: 'near_miss', severity: 'first_aid', occurredAt: 't', description: 'd', immediateAction: 'a', logId: 'l' } },
    ]);
    expect(check({ items }, { $ref: '#/components/schemas/Push' })).toEqual([]);
    expect(check(items[0]?.payload, { $ref: '#/components/schemas/LogContent' })).toEqual([]);
    const submits = springSubmits([{ entity: 'daily_log', baseVersion: 4, data: { ...log, id: '950fe114-587b-4425-9985-be634ff3642d' } }], [{ clientId: '950fe114-587b-4425-9985-be634ff3642d', status: 'ACCEPTED' }]);
    expect(check({ items: submits }, { $ref: '#/components/schemas/Push' })).toEqual([]);
    expect(check(items[1]?.payload, { $ref: '#/components/schemas/ReportIncident' })).toEqual([]);
  });

  it('login fits LoginRequest', () => {
    expect(check(toSpringLogin({ phone: '0711000001', pin: '2580' }), { $ref: '#/components/schemas/LoginRequest' })).toEqual([]);
  });

  it('a blank M-Pesa phone pays the worker\'s own phone', () => {
    expect(toSpringWorker({ name: 'J', nationalId: '1', phone: '0798000001', trade: 'mason', workerType: 'casual' })).toMatchObject({ mpesaPhone: '+254798000001' });
    expect(toSpringWorker({ name: 'J', nationalId: '1', trade: 'mason', workerType: 'casual' })).not.toHaveProperty('mpesaPhone');
    expect(toSpringWorker({ name: 'J', nationalId: '1', trade: 'mason', workerType: 'casual', consent: true }, new Date('2026-12-15T08:00:00Z'))).toMatchObject({ consentGivenAt: '2026-12-15T08:00:00.000Z', consentVersion: 'sms-data-2026-12' });
  });

  it('worker register, induction and rate fit CreateWorker, CreateInduction and UpdateWorker', () => {
    for (const workerType of ['casual', 'permanent', 'subcontractor']) {
      const body = toSpringWorker({ name: 'John', nationalId: '8888888', phone: '0711000001', mpesaPhone: '254112000000', trade: 'steel_fixer', grade: 'A', workerType });
      expect(check(body, { $ref: '#/components/schemas/CreateWorker' })).toEqual([]);
    }
    expect(check({ siteId: 's', inductedOn: '2026-12-14' }, { $ref: '#/components/schemas/CreateInduction' })).toEqual([]);
    expect(check({ dailyRateKes: 1200, overtimeRateKes: 200 }, { $ref: '#/components/schemas/UpdateWorker' })).toEqual([]);
    // The two errors the user saw before the fix:
    expect(check({ name: 'John', nationalId: '8888888', phone: '0711000001', trade: 'mason', workerType: 'casual' }, { $ref: '#/components/schemas/CreateWorker' })).toHaveLength(2);
  });

  it('add person fits CreateUser', () => {
    for (const role of ['owner', 'project_manager', 'site_engineer', 'foreman', 'storekeeper', 'safety_officer', 'qs_accountant', 'subcontractor', 'client_viewer']) {
      expect(check(toSpringNewUser({ name: 'P', role, contact: '0712000001', secret: '4821' }), { $ref: '#/components/schemas/CreateUser' })).toEqual([]);
    }
    expect(check(toSpringNewUser({ name: 'B', role: 'qs_accountant', contact: 'b@x.co.ke', secret: 'long-password-1' }), { $ref: '#/components/schemas/CreateUser' })).toEqual([]);
  });

  it('new project and its first site fit CreateProject and CreateSite', () => {
    expect(check({ name: 'Kitengela', startDate: '2026-12-30', endDate: '2027-01-08', budgetKes: 20000 }, { $ref: '#/components/schemas/CreateProject' })).toEqual([]);
    expect(check({ name: 'Plot A' }, { $ref: '#/components/schemas/CreateSite' })).toEqual([]);
    // What the form used to send: Spring has no location or status on create.
    expect(check({ name: 'x', location: null, status: 'active' }, { $ref: '#/components/schemas/CreateProject' })).toHaveLength(2);
  });

  it('the checker itself catches a wrong field and a wrong enum', () => {
    expect(check({ items: [{ clientId: 'x', entityType: 'TASK', operation: 'CREATE', extra: 1 }] }, { $ref: '#/components/schemas/Push' })).toEqual([
      '$.items[0].extra is not in the spec',
      '$.items[0].entityType "TASK" does not match DAILY_LOG|INCIDENT|PHOTO|ISSUE',
    ]);
  });
});

describe('office log review', () => {
  const look = {
    siteName: 'Mombasa',
    users: { u1: 'Juma', u2: 'Agnes' },
    workers: { w1: { name: 'Otieno', trade: 'MASON' } },
    activities: { a1: { name: 'Blockwork', uom: 'm2', plannedQty: 120 } },
    materials: { m1: { name: 'Cement', uom: 'bag' } },
    equipment: { e1: 'Mixer' },
    incidents: [{ id: 'i1', logId: 'L1', incidentType: 'NEAR_MISS', status: 'REPORTED' }, { id: 'i2', logId: 'other' }],
  };

  it('joins names onto a LogView and lower-cases values', () => {
    const d = springLogDetail(
      {
        id: 'L1', siteId: 's1', logDate: '2026-12-10', status: 'SUBMITTED', authorId: 'u1', approvedBy: 'u2',
        weather: { morning: 'sunny', midday: 'light_rain', afternoon: 'sunny' }, rainHours: 1, workStopped: 'PARTIAL', hoursLost: 2,
        visitors: [{ name: 'County inspector' }], warnings: ['Cement is high'],
        attendance: [{ workerId: 'w1', status: 'HALF_DAY', hours: 4 }, { workerId: 'w9', status: 'PRESENT', hours: 8 }],
        progress: [{ activityId: 'a1', qtyDone: 18 }, { activityId: 'a9', stepPct: '50' }],
        materials: [{ materialId: 'm1', storeId: 'st1', qtyUsed: 10 }],
        equipment: [{ equipmentId: 'e1', hoursUsed: 6 }],
        photos: [{ id: 'p1', subjectType: 'PROGRESS', takenAt: '2026-12-10T09:00:00Z', lat: -1.3, sizeBytes: 900 }, { id: 'p2', takenAt: '2026-12-10T10:00:00Z' }],
      },
      look,
    );
    expect(d).toMatchObject({ siteName: 'Mombasa', status: 'submitted', authorId: 'u1', authorName: 'Juma', approverName: 'Agnes', visitors: 'County inspector' });
    expect(d.weather).toMatchObject({ midday: 'light_rain', workStopped: 'partial', hoursLost: 2 });
    expect(d.warnings).toEqual([{ code: 'warning', message: 'Cement is high' }]);
    expect(d.attendance.map((a) => [a.workerName, a.trade, a.status])).toEqual([['Otieno', 'mason', 'half_day'], ['—', '', 'present']]);
    expect(d.activities.map((a) => [a.activityName, a.qtyDone, a.qtyUnit, a.plannedQty, a.pctStep])).toEqual([['Blockwork', 18, 'm2', 120, null], ['—', null, null, null, 50]]);
    expect(d.materials[0]).toMatchObject({ materialName: 'Cement', unit: 'bag', qtyUsed: 10 });
    expect(d.equipment[0]).toMatchObject({ equipmentName: 'Mixer', hoursUsed: 6, idleHours: 0 });
    expect(d.incidents).toEqual([{ id: 'i1', type: 'near_miss', severity: null, status: 'reported' }]);
    expect(d.photos).toEqual([
      { id: 'p1', purpose: 'progress', takenAt: '2026-12-10T09:00:00Z', lat: -1.3, lng: null, uploadStatus: 'uploaded' },
      { id: 'p2', purpose: 'progress', takenAt: '2026-12-10T10:00:00Z', lat: null, lng: null, uploadStatus: 'pending' },
    ]);
  });

  it('handles a bare LogView', () => {
    const d = springLogDetail({ id: 'L2', logDate: '2026-12-11' }, { ...look, incidents: [] });
    expect(d).toMatchObject({ status: 'draft', authorName: '—', approverName: null, visitors: null, notes: null, attendance: [], activities: [] });
  });

  it('maps a LogSummary row', () => {
    expect(springLogSummary({ id: 'L1', logDate: '2026-12-10', status: 'APPROVED', authorId: 'u1', amendsLogId: 'L0' }, 'Mombasa', look.users)).toMatchObject({
      siteName: 'Mombasa', status: 'approved', authorName: 'Juma', amendsLogId: 'L0', headcount: null, photoCount: null, warningCount: null,
    });
    expect(springLogSummary({ id: 'L3', logDate: '2026-12-10' }, 'Mombasa', {})).toMatchObject({ status: 'draft', authorName: '—', amendsLogId: null });
  });
});

describe('owner portfolio', () => {
  const base = { progressPct: 20, siteIds: ['s1', 's2'], incidents: [], lostDays30d: 1, today: '2026-12-14', highIssues: 0, costs: {} };
  const card = springPortfolioCard({
    ...base,
    project: { id: 'p1', name: 'Kitengela', budgetKes: 25_000_000, endDate: '2027-06-30' },
    activities: [
      { plannedStart: '2026-12-01', plannedEnd: '2026-12-10', progressPct: 40, weight: 1, status: 'IN_PROGRESS' }, // past end, not done: delayed
      { plannedStart: '2026-12-10', plannedEnd: '2027-03-31', progressPct: 0, weight: 1, status: 'NOT_STARTED' }, // 4.46% planned, nothing done: at risk
      { plannedStart: '2027-01-01', plannedEnd: '2027-01-10', status: 'BLOCKED' },
    ],
    logs: [{ siteId: 's1', logDate: '2026-12-14', status: 'SUBMITTED' }, { siteId: 's2', logDate: '2026-12-13', status: 'APPROVED' }],
    incidents: [{ status: 'REPORTED' }, { status: 'CLOSED' }],
    highIssues: 2,
    costs: { committedKes: 1_000_000, spentKes: 4_000_000 },
  });

  it('builds a card from rows with the shared maths', () => {
    expect(card).toMatchObject({ id: 'p1', actualPct: 20, delayed: 1, atRisk: 1, blocked: 1, openIncidents: 1, missingLogsToday: 1, waitingLogs: 1, criticalIssues: 2, spentKes: 4_000_000, committedKes: 1_000_000, budgetKes: 25_000_000 });
    expect(card.plannedPct).toBe(34.82); // (100 + 4.46 + 0) / 3
    expect(card.attention).toBe(3 + 3 + 2 + 1 + 1 + 1);
  });

  it('ranks cards and lists only non-empty attention items', () => {
    const quiet = springPortfolioCard({ ...base, project: { id: 'p2' }, activities: [], logs: [], incidents: [], siteIds: [] });
    const p = springPortfolio([quiet, card]);
    expect(p.projects.map((c) => c.id)).toEqual(['p1', 'p2']);
    expect(p.attention.map((a) => [a.kind, a.count])).toEqual([['logs', 1], ['incidents', 1]]);
    expect(springPortfolio([quiet]).attention).toEqual([]);
    expect(quiet).toMatchObject({ name: '', budgetKes: null, endDate: null, plannedPct: 0 });
  });
});

describe('workers', () => {
  it('sends the register form in the Spring shape', () => {
    expect(toSpringWorker({ name: ' John ', nationalId: '8888888', phone: '0711000001', trade: 'mason', grade: 'A', workerType: 'casual' })).toEqual({
      name: 'John', nationalId: '8888888', phone: '+254711000001', mpesaPhone: '+254711000001', trade: 'MASON', grade: 'A', workerType: 'CASUAL',
    });
    expect(toSpringWorker({ name: 'Ann', nationalId: 'A1234', mpesaPhone: '0112000000', trade: 'general_labourer', workerType: 'permanent' })).toEqual({
      name: 'Ann', nationalId: 'A1234', mpesaPhone: '+254112000000', trade: 'GENERAL_LABOURER', workerType: 'PERMANENT',
    });
  });

  it('reads a WorkerView, keeping hidden fields null', () => {
    expect(fromSpringWorker({ id: 'w1', name: 'John', trade: 'MASON', workerType: 'CASUAL', status: 'ACTIVE', dailyRateKes: 1200 })).toMatchObject({ trade: 'mason', workerType: 'casual', status: 'active', dailyRateKes: 1200, nationalId: null, phone: null, grade: null });
    expect(fromSpringWorker({ id: 'w2' })).toMatchObject({ name: '', status: 'active', dailyRateKes: null });
  });
});

describe('people', () => {
  it('maps roles both ways', () => {
    expect([toSpringRole('qs_accountant'), toSpringRole('foreman'), fromSpringRole('ACCOUNTANT'), fromSpringRole('SITE_ENGINEER'), fromSpringRole(undefined)]).toEqual(['ACCOUNTANT', 'FOREMAN', 'qs_accountant', 'site_engineer', '']);
  });

  it('reads a UserView', () => {
    expect(fromSpringUser({ id: 'u1', name: 'Admin', phone: '254710560190', email: null, role: 'OWNER', status: 'ACTIVE' })).toEqual({
      id: 'u1', name: 'Admin', role: 'owner', phone: '254710560190', email: null, active: true, mfa_enabled: false, last_login_at: null, project_ids: [],
    });
    expect(fromSpringUser({ id: 'u2', status: 'DISABLED' })).toMatchObject({ name: '', active: false, phone: null, email: null });
  });

  it('builds CreateUser for site staff and office staff, inside the spec', () => {
    const fm = toSpringNewUser({ name: ' Peter ', role: 'foreman', contact: '0712000001', secret: '4821' });
    const qs = toSpringNewUser({ name: 'Brian', role: 'qs_accountant', contact: 'QS@Demo.co.ke', secret: 'long-password-1' });
    expect(fm).toEqual({ name: 'Peter', role: 'FOREMAN', phone: '+254712000001', pin: '4821' });
    expect(qs).toEqual({ name: 'Brian', role: 'ACCOUNTANT', email: 'qs@demo.co.ke', password: 'long-password-1' });
  });
});

describe('pull rows as the live Spring server sends them (snake_case columns)', () => {
  it('reads the TEST site, project and worker from a real pull', () => {
    const p = fromSpringPull({
      nextSince: 7, hasMore: false,
      changes: [
        { entityType: 'SITE', id: 's1', syncVersion: 5, data: { id: 's1', name: 'TEST site', timezone: 'Africa/Nairobi', project_id: 'p1', organisation_id: 'o1' } },
        { entityType: 'PROJECT', id: 'p1', syncVersion: 6, data: { id: 'p1', name: 'TEST smoke', status: 'PLANNING', start_date: '2026-12-17', lost_day_threshold_hours: 4 } },
        { entityType: 'WORKER', id: 'w1', syncVersion: 7, data: { id: 'w1', name: 'TEST worker', grade: 'A', trade: 'MASON', status: 'ACTIVE', worker_type: 'CASUAL' } },
        { entityType: 'DAILY_LOG', id: 'l1', syncVersion: 8, data: { id: 'l1', site_id: 's1', log_date: '2026-12-14', status: 'SUBMITTED', attendance: [{ worker_id: 'w1', status: 'PRESENT', hours: 8 }] } },
      ],
    });
    expect(p.changes.sites?.[0]).toMatchObject({ id: 's1', projectId: 'p1', timezone: 'Africa/Nairobi', rowVersion: 5 });
    expect(p.changes.projects?.[0]).toMatchObject({ status: 'planning', startDate: '2026-12-17', lostDayThresholdHours: 4 });
    expect(p.changes.workers?.[0]).toMatchObject({ trade: 'mason', grade: 'A', status: 'active', workerType: 'casual' });
    expect(p.changes.daily_logs?.[0]).toMatchObject({ siteId: 's1', logDate: '2026-12-14', status: 'submitted', attendance: [{ workerId: 'w1', status: 'present', hours: 8 }] });
  });
});

describe('fromSpringForecast', () => {
  it('reads the day data, rain risk and the work it puts at risk', () => {
    const f = fromSpringForecast({ stale: true, warnings: ['Heavy rain Thursday'], days: [
      { date: '2026-12-15', data: { rainMm: 12, rainChancePct: 80, maxTempC: 29 }, sensitiveActivities: ['Slab pour'] },
      { date: '2026-12-16', data: { precipitation_sum: 2 }, rainRisk: false },
    ] });
    expect(f.days).toEqual([
      { date: '2026-12-15', rainMm: 12, rainChancePct: 80, maxTempC: 29, risk: true, sensitiveActivities: ['Slab pour'] },
      { date: '2026-12-16', rainMm: 2, rainChancePct: null, maxTempC: null, risk: false, sensitiveActivities: [] },
    ]);
    expect(f).toMatchObject({ stale: true, warnings: ['Heavy rain Thursday'] });
    expect(fromSpringForecast(null).days).toEqual([]);
  });
});

describe('toSpringPhoto', () => {
  it('builds a PhotoInput the live spec accepts', () => {
    const body = toSpringPhoto({ id: '0b6a1c2e-1111-4a6b-9c7d-000000000001', siteId: 's1', logId: '0b6a1c2e-1111-4a6b-9c7d-000000000002', refId: '0b6a1c2e-1111-4a6b-9c7d-000000000003', purpose: 'incident', takenAt: '2026-12-15T08:00:00.000Z', mime: 'image/jpeg', bytes: 900, lat: -1.29, lng: 36.8 });
    expect(body).toMatchObject({ subjectType: 'INCIDENT', subjectId: '0b6a1c2e-1111-4a6b-9c7d-000000000003', lat: -1.29 });
    expect(body).not.toHaveProperty('siteId');
    expect(check(body, { $ref: '#/components/schemas/PhotoInput' })).toEqual([]);
  });
});
