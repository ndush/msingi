import { logSchema } from '@msingi/shared';
import { describe, expect, it } from 'vitest';
import { logChecks, siteWorkers, toLogInput, type LogInput, type PulledLog } from './local';
import type { SqliteStore } from './sync/sqlite';

const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('toLogInput', () => {
  it('turns a pulled log (server fields, nulls, numeric strings) into the strict push shape', () => {
    const pulled = {
      id: u(1), siteId: u(2), logDate: '2026-12-11', status: 'returned', authorId: u(9), returnedComment: 'Fix hours', warnings: null, rowVersion: 42, amendsLogId: null,
      weather: { morning: 'sunny', midday: 'cloudy', afternoon: 'light_rain', rainHours: 1, workStopped: 'none', hoursLost: 0 },
      noWorkReason: null, incidentReported: false, visitors: null, notes: 'Slab poured',
      attendance: [{ id: u(3), workerId: u(4), status: 'present', hours: '8.0', overtimeHours: 0, overtimeNote: null, activityId: null, crew: null }],
      activities: [{ id: u(5), activityId: u(6), qtyDone: '12.50', pctStep: null, notes: null }],
      materials: [{ id: u(7), materialId: u(8), storeId: u(10), qtyUsed: '3', activityId: null }],
      equipment: [],
    } as unknown as PulledLog;
    const input = toLogInput(pulled);
    const parsed = logSchema.safeParse(JSON.parse(JSON.stringify(input)));
    expect(parsed.success ? null : parsed.error.flatten()).toBeNull();
    expect(input.activities[0]?.qtyDone).toBe(12.5);
    expect(input.attendance[0]?.hours).toBe(8);
  });
});

describe('logChecks', () => {
  const log = (p: Partial<LogInput> = {}): LogInput => ({ id: u(1), siteId: u(2), logDate: '2026-12-14', incidentReported: false, weather: { morning: 'sunny', midday: 'sunny', afternoon: 'sunny', rainHours: 0, workStopped: 'none', hoursLost: 0 }, attendance: [], activities: [], materials: [], equipment: [], ...p });
  const keys = (l: LogInput, c = { workers: 0, photos: 1, incidentOpened: false }) => logChecks(l, c).map((x) => `${x.key}${x.blocking ? '!' : ''}`);
  it('blocks an empty log without a reason, and an incident not yet reported', () => {
    expect(keys(log({ incidentReported: true }))).toEqual(['log.incidentNeeded!', 'log.warnNoAttendance!']);
    expect(keys(log({ noWorkReason: 'Holiday' }))).toEqual([]);
  });
  it('warns about unmarked workers, missing work and stoppage photos', () => {
    const l = log({ attendance: [{ id: u(3), workerId: u(4), status: 'present', hours: 8, overtimeHours: 0 }], weather: { ...log().weather, workStopped: 'partial', hoursLost: 2 } });
    expect(keys(l, { workers: 3, photos: 0, incidentOpened: false })).toEqual(['log.warnUnmarked', 'log.warnNoWork', 'log.warnStopPhoto']);
  });
});

describe('siteWorkers', () => {
  const rows: Record<string, unknown[]> = {
    workers: [{ id: 'w1', name: 'Bea', status: 'active' }, { id: 'w2', name: 'Ali', status: 'active' }, { id: 'w3', name: 'Cy', status: 'left' }, { id: 'w4', name: 'Dan', status: 'active' }],
    inductions: [{ workerId: 'w1', siteId: 's1', inductedOn: '2026-11-01', expiresOn: null }, { workerId: 'w2', siteId: 's1', expiresOn: '2026-12-01' }, { workerId: 'w4', siteId: 's2' }],
  };
  const store = (r: Record<string, unknown[]>) => ({ list: (e: string) => Promise.resolve(r[e] ?? []) }) as unknown as SqliteStore;
  it('lists active workers inducted on the site and not expired', async () => {
    expect((await siteWorkers(store(rows), 's1', '2026-12-15')).map((w) => w.id)).toEqual(['w1']);
    expect((await siteWorkers(store(rows), 's1', '2026-11-30')).map((w) => w.id)).toEqual(['w2', 'w1']);
    // Spring refuses attendance before the induction day (ATTENDANCE_BLOCKED).
    expect((await siteWorkers(store(rows), 's1', '2026-10-31')).map((w) => w.id)).toEqual(['w2']);
  });
  it('lists every active worker when the phone has no inductions yet', async () => {
    expect((await siteWorkers(store({ workers: rows.workers ?? [] }), 's1', '2026-12-15')).map((w) => w.id)).toEqual(['w2', 'w1', 'w4']);
  });
});
