import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';

const spec = JSON.parse(readFileSync(resolve(__dirname, '../../../../../../docs/api/spring-openapi.json'), 'utf8')) as { paths: Record<string, Record<string, unknown>> };
const inSpec = (call: string) => {
  const [method = '', url = ''] = call.split(' ');
  const path = url.replace('/api/v1', '').split('?')[0] ?? '';
  return Object.entries(spec.paths).some(([p, ops]) => method.toLowerCase() in ops && new RegExp(`^${p.replace('/api/v1', '').replace(/\{[^}]+\}/g, '[^/]+')}$`).test(path));
};

const INCIDENT = { id: 'i1', siteId: 's1', incidentType: 'NEAR_MISS', status: 'REPORTED', occurredAt: new Date().toISOString(), description: 'accident', reportedBy: 'u1' };
const ROWS: Record<string, unknown> = {
  '/projects/p1/sites': [{ id: 's1', name: 'TEST site' }],
  '/sites/s1': { id: 's1', name: 'TEST site' },
  '/sites/s1/incidents': [INCIDENT],
  '/incidents/i1': INCIDENT,
  '/users': [{ id: 'u1', name: 'TEST foreman', role: 'FOREMAN', status: 'ACTIVE' }],
  '/incidents/i1/actions': { id: 'a1' },
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

it('reads incidents and safety figures, and triages, from Spring calls that exist in the spec', async () => {
  const calls: { call: string; body: unknown }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    calls.push({ call: `${init?.method ?? 'GET'} ${String(input)}`, body: init?.body ? JSON.parse(String(init.body)) : null });
    const path = String(input).replace('/api/v1', '').split('?')[0] ?? '';
    return new Response(JSON.stringify(ROWS[path] ?? {}), { status: 200 });
  });
  const mod = await import('./safety');
  expect(await mod.fetchIncidents(null, 'p1')).toEqual([expect.objectContaining({ id: 'i1', siteName: 'TEST site', type: 'near_miss', reportedByName: 'TEST foreman' })]);
  expect(await mod.fetchStats('p1')).toEqual({ daysWithoutLostTime: null, nearMisses30d: 1, openIncidents: 1 });
  expect(await mod.fetchIncident('i1')).toMatchObject({ status: 'reported', siteName: 'TEST site' });
  expect(await mod.fetchUsers()).toEqual([expect.objectContaining({ id: 'u1', active: true })]);
  await mod.triage('i1', { severity: 'none', rootCause: 'Loose board' });
  await mod.addAction('i1', { description: 'Tie boards', ownerId: 'u1', due: '2026-12-20', preventive: true });
  expect(calls.map((c) => c.call).filter((c) => !inSpec(c))).toEqual([]);
  expect(calls.find((c) => c.call.endsWith('/triage'))?.body).toEqual({ severity: 'NONE', rootCause: 'Loose board', statutoryNoticeRequired: false });
  expect(calls.find((c) => c.call.endsWith('/actions'))?.body).toEqual({ actionType: 'PREVENTIVE', description: 'Tie boards', ownerId: 'u1', dueOn: '2026-12-20' });
});
