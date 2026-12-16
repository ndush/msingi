import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';

const load = (f: string) => JSON.parse(readFileSync(resolve(__dirname, `../../../../../../docs/api/${f}`), 'utf8')) as { paths: Record<string, Record<string, unknown>> };
// Today's Spring spec plus the endpoints we asked for (the app tries those first).
const spec = { paths: { ...load('spring-openapi.json').paths } };
for (const [p, ops] of Object.entries(load('spring-openapi-proposed.json').paths)) spec.paths[p] = { ...spec.paths[p], ...ops };
/** Does `GET /sites/abc/logs` match a GET operation in the Spring spec? */
const inSpec = (call: string) => {
  const [method = '', url = ''] = call.split(' ');
  const path = url.replace('/api/v1', '').split('?')[0] ?? '';
  return Object.entries(spec.paths).some(([p, ops]) => method.toLowerCase() in ops && new RegExp(`^${p.replace('/api/v1', '').replace(/\{[^}]+\}/g, '[^/]+')}$`).test(path));
};

const ROWS: Record<string, unknown> = {
  '/logs/L1': { id: 'L1', siteId: 's1', logDate: '2026-12-10', status: 'SUBMITTED', authorId: 'u1', attendance: [{ workerId: 'w1', status: 'PRESENT', hours: 8 }] },
  '/sites/s1': { id: 's1', name: 'Mombasa', projectId: 'p1' },
  '/sites/s1/logs': [{ id: 'L1', logDate: '2026-12-10', status: 'SUBMITTED', authorId: 'u1' }, { id: 'L0', logDate: '2026-12-09', status: 'APPROVED', authorId: 'u1' }],
  '/users': [{ id: 'u1', name: 'Juma' }],
  '/projects': [{ id: 'p1', name: 'TEST smoke' }],
  '/projects/p1/sites': [{ id: 's1', name: 'Mombasa' }, { id: 's2', name: 'Nyahururu' }],
  '/sites/s2/logs': [{ id: 'L2', logDate: '2026-12-11', status: 'SUBMITTED', authorId: 'u1' }],
  '/workers': [{ id: 'w1', name: 'Otieno', trade: 'MASON' }],
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

async function springLogs() {
  const calls: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const call = `${init?.method ?? 'GET'} ${String(input)}`;
    calls.push(call);
    const path = String(input).replace('/api/v1', '').split('?')[0] ?? '';
    // A role that may not read materials gets 403; the page must still load.
    if (path === '/materials') return new Response('{"code":"FORBIDDEN"}', { status: 403 });
    if (path === '/logs') return new Response(JSON.stringify([{ id: 'L9', projectId: 'p1', siteId: 's2', logDate: '2026-12-12', status: 'SUBMITTED', authorId: 'u1', headcount: 3 }]), { status: 200 });
    return new Response(JSON.stringify(ROWS[path] ?? []), { status: 200 });
  });
  return { mod: await import('./logs'), calls };
}

it('builds the approval queue for one site from Spring calls that exist in the spec', async () => {
  const { mod, calls } = await springLogs();
  const rows = await mod.fetchLogs('submitted', 's1');
  expect(rows).toEqual([expect.objectContaining({ id: 'L1', siteName: 'Mombasa', authorName: 'Juma', status: 'submitted' })]);
  expect(calls.filter((c) => !inSpec(c))).toEqual([]);
});

it('loads one log with names, tolerating a forbidden lookup', async () => {
  const { mod, calls } = await springLogs();
  const log = await mod.fetchLog('L1');
  expect(log).toMatchObject({ siteName: 'Mombasa', authorId: 'u1', authorName: 'Juma', status: 'submitted' });
  expect(log.attendance[0]).toMatchObject({ workerName: 'Otieno', trade: 'mason', hours: 8 });
  expect(calls.filter((c) => !inSpec(c))).toEqual([]);
});

it('with no site chosen, the queue is one GET /logs plus site names per project', async () => {
  const { mod, calls } = await springLogs();
  const rows = await mod.fetchLogs('submitted', null);
  expect(rows).toEqual([expect.objectContaining({ id: 'L9', siteName: 'Nyahururu', authorName: 'Juma', headcount: 3 })]);
  expect(calls.filter((c) => c.includes('/logs') && !c.includes('/api/v1/logs?'))).toEqual([]);
  expect(calls.filter((c) => !inSpec(c))).toEqual([]);
});
