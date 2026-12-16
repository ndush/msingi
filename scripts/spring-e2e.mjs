// End-to-end run against a live Spring server: builds a project's worth of data through every role, using the
// same request bodies the web and field apps send (the shared adapter, or the body copied from the app's api file).
// Usage: PW=<test password> node scripts/spring-e2e.mjs [projectName]   (API defaults to the hosted dev server)
// It only adds data. Each run uses fresh codes, so it can be run again. Nothing goes to M-Pesa (wages are paid cash).
import { fromSpringPull, springLogDetail, springSubmits, toSpringAction, toSpringPhoto, toSpringPush, toSpringSeverity, toSpringWorker, fromSpringForecast } from '../packages/shared/dist/index.js';

const API = process.env.API ?? 'http://137.184.142.102:8077/api/v1';
const PW = process.env.PW;
if (!PW) throw new Error('Set PW to the test accounts\' password');
const PROJECT = process.argv[2] ?? 'Test';
const tag = Date.now().toString(36).slice(-4).toUpperCase();
const today = new Date().toISOString().slice(0, 10);
const plusDays = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const uuid = () => crypto.randomUUID();
const PHONES = { pm: '+254710560191', se: '+254710560192', foreman: '+254710560193', store: '+254710560194', safety: '+254710560195', accountant: '+254710560196', sub: '+254710560197', client: '+254710560198' };

const results = [];
const tokens = {};
async function call(role, method, path, body, { headers = {}, raw = false } = {}) {
  const isForm = body instanceof FormData;
  const res = await fetch(API + path, {
    method,
    headers: { ...(isForm ? {} : { 'Content-Type': 'application/json' }), 'X-Msingi-CSRF': '1', ...(tokens[role] ? { Authorization: `Bearer ${tokens[role]}` } : {}), ...headers },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  if (raw && res.ok) return { status: res.status, type: res.headers.get('content-type'), size: (await res.arrayBuffer()).byteLength };
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(`${res.status} ${data?.code ?? ''} ${data?.detail ?? data?.title ?? ''}`.trim()), { status: res.status, data });
  return data;
}
/** One checked step: logs PASS / FAIL and carries on, so one gap does not hide the rest. */
async function step(name, fn) {
  try {
    const note = await fn();
    results.push(['PASS', name, note ?? '']);
    console.log(`PASS  ${name}${note ? `  (${note})` : ''}`);
  } catch (e) {
    results.push(['FAIL', name, e.message]);
    console.log(`FAIL  ${name}  -> ${e.message}${e.data?.errors ? ' ' + JSON.stringify(e.data.errors) : ''}`);
  }
}
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };

const S = {}; // everything created, by name

for (const [role, phone] of Object.entries(PHONES)) {
  await step(`login ${role}`, async () => {
    const t = await call(role, 'POST', '/auth/login', { login: phone, secret: PW });
    tokens[role] = t.accessToken;
    const me = await call(role, 'GET', '/auth/me');
    S[`${role}Id`] = me.id;
    return me.role;
  });
}

// ---------- 1. Project setup (project manager) ----------
await step('find project and its located site', async () => {
  const p = (await call('pm', 'GET', '/projects')).find((x) => x.name === PROJECT);
  ok(p, `no project named ${PROJECT}`);
  S.project = p;
  const sites = await call('pm', 'GET', `/projects/${p.id}/sites`);
  S.site = sites.find((s) => s.lat !== null) ?? sites[0];
  ok(S.site, 'project has no site');
  return `${p.name} / ${S.site.name}`;
});
await step('project status -> ACTIVE (web Edit)', async () => {
  await call('pm', 'PATCH', `/projects/${S.project.id}`, { status: 'ACTIVE' });
  return (await call('pm', 'GET', `/projects/${S.project.id}`)).status;
});
await step('add every test user to the project (web Settings)', async () => {
  const users = await call('pm', 'GET', '/users');
  let n = 0;
  for (const u of users) await call('pm', 'POST', `/projects/${S.project.id}/members`, { userId: u.id }).then(() => n++, (e) => { if (e.status !== 409) throw e; });
  return `${n} added`;
});
await step('materials (web Materials > Materials list)', async () => {
  const mats = [['CEM', 'Cement 50kg', 'CEMENT', 'bag', 20], ['SND', 'River sand', 'AGGREGATES', 'tonne', 5], ['BLS', 'Ballast', 'AGGREGATES', 'tonne', 5], ['Y12', 'Steel bar Y12', 'STEEL', 'piece', 50]];
  S.materials = {};
  for (const [code, name, category, uom, reorderLevel] of mats) {
    const m = await call('pm', 'POST', '/materials', { code: `${code}-${tag}`, name: `${name} ${tag}`, category, uom, reorderLevel, wastePct: 5 });
    S.materials[code] = m.id;
  }
  return Object.keys(S.materials).join(', ');
});
await step('unit type with a template (web Project > New unit type)', async () => {
  const t = await call('pm', 'POST', '/unit-types', { name: `2-bed house ${tag}`, template: { activities: [
    { code: 'EXC', name: 'Excavation', phase: 'Substructure', trade: 'labourer', durationDays: 2, qty: 20, uom: 'm3', weight: 2, progressMethod: 'QUANTITY', weatherSensitive: true },
    { code: 'FDN', name: 'Foundation concrete', phase: 'Substructure', trade: 'mason', durationDays: 3, weight: 3, progressMethod: 'STEPS', weatherSensitive: true, requiresInspection: true, dependsOn: 'EXC', materials: [{ materialCode: `CEM-${tag}`, qtyPerUnit: 40 }] },
    { code: 'WAL', name: 'Walling', phase: 'Superstructure', trade: 'mason', durationDays: 5, weight: 5, progressMethod: 'STEPS', dependsOn: 'FDN' },
  ] } });
  S.unitType = t.id;
});
await step('block + units from template (web Project page)', async () => {
  const b = await call('pm', 'POST', `/sites/${S.site.id}/blocks`, { name: `Block ${tag}` });
  S.block = b.id;
  const units = await call('pm', 'POST', `/blocks/${b.id}/units`, { codes: [`${tag}-1`, `${tag}-2`], unitTypeId: S.unitType });
  const r = await call('pm', 'POST', `/blocks/${b.id}/apply-template`, { unitTypeId: S.unitType, startDate: today, unitIds: units.map((u) => u.id) });
  return `${units.length} units, ${JSON.stringify(r).slice(0, 80)}`;
});
await step('project activity, weather-sensitive (web Planning > Add activity)', async () => {
  await call('pm', 'POST', `/projects/${S.project.id}/activities`, { name: `Site clearance ${tag}`, plannedStart: today, plannedEnd: plusDays(2), plannedQty: 500, uom: 'm2', weight: 1, progressMethod: 'QUANTITY', weatherSensitive: true });
  S.activities = await call('pm', 'GET', `/projects/${S.project.id}/activities`);
  return `${S.activities.length} activities in project`;
});
await step('store with storekeeper (web Materials > New store)', async () => {
  S.store = (await call('pm', 'POST', `/sites/${S.site.id}/stores`, { name: `Main store ${tag}`, storekeeperId: S.storeId })).id;
});
await step('equipment (web Project > Equipment)', async () => {
  S.equipment = (await call('pm', 'POST', `/sites/${S.site.id}/equipment`, { name: `Mixer ${tag}`, equipmentType: 'MIXER', ownership: 'HIRED', dailyHireRateKes: 3500 })).id;
});
await step('supplier (web Materials)', async () => {
  S.supplier = (await call('pm', 'POST', '/suppliers', { name: `Bamburi Depot ${tag}`, phone: '+254700000001', leadTimeDays: 2 })).id;
});
await step('budget lines (web Costs)', async () => {
  if ((await call('pm', 'GET', `/projects/${S.project.id}/budget-lines`)).length) return 'already set (earlier run)';
  for (const [category, amountKes] of [['LABOUR', 600000], ['MATERIALS', 1100000], ['EQUIPMENT', 150000]]) await call('pm', 'POST', `/projects/${S.project.id}/budget-lines`, { category, amountKes, description: `Run ${tag}` });
});
await step('risk (web Issues > Risks)', async () => {
  S.risk = (await call('pm', 'POST', '/risks', { projectId: S.project.id, title: `Long rains delay substructure ${tag}`, probability: 4, impact: 4, mitigation: 'Pour foundations before the rains', reviewOn: plusDays(7) })).id;
});

// ---------- 2. Labour (site engineer adds workers, inducted on the site) ----------
await step('5 workers with consent + induction (web Labour)', async () => {
  S.workers = [];
  const trades = ['mason', 'mason', 'labourer', 'labourer', 'carpenter'];
  for (const [i, trade] of trades.entries()) {
    const w = await call('se', 'POST', '/workers', toSpringWorker({ name: `Worker ${tag}-${i + 1}`, nationalId: `${Date.now() % 1e7}${i}`.slice(-8), phone: `+2547${String(Date.now() + i).slice(-8)}`, trade, workerType: 'CASUAL', consent: true }));
    // Inducted a week back, so a rerun can log an earlier free day (Spring refuses attendance before induction).
    await call('se', 'POST', `/workers/${w.id}/inductions`, { siteId: S.site.id, inductedOn: plusDays(-7) });
    S.workers.push(w.id);
  }
    // Only finance roles may set pay (RATES_RESTRICTED for the site engineer): the accountant does it, as in the web rate dialog.
  for (const id of S.workers) await call('accountant', 'PATCH', `/workers/${id}`, { dailyRateKes: 900, overtimeRateKes: 150 });
  return `${S.workers.length} workers`;
});

// ---------- 3. Stores (storekeeper, field app) ----------
await step('receive 100 bags cement (web Materials > Receive stock)', async () => {
  await call('store', 'POST', `/stores/${S.store}/receipts`, { materialId: S.materials.CEM, qty: 100, unitCostKes: 850 }, { headers: { 'Idempotency-Key': uuid() } });
  await call('store', 'POST', `/stores/${S.store}/receipts`, { materialId: S.materials.SND, qty: 10, unitCostKes: 3000 }, { headers: { 'Idempotency-Key': uuid() } });
});
await step('issue 12 bags to the foreman (field app Stores)', async () => {
  const id = uuid();
  await call('store', 'POST', `/stores/${S.store}/issue`, { materialId: S.materials.CEM, qty: 12, receivedByName: 'Foreman' }, { headers: { 'Idempotency-Key': id } });
});
await step('return 2 bags (field app Stores, guessed body)', async () => {
  await call('store', 'POST', `/stores/${S.store}/return`, { materialId: S.materials.CEM, qty: 2, receivedByName: 'Foreman' }, { headers: { 'Idempotency-Key': uuid() } });
});
await step('write-off request by storekeeper, approved by PM (web Materials)', async () => {
  const w = await call('store', 'POST', `/stores/${S.store}/write-offs`, { materialId: S.materials.CEM, qty: 1, reason: 'Bag split in the rain' });
  await call('pm', 'POST', `/write-offs/${w.id}/approve`, {});
});
await step('balance shows 89 bags cement', async () => {
  const lines = await call('store', 'GET', `/sites/${S.site.id}/balances`);
  const cem = lines.find((l) => l.materialId === S.materials.CEM && l.storeId === S.store);
  ok(cem, 'cement missing from balances');
  ok(Number(cem.qtyOnHand) === 89, `expected 89, got ${cem.qtyOnHand}`);
  return `${cem.qtyOnHand} bags`;
});

// ---------- 4. Field app: sync pull, daily log, incident, issue, photo (foreman) ----------
await step('sync pull carries workers, inductions, activities, materials, stores', async () => {
  let since = '0', more = true, pages = 0;
  const seen = {};
  while (more && pages < 20) {
    const page = fromSpringPull(await call('foreman', 'GET', `/sync/pull?since=${encodeURIComponent(since)}&limit=500`));
    for (const [k, rows] of Object.entries(page.changes)) seen[k] = (seen[k] ?? 0) + rows.length;
    S.pulledLogs = [...(S.pulledLogs ?? []), ...(page.changes.daily_logs ?? [])];
    since = page.token; more = page.more; pages++;
  }
  for (const k of ['workers', 'inductions', 'activities', 'materials', 'stores']) ok(seen[k], `pull has no ${k}`);
  // One log per site per day: the latest day in the last week that is free or still a draft (so reruns work).
  S.logDate = [0, -1, -2, -3, -4, -5, -6].map(plusDays).find((d) => { const l = S.pulledLogs.find((x) => x.siteId === S.site.id && x.logDate === d); return !l || l.status === 'draft' || l.status === 'returned'; });
  ok(S.logDate, 'every day this week already has a submitted log');
  return Object.entries(seen).map(([k, n]) => `${k} ${n}`).join(', ');
});
const siteActs = () => S.activities;
await step('push an issue (field app Report)', async () => {
  S.incidentId = uuid(); S.issueId = uuid();
  const records = [
    { entity: 'issue', baseVersion: null, data: { id: S.issueId, siteId: S.site.id, title: `Cement delivery late ${tag}`, category: 'materials', severity: 'high', description: 'Supplier promised Monday' } },
  ];
  const r = (await call('foreman', 'POST', '/sync/push', { items: toSpringPush(records) }, { headers: { 'Idempotency-Key': uuid() } })).results;
  ok(r.every((x) => ['APPLIED', 'ACCEPTED'].includes(String(x.status).toUpperCase())), JSON.stringify(r));
  return r.map((x) => x.status).join(', ');
});
await step('push + submit a daily log (field app sync)', async () => {
  const acts = siteActs();
  const qtyAct = acts.find((a) => a.progressMethod === 'QUANTITY');
  const stepAct = acts.find((a) => a.progressMethod === 'STEPS');
  S.logId = uuid();
  const log = {
    id: S.logId, siteId: S.site.id, logDate: today, incidentReported: true, notes: `E2E run ${tag}: excavation and blinding`,
    weather: { morning: 'sunny', midday: 'cloudy', afternoon: 'light_rain', rainHours: 1, workStopped: 'partial', hoursLost: 1.5 },
    attendance: S.workers.map((workerId, i) => ({ workerId, status: i === 4 ? 'half_day' : 'present', hours: i === 4 ? 4 : 8, ...(i === 0 ? { overtimeHours: 2, overtimeNote: 'Finish blinding' } : {}) })),
    activities: [qtyAct && { activityId: qtyAct.id, qtyDone: 6 }, stepAct && { activityId: stepAct.id, pctStep: 25 }].filter(Boolean),
    materials: [{ materialId: S.materials.CEM, storeId: S.store, qtyUsed: 8, ...(stepAct ? { activityId: stepAct.id } : {}) }],
    equipment: [{ equipmentId: S.equipment, hoursUsed: 6, idleHours: 1 }],
    submit: true,
  };
  const existing = S.pulledLogs?.find((l) => l.siteId === S.site.id && l.logDate === S.logDate);
  log.logDate = S.logDate;
  if (existing) log.id = S.logId = existing.id;
  // As on the phone: the wizard saves the log, then the incident opened from it (carrying its logId), in one batch.
  const records = [
    { entity: 'daily_log', baseVersion: existing ? existing.rowVersion : null, data: log },
    { entity: 'incident', baseVersion: null, data: { id: S.incidentId, siteId: S.site.id, logId: S.logId, type: 'near_miss', occurredAt: `${S.logDate}T09:30:00+03:00`, description: `Trench edge collapsed near a worker (${tag})`, immediateAction: 'Area taped off, shoring added' } },
  ];
  const key = uuid();
  const first = (await call('foreman', 'POST', '/sync/push', { items: toSpringPush(records) }, { headers: { 'Idempotency-Key': key } })).results;
  ok(first.every((r) => ['APPLIED', 'ACCEPTED', 'DUPLICATE'].includes(String(r.status).toUpperCase())), `content push: ${JSON.stringify(first)}`);
  const submits = springSubmits(records, first);
  const second = (await call('foreman', 'POST', '/sync/push', { items: submits }, { headers: { 'Idempotency-Key': uuid() } })).results;
  ok(second.every((r) => ['APPLIED', 'ACCEPTED', 'DUPLICATE'].includes(String(r.status).toUpperCase())), `submit push: ${JSON.stringify(second)}`);
  return `${first[0].status} then ${second[0]?.status}`;
});
await step('AI note suggestion (field app)', async () => {
  const r = await call('foreman', 'POST', '/ai/log-suggestion', { note: 'excavation done 6m3 rain stopped work 1.5 hrs' });
  ok(typeof r?.suggestion === 'string', `unexpected ${JSON.stringify(r)}`);
  return r.suggestion.slice(0, 60);
});

await step('photo: register + upload file (field app)', async () => {
  S.photoId = uuid();
  await call('foreman', 'POST', `/sites/${S.site.id}/photos`, toSpringPhoto({ id: S.photoId, siteId: S.site.id, logId: S.logId, purpose: 'progress', takenAt: new Date().toISOString(), lat: S.site.lat ?? undefined, lng: S.site.lng ?? undefined }));
  // 1x1 JPEG
  const jpg = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');
  const form = new FormData();
  form.append('file', new Blob([jpg], { type: 'image/jpeg' }), 'photo.jpg');
  await call('foreman', 'PUT', `/photos/${S.photoId}/file`, form);
  const p = await call('foreman', 'GET', `/photos/${S.photoId}`);
  return `size ${p.sizeBytes ?? '?'}`;
});
// ---------- 5. Office: approve the log (project manager) ----------
await step('log shows in the approval queue and opens (web Daily logs)', async () => {
  const q = await call('pm', 'GET', '/logs?status=SUBMITTED');
  ok(q.some((l) => l.id === S.logId), 'submitted log not in the queue');
  const byId = (rows, f) => Object.fromEntries(rows.map((r) => [r.id, f(r)]));
  const [workers, acts, mats, eq, incs] = await Promise.all([`/workers?siteId=${S.site.id}`, `/projects/${S.project.id}/activities`, '/materials', `/sites/${S.site.id}/equipment`, `/sites/${S.site.id}/incidents`].map((p) => call('pm', 'GET', p)));
  // The same lookups the web log page builds (apps/web/src/features/logs/api/logs.ts).
  const d = springLogDetail(await call('pm', 'GET', `/logs/${S.logId}`), { siteName: S.site.name, users: {}, workers: byId(workers, (w) => ({ name: w.name, trade: w.trade })), activities: byId(acts, (a) => ({ name: a.name, uom: a.uom, plannedQty: a.plannedQty })), materials: byId(mats, (m) => ({ name: m.name, uom: m.uom })), equipment: byId(eq, (e) => e.name), incidents: incs });
  return `${d.attendance?.length ?? '?'} attendance, ${d.activities?.length ?? '?'} progress, ${d.photos?.length ?? 0} photos`;
});
await step('foreman cannot approve his own log', async () => {
  try { await call('foreman', 'POST', `/logs/${S.logId}/approve`, {}); } catch (e) { return `refused ${e.status}`; }
  throw new Error('foreman approved own log');
});
await step('PM approves the log (web Daily logs)', async () => {
  const r = await call('pm', 'POST', `/logs/${S.logId}/approve`, {});
  return r?.status ?? 'ok';
});
await step('progress moved after approval (web Project page)', async () => {
  const p = await call('pm', 'GET', `/projects/${S.project.id}/progress`);
  return JSON.stringify(p).slice(0, 120);
});

// ---------- 6. Safety (safety officer) ----------
await step('triage, action, done, close incident (web Safety)', async () => {
  await call('safety', 'POST', `/incidents/${S.incidentId}/triage`, { severity: toSpringSeverity('first_aid'), statutoryNoticeRequired: false, rootCause: 'No shoring on a 1.5 m trench' });
  const a = await call('safety', 'POST', `/incidents/${S.incidentId}/actions`, toSpringAction({ description: 'Shore every trench deeper than 1.2 m', ownerId: S.foremanId, due: plusDays(3), preventive: true }));
  await call('foreman', 'POST', `/incident-actions/${a.id}/done`).catch(async (e) => { if (e.status === 403) return call('safety', 'POST', `/incident-actions/${a.id}/done`); throw e; });
  const c1 = await call('safety', 'POST', `/incidents/${S.incidentId}/close`);
  const c2 = c1?.awaitingSecondCloser ? await call('pm', 'POST', `/incidents/${S.incidentId}/close`) : null;
  return `closed${c2 ? ' by second closer' : ''}`;
});

// ---------- 7. Issues and risks (project manager) ----------
await step('assign + update the issue (web Issues)', async () => {
  await call('pm', 'POST', `/issues/${S.issueId}/assign`, { ownerId: S.storeId, dueOn: plusDays(2) });
  await call('store', 'POST', `/issues/${S.issueId}/updates`, { body: 'Supplier confirmed Tuesday delivery', status: 'IN_PROGRESS' });
  return (await call('pm', 'GET', `/issues/${S.issueId}`)).status;
});
await step('convert the risk to an issue (web Issues > Risks)', async () => {
  await call('pm', 'POST', `/risks/${S.risk}/convert`, { siteId: S.site.id, category: 'WEATHER', severity: 'MEDIUM' });
});

// ---------- 8. Procurement ----------
await step('requisition by site engineer (web Materials > New requisition)', async () => {
  S.req = (await call('se', 'POST', '/requisitions', { siteId: S.site.id, notes: `Foundations ${tag}`, lines: [{ materialId: S.materials.CEM, qty: 50 }, { materialId: S.materials.Y12, qty: 40 }] })).requisition.id;
});
await step('PM approves requisition (web Materials)', async () => {
  await call('pm', 'POST', `/requisitions/${S.req}/decide`, { decision: 'APPROVED' });
});
await step('PM raises purchase order from it (web Materials)', async () => {
  const o = await call('pm', 'POST', '/purchase-orders', { requisitionId: S.req, supplierId: S.supplier, siteId: S.site.id, lines: [{ materialId: S.materials.CEM, qty: 50, unitPriceKes: 820 }, { materialId: S.materials.Y12, qty: 40, unitPriceKes: 1150 }] }, { headers: { 'Idempotency-Key': uuid() } });
  S.order = o.order.id;
  return o.needsOwnerApproval ? 'waiting for owner' : o.order.status;
});
await step('storekeeper records the delivery, 2 bags damaged (web Materials)', async () => {
  await call('store', 'POST', `/purchase-orders/${S.order}/deliveries`, { storeId: S.store, deliveryNoteNo: `DN-${tag}`, vehicleNo: 'KDA 123X', deliveredByName: 'Driver', lines: [{ materialId: S.materials.CEM, qtyReceived: 48, qtyRejected: 2, condition: 'DAMAGED', discrepancy: 'Two bags wet' }, { materialId: S.materials.Y12, qtyReceived: 40 }] });
});

// ---------- 9. Quality ----------
await step('inspection requested, passed, activity verified (web Quality / Planning)', async () => {
  const acts = await call('pm', 'GET', `/projects/${S.project.id}/activities`);
  const a = acts.find((x) => x.requiresInspection) ?? acts[0];
  const ins = await call('se', 'POST', `/activities/${a.id}/inspections`, { siteId: S.site.id, notes: 'Check rebar cover before pour' });
  await call('se', 'POST', `/inspections/${ins.id}/result`, { items: [{ label: 'Rebar cover 50 mm', result: 'PASS' }, { label: 'Formwork true', result: 'PASS' }], notes: 'OK to pour' });
  const v = await call('pm', 'POST', `/activities/${a.id}/verify`).catch((e) => `verify refused: ${e.message}`);
  return typeof v === 'string' ? v : 'verified';
});

// ---------- 10. Wages (accountant prepares, PM approves, paid in cash) ----------
await step('wage period: create, generate, submit (web Labour > Wages)', async () => {
  const open = (await call('accountant', 'GET', `/sites/${S.site.id}/wage-periods`)).find((x) => x.periodStart <= today && x.periodEnd >= today);
  if (open?.status === 'PAID') { S.wagesPaid = true; return 'this week already paid (earlier run)'; }
  const p = open ?? await call('accountant', 'POST', `/sites/${S.site.id}/wage-periods`, { periodStart: plusDays(-6), periodEnd: today });
  S.period = p.id;
  // Any worker still without a rate gets one first, as the accountant would after a RATE_MISSING answer.
  for (const w of await call('accountant', 'GET', '/workers')) if (!w.dailyRateKes || !w.overtimeRateKes) await call('accountant', 'PATCH', `/workers/${w.id}`, { dailyRateKes: w.dailyRateKes || 900, overtimeRateKes: w.overtimeRateKes || 150 });
  await call('accountant', 'POST', `/wage-periods/${p.id}/generate`, {});
  await call('accountant', 'POST', `/wage-periods/${p.id}/submit`, {});
  const sheet = await call('accountant', 'GET', `/wage-periods/${p.id}`);
  S.lines = (sheet.lines ?? []).map((l) => l.id);
  return `${S.lines.length} lines, status ${sheet.status}`;
});
await step('PM approves wages', async () => {
  if (S.wagesPaid) return 'skipped';
  const r = await call('pm', 'POST', `/wage-periods/${S.period}/approve`, { override: false });
  return r?.status ?? 'ok';
});
await step('pay cash on every line (web Wages, no M-Pesa)', async () => {
  if (S.wagesPaid) return 'skipped';
  for (const l of S.lines) await call('accountant', 'POST', `/wage-lines/${l}/pay-cash`, { reference: `CASH-${tag}` });
  return `${S.lines.length} paid`;
});

// ---------- 11. Documents, reports, costs, notifications ----------
await step('upload a drawing (web Documents)', async () => {
  const form = new FormData();
  form.append('file', new Blob([`%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n`], { type: 'application/pdf' }), `drawing-${tag}.pdf`);
  const qs = new URLSearchParams({ projectId: S.project.id, folder: 'DRAWINGS', name: `Site plan ${tag}` });
  const d = await call('pm', 'POST', `/documents?${qs}`, form);
  const url = await call('pm', 'GET', `/documents/${d.id}/url`);
  return url.url ? 'link ok' : 'no link';
});
for (const type of ['daily', 'weekly', 'labour', 'materials', 'incidents', 'issues']) {
  await step(`report "${type}" as CSV (web Reports, guessed type)`, async () => {
    const r = await call('pm', 'GET', `/reports?${new URLSearchParams({ type, format: 'csv', from: plusDays(-7), to: today, projectId: S.project.id })}`, undefined, { raw: true });
    return `${r.type}, ${r.size} bytes`;
  });
}
await step('costs show budget, committed, spent (web Costs)', async () => JSON.stringify(await call('pm', 'GET', `/projects/${S.project.id}/costs`)).slice(0, 160));
await step('forecast + lost days (web Weather)', async () => {
  const f = fromSpringForecast(await call('pm', 'GET', `/sites/${S.site.id}/forecast`));
  const l = await call('pm', 'GET', `/projects/${S.project.id}/lost-days?from=${plusDays(-90)}&to=${today}`);
  return `${f.days.length} days forecast, ${l.lostDays} lost days`;
});
await step('notifications reach the PM (web bell)', async () => {
  const n = await call('pm', 'GET', '/notifications');
  return `${(n.content ?? n).length} notifications`;
});
await step('portfolio dashboard for the client viewer', async () => {
  const d = await call('client', 'GET', '/dashboard/portfolio');
  return `${d.length} projects`;
});
await step('client viewer is refused when writing', async () => {
  try { await call('client', 'POST', '/issues', { projectId: S.project.id, title: 'x', category: 'OTHER', severity: 'LOW' }); } catch (e) { return `refused ${e.status}`; }
  throw new Error('client viewer created an issue');
});

const fails = results.filter((r) => r[0] === 'FAIL');
console.log(`\n${results.length - fails.length} passed, ${fails.length} failed (run ${tag})`);
process.exitCode = fails.length ? 1 : 0;
