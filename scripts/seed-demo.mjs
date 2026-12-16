// A small, clean demo on a Spring server: two of each thing a presenter clicks through, made through the same calls
// the apps use. Reuses materials, a unit type and suppliers that already exist (Spring cannot delete them), else makes them.
// Usage: PW=<test password> node scripts/seed-demo.mjs [--hide-others]
//   --hide-others  cancels every other project and marks every worker outside the demo as Left (both reversible).
import { springSubmits, toSpringPhoto, toSpringPush, toSpringWorker } from '../packages/shared/dist/index.js';

const API = process.env.API ?? 'http://137.184.142.102:8077/api/v1';
const PW = process.env.PW;
if (!PW) throw new Error("Set PW to the test accounts' password");
const HIDE = process.argv.includes('--hide-others');
const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });
const uuid = () => crypto.randomUUID();
const PHONES = { pm: '+254710560191', se: '+254710560192', foreman: '+254710560193', store: '+254710560194', safety: '+254710560195', accountant: '+254710560196', client: '+254710560198' };
const tokens = {};
const me = {};

async function call(role, method, path, body, headers = {}) {
  const isForm = body instanceof FormData;
  const res = await fetch(API + path, {
    method,
    headers: { ...(isForm ? {} : { 'Content-Type': 'application/json' }), 'X-Msingi-CSRF': '1', Authorization: `Bearer ${tokens[role]}`, ...headers },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${data?.code ?? ''} ${data?.detail ?? ''} ${JSON.stringify(data?.errors ?? '')}`);
  return data;
}
const once = () => ({ 'Idempotency-Key': uuid() });
const push = async (records, beforeSubmit) => {
  const first = (await call('foreman', 'POST', '/sync/push', { items: toSpringPush(records) }, once())).results;
  const bad = first.filter((r) => !['APPLIED', 'ACCEPTED', 'DUPLICATE'].includes(r.status));
  if (bad.length) throw new Error(`push: ${JSON.stringify(bad)}`);
  const submits = springSubmits(records, first);
  if (submits.length) {
    await beforeSubmit?.(); // as the phone does: photos once the log exists, then the submit
    const second = (await call('foreman', 'POST', '/sync/push', { items: submits }, once())).results;
    if (second.some((r) => !['APPLIED', 'ACCEPTED', 'DUPLICATE'].includes(r.status))) throw new Error(`submit: ${JSON.stringify(second)}`);
  }
};

for (const [role, phone] of Object.entries(PHONES)) {
  const t = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login: phone, secret: PW }) }).then((r) => r.json());
  if (!t.accessToken) throw new Error(`login ${role}: ${JSON.stringify(t)}`);
  tokens[role] = t.accessToken;
  me[role] = (await call(role, 'GET', '/auth/me')).id;
}
const step = (msg) => console.log(`- ${msg}`);

// ---------- shared lists: reuse what exists ----------
const pick = async (path, test, make) => (await call('pm', 'GET', path)).find(test) ?? (await make());
const cement = await pick('/materials', (m) => m.name.startsWith('Cement 50kg'), () => call('pm', 'POST', '/materials', { code: 'CEM-50', name: 'Cement 50kg', category: 'CEMENT', uom: 'bag', reorderLevel: 20, wastePct: 5 }));
const sand = await pick('/materials', (m) => m.name.startsWith('River sand'), () => call('pm', 'POST', '/materials', { code: 'SND', name: 'River sand', category: 'AGGREGATES', uom: 'tonne', reorderLevel: 5, wastePct: 5 }));
const house = await pick('/unit-types', (u) => u.name.startsWith('2-bed house'), () => call('pm', 'POST', '/unit-types', { name: '2-bed house', template: { activities: [
  { code: 'EXC', name: 'Excavation', phase: 'Substructure', trade: 'labourer', durationDays: 2, qty: 20, uom: 'm3', weight: 2, progressMethod: 'QUANTITY', weatherSensitive: true },
  { code: 'FDN', name: 'Foundation concrete', phase: 'Substructure', trade: 'mason', durationDays: 3, weight: 3, progressMethod: 'STEPS', weatherSensitive: true, requiresInspection: true, dependsOn: 'EXC' },
  { code: 'WAL', name: 'Walling', phase: 'Superstructure', trade: 'mason', durationDays: 5, weight: 5, progressMethod: 'STEPS', dependsOn: 'FDN' },
] } }));
const suppliers = await call('pm', 'GET', '/suppliers');
while (suppliers.length < 2) suppliers.push(await call('pm', 'POST', '/suppliers', { name: suppliers.length ? 'Mombasa Road Hardware' : 'Bamburi Depot', phone: '+254700000001', leadTimeDays: 2 }));
const users = await call('pm', 'GET', '/users');
step(`reusing materials ${cement.name}, ${sand.name}; unit type ${house.name}; suppliers ${suppliers[0].name}, ${suppliers[1].name}`);

// ---------- two projects, one located site each, one block of two units each ----------
const projects = [];
// Garden Court starts in two weeks, so its plan is not already behind.
for (const [name, lat, lng, budget, status, start] of [['Riverside Homes', -1.2921, 36.8219, 18_000_000, 'ACTIVE', -10], ['Garden Court', -1.3032, 36.7073, 12_500_000, 'PLANNING', 14]]) {
  const p = await call('pm', 'POST', '/projects', { name, startDate: day(start), endDate: day(start + 130), budgetKes: budget });
  if (status !== 'PLANNING') await call('pm', 'PATCH', `/projects/${p.id}`, { status });
  for (const u of users) await call('pm', 'POST', `/projects/${p.id}/members`, { userId: u.id }).catch(() => {});
  const site = await call('pm', 'POST', `/projects/${p.id}/sites`, { name: `${name.split(' ')[0]} site`, lat, lng });
  await call('pm', 'POST', `/sites/${site.id}/forecast/refresh`, {}).catch(() => {});
  const block = await call('pm', 'POST', `/sites/${site.id}/blocks`, { name: 'Block A' });
  const units = await call('pm', 'POST', `/blocks/${block.id}/units`, { codes: ['A-01', 'A-02'], unitTypeId: house.id });
  await call('pm', 'POST', `/blocks/${block.id}/apply-template`, { unitTypeId: house.id, startDate: day(start === -10 ? -3 : start), unitIds: units.map((u) => u.id) });
  const store = await call('pm', 'POST', `/sites/${site.id}/stores`, { name: 'Main store', storekeeperId: me.store });
  const equipment = await call('pm', 'POST', `/sites/${site.id}/equipment`, { name: name === 'Riverside Homes' ? 'Concrete mixer' : 'Plate compactor', equipmentType: name === 'Riverside Homes' ? 'MIXER' : 'COMPACTOR', ownership: 'HIRED', dailyHireRateKes: 3500 });
  for (const [category, amountKes] of [['LABOUR', Math.round(budget * 0.35)], ['MATERIALS', Math.round(budget * 0.55)]]) await call('pm', 'POST', `/projects/${p.id}/budget-lines`, { category, amountKes });
  projects.push({ ...p, site, block, units, store, equipment });
  step(`project ${name}: site, Block A with 2 units, store, equipment, 2 budget lines`);
}
const [R] = projects;

// ---------- two workers on Riverside, inducted a week back, with pay rates ----------
const workers = [];
for (const [name, trade] of [['John Mwangi', 'mason'], ['Grace Achieng', 'labourer']]) {
  const w = await call('se', 'POST', '/workers', toSpringWorker({ name, nationalId: String(Date.now()).slice(-8), phone: `+2547${String(Date.now()).slice(-8)}`, trade, workerType: 'CASUAL', consent: true }));
  await call('se', 'POST', `/workers/${w.id}/inductions`, { siteId: R.site.id, inductedOn: day(-7) });
  await call('accountant', 'PATCH', `/workers/${w.id}`, { dailyRateKes: trade === 'mason' ? 1200 : 800, overtimeRateKes: 150 });
  workers.push(w);
  await new Promise((r) => setTimeout(r, 5)); // distinct ids from the clock
}
step('2 workers on Riverside');

// ---------- stock: two materials in, one issue ----------
await call('store', 'POST', `/stores/${R.store.id}/receipts`, { materialId: cement.id, qty: 200, unitCostKes: 850 }, once());
await call('store', 'POST', `/stores/${R.store.id}/receipts`, { materialId: sand.id, qty: 20, unitCostKes: 3000 }, once());
await call('store', 'POST', `/stores/${R.store.id}/issue`, { materialId: cement.id, qty: 15, receivedByName: 'Foreman' }, once());
step('Riverside store: 200 cement and 20 sand in, 15 cement issued');

// ---------- two daily logs from the phone: yesterday approved, today waiting ----------
const acts = (await call('pm', 'GET', `/projects/${R.id}/activities`)).filter((a) => a.blockId === R.block.id);
const exc = acts.filter((a) => a.code === 'EXC');
const logFor = (logDate, incident) => ({
  id: uuid(), siteId: R.site.id, logDate, incidentReported: incident, notes: incident ? 'Excavation on A-01 and A-02. Trench edge slipped, area taped off.' : 'Excavation on A-01 done, A-02 half way.',
  weather: { morning: 'sunny', midday: 'cloudy', afternoon: incident ? 'light_rain' : 'sunny', rainHours: incident ? 1 : 0, workStopped: incident ? 'partial' : 'none', hoursLost: incident ? 1.5 : 0 },
  attendance: workers.map((w) => ({ workerId: w.id, status: 'present', hours: 8 })),
  activities: exc.map((a, i) => ({ activityId: a.id, qtyDone: incident ? 4 : i === 0 ? 10 : 6 })),
  materials: [{ materialId: cement.id, storeId: R.store.id, qtyUsed: 5 }],
  equipment: [{ equipmentId: R.equipment.id, hoursUsed: 6 }],
  submit: true,
});
const yesterday = logFor(day(-1), false);
await push([{ entity: 'daily_log', baseVersion: null, data: yesterday }]);
await call('pm', 'POST', `/logs/${yesterday.id}/approve`, {});
const today = logFor(day(0), true);
const incidentId = uuid();
const photo = async (logId) => {
  const id = uuid();
  await call('foreman', 'POST', `/sites/${R.site.id}/photos`, toSpringPhoto({ id, siteId: R.site.id, logId, purpose: 'weather_stoppage', takenAt: new Date().toISOString(), lat: -1.2921, lng: 36.8219 }));
  const form = new FormData();
  form.append('file', new Blob([Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64')], { type: 'image/jpeg' }), 'photo.jpg');
  await call('foreman', 'PUT', `/photos/${id}/file`, form);
};
await push([
  { entity: 'daily_log', baseVersion: null, data: today },
  { entity: 'incident', baseVersion: null, data: { id: incidentId, siteId: R.site.id, logId: today.id, type: 'near_miss', occurredAt: new Date().toISOString(), description: 'Trench edge slipped near a worker on A-02', immediateAction: 'Area taped off, shoring added' } },
], () => photo(today.id));
step("2 daily logs: yesterday's approved, today's waiting for approval");

// ---------- safety: two incidents (one triaged and closed) ----------
const second = uuid();
await push([{ entity: 'incident', baseVersion: null, data: { id: second, siteId: R.site.id, type: 'injury', occurredAt: new Date(Date.now() - 2 * 864e5).toISOString(), description: 'Cut hand on rebar tie wire', immediateAction: 'First aid given' } }]);
await call('safety', 'POST', `/incidents/${second}/triage`, { severity: 'FIRST_AID', statutoryNoticeRequired: false, rootCause: 'No gloves' });
const action = await call('safety', 'POST', `/incidents/${second}/actions`, { actionType: 'PREVENTIVE', description: 'Gloves issued to all steel fixers', ownerId: me.foreman, dueOn: day(2) });
await call('safety', 'POST', `/incident-actions/${action.id}/done`).catch(() => {});
const closed = await call('safety', 'POST', `/incidents/${second}/close`).catch(() => null);
if (closed?.awaitingSecondCloser) await call('pm', 'POST', `/incidents/${second}/close`).catch(() => {});
step('2 incidents: a near miss open, a first-aid cut closed');

// ---------- two issues, two risks ----------
await push([
  { entity: 'issue', baseVersion: null, data: { id: uuid(), siteId: R.site.id, title: 'Cement delivery late', category: 'materials', severity: 'high', description: 'Supplier moved delivery to Tuesday' } },
  { entity: 'issue', baseVersion: null, data: { id: uuid(), siteId: R.site.id, title: 'Water bowser not arrived', category: 'equipment', severity: 'medium' } },
]);
for (const [title, probability, impact, mitigation] of [['Long rains delay substructure', 4, 4, 'Pour foundations before the rains'], ['Steel price rise', 3, 3, 'Order Y12 steel this month']]) {
  await call('pm', 'POST', '/risks', { projectId: R.id, title, probability, impact, mitigation, reviewOn: day(14) });
}
step('2 issues, 2 risks');

// ---------- procurement: two requisitions, one ordered and delivered ----------
const reqA = (await call('se', 'POST', '/requisitions', { siteId: R.site.id, notes: 'Foundations A-01, A-02', lines: [{ materialId: cement.id, qty: 100 }] })).requisition;
await call('se', 'POST', '/requisitions', { siteId: R.site.id, notes: 'Mortar for walling', lines: [{ materialId: sand.id, qty: 10 }] });
await call('pm', 'POST', `/requisitions/${reqA.id}/decide`, { decision: 'APPROVED' });
const order = (await call('pm', 'POST', '/purchase-orders', { requisitionId: reqA.id, supplierId: suppliers[0].id, siteId: R.site.id, lines: [{ materialId: cement.id, qty: 100, unitPriceKes: 820 }] }, once())).order;
await call('store', 'POST', `/purchase-orders/${order.id}/deliveries`, { storeId: R.store.id, deliveryNoteNo: 'DN-1042', vehicleNo: 'KDA 123X', lines: [{ materialId: cement.id, qtyReceived: 98, qtyRejected: 2, condition: 'DAMAGED', discrepancy: 'Two bags wet' }] });
step('2 requisitions: one ordered and delivered (2 bags rejected), one waiting');

// ---------- wages for last week's approved day, two documents ----------
const period = await call('accountant', 'POST', `/sites/${R.site.id}/wage-periods`, { periodStart: day(-6), periodEnd: day(-1) });
await call('accountant', 'POST', `/wage-periods/${period.id}/generate`, {});
await call('accountant', 'POST', `/wage-periods/${period.id}/submit`, {});
step('wage sheet for the week, waiting for approval');
for (const [name, folder] of [['Site plan', 'DRAWINGS'], ['NCA registration', 'PERMITS']]) {
  const form = new FormData();
  form.append('file', new Blob(['%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n'], { type: 'application/pdf' }), `${name}.pdf`);
  await call('pm', 'POST', `/documents?${new URLSearchParams({ projectId: R.id, folder, name })}`, form);
}
step('2 documents');

// ---------- hide everything else (reversible) ----------
if (HIDE) {
  const keep = new Set(projects.map((p) => p.id));
  for (const p of await call('pm', 'GET', '/projects')) if (!keep.has(p.id) && !['CANCELLED', 'CLOSED'].includes(p.status)) await call('pm', 'PATCH', `/projects/${p.id}`, { status: 'CANCELLED' });
  const keepW = new Set(workers.map((w) => w.id));
  let left = 0;
  for (const w of await call('se', 'GET', '/workers')) if (!keepW.has(w.id) && w.status !== 'LEFT') { await call('se', 'PATCH', `/workers/${w.id}`, { status: 'LEFT', statusReason: 'Test data' }); left++; }
  step(`other projects cancelled; ${left} test workers marked Left`);
}
for (const role of Object.keys(PHONES)) await call(role, 'POST', '/notifications/read', { ids: 'all' }).catch(() => {});
step('notifications marked read');
console.log('Demo ready.');
