import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';

const spec = JSON.parse(readFileSync(resolve(__dirname, '../../../../../../docs/api/spring-openapi.json'), 'utf8')) as { paths: Record<string, Record<string, unknown>> };
const inSpec = (call: string) => {
  const [method = '', url = ''] = call.split(' ');
  const path = url.replace('/api/v1', '').split('?')[0] ?? '';
  return Object.entries(spec.paths).some(([p, ops]) => method.toLowerCase() in ops && new RegExp(`^${p.replace('/api/v1', '').replace(/\{[^}]+\}/g, '[^/]+')}$`).test(path));
};

const PERIOD = {
  id: 'P1', siteId: 's1', periodStart: '2026-12-14', periodEnd: '2026-12-14', status: 'GENERATED', totalNetKes: 1350,
  lines: [{ id: 'ln1', workerName: 'TEST worker', daysWorked: 1, overtimeHours: 1, grossKes: 1350, deductionsKes: 0, netKes: 1350, paymentStatus: 'PENDING' }],
};
const ROWS: Record<string, unknown> = { '/sites/s1': { id: 's1', name: 'TEST site' }, '/sites/s1/wage-periods': [PERIOD], '/wage-periods/P1': PERIOD };

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

async function spring() {
  const calls: { call: string; body: unknown; headers: Headers }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    calls.push({ call: `${init?.method ?? 'GET'} ${String(input)}`, body: init?.body ? JSON.parse(String(init.body)) : null, headers: new Headers(init?.headers) });
    const path = String(input).replace('/api/v1', '').split('?')[0] ?? '';
    return new Response(JSON.stringify(ROWS[path] ?? PERIOD), { status: 200 });
  });
  return { mod: await import('./wages'), calls };
}

it('lists, opens and works a wage sheet with Spring calls that exist in the spec', async () => {
  const { mod, calls } = await spring();
  expect(await mod.fetchPeriods('s1')).toEqual([expect.objectContaining({ id: 'P1', siteName: 'TEST site', status: 'generated', totalKes: 1350, workers: 1, paid: 0 })]);
  const sheet = await mod.fetchSheet('P1');
  expect(sheet.lines[0]).toMatchObject({ workerName: 'TEST worker', days: 1, overtimeHours: 1, netKes: 1350, payStatus: 'pending' });
  await mod.openPeriod('s1', '2026-12-14', '2026-12-14');
  for (const a of ['generate', 'submit', 'return', 'approve', 'pay']) await mod.sheetAction('P1', a, a === 'approve');
  await mod.payCash(['ln1'], 'Sheet 7');
  expect(calls.map((c) => c.call).filter((c) => !inSpec(c))).toEqual([]);
  expect(calls.find((c) => c.call.endsWith('/sites/s1/wage-periods') && c.call.startsWith('POST'))?.body).toEqual({ periodStart: '2026-12-14', periodEnd: '2026-12-14' });
  expect(calls.find((c) => c.call.endsWith('/approve'))?.body).toEqual({ override: true });
  expect(calls.find((c) => c.call.endsWith('/pay'))?.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/);
  expect(calls.find((c) => c.call.endsWith('/pay-cash'))?.body).toEqual({ reference: 'Sheet 7' });
});
