import { describe, expect, it } from 'vitest';
import { delayFlag, isLostDay, likelyCauses, type DelayInput } from './delay.js';
import { activityProgress, plannedPct, rollUp, sCurve } from './progress.js';
import { balance, daysOfStockLeft, isLowStock, signedQty } from './stock.js';
import { backoffMs, decidePush, nextSyncState, syncIsStale } from './sync.js';
import { deliveryMismatch, priceVariance, usageVariance } from './variance.js';
import { approvalRoute, differencesFromPrevious, generateWageLines, rateOn, sheetTotal, wageSms, type Rate } from './wages.js';

describe('activityProgress', () => {
  it.each([
    [{ plannedQty: 420, qtyDoneToDate: 210, latestPctStep: null, verified: false }, 50],
    [{ plannedQty: 3, qtyDoneToDate: 1, latestPctStep: null, verified: false }, 33.33],
    [{ plannedQty: 100, qtyDoneToDate: 130, latestPctStep: null, verified: false }, 99], // over-reported, not verified
    [{ plannedQty: 100, qtyDoneToDate: 100, latestPctStep: null, verified: true }, 100],
    [{ plannedQty: null, qtyDoneToDate: 0, latestPctStep: 75, verified: false }, 75],
    [{ plannedQty: 0, qtyDoneToDate: 5, latestPctStep: null, verified: false }, 0],
    [{ plannedQty: 10, qtyDoneToDate: -5, latestPctStep: null, verified: false }, 0],
  ])('%j → %s', (input, out) => expect(activityProgress(input)).toBe(out));
});

describe('rollUp', () => {
  it.each([
    [[], 0],
    [[{ weight: 1, pct: 50 }, { weight: 3, pct: 100 }], 87.5],
    [[{ weight: 0, pct: 50 }], 0],
    [[{ weight: -2, pct: 100 }, { weight: 2, pct: 40 }], 40],
  ])('%j → %s', (items, out) => expect(rollUp(items)).toBe(out));
});

describe('plannedPct', () => {
  it.each([
    ['2026-03-01', '2026-03-10', '2026-02-28', 0],
    ['2026-03-01', '2026-03-10', '2026-03-01', 10],
    ['2026-03-01', '2026-03-10', '2026-03-05', 50],
    ['2026-03-01', '2026-03-10', '2026-03-10', 100],
    ['2026-03-01', '2026-03-01', '2026-03-01', 100],
    [null, '2026-03-10', '2026-03-05', 0],
  ])('%s..%s on %s → %s', (s, e, d, out) => expect(plannedPct(s, e, d)).toBe(out));
});

describe('sCurve', () => {
  const acts = [
    { id: 'a', weight: 1, plannedStart: '2026-03-01', plannedEnd: '2026-03-10', plannedQty: 100 },
    { id: 'b', weight: 1, plannedStart: '2026-03-11', plannedEnd: '2026-03-20', plannedQty: null },
  ];
  const events = [
    { activityId: 'a', date: '2026-03-03', qtyDone: 40, pctStep: null },
    { activityId: 'a', date: '2026-03-09', qtyDone: 40, pctStep: null },
    { activityId: 'b', date: '2026-03-12', pctStep: 25, qtyDone: null },
  ];
  it('builds weekly planned and actual points, actual null in the future', () => {
    expect(sCurve(acts, events, '2026-03-01', '2026-03-20', '2026-03-12')).toEqual([
      { date: '2026-03-01', planned: 5, actual: 0 },
      { date: '2026-03-08', planned: 40, actual: 20 },
      { date: '2026-03-15', planned: 75, actual: null },
      { date: '2026-03-20', planned: 100, actual: null },
    ]);
  });
});

describe('delayFlag (blueprint 6.3)', () => {
  const base: DelayInput = { plannedPct: 50, actualPct: 50, plannedStart: '2026-03-01', plannedEnd: '2026-03-10', today: '2026-03-05', status: 'in_progress', hasBlockingIssue: false };
  it.each([
    [{}, 'on_track'],
    [{ actualPct: 46 }, 'on_track'], // within 5 points
    [{ actualPct: 45 }, 'at_risk'], // 5 behind
    [{ actualPct: 35 }, 'at_risk'], // 15 behind
    [{ actualPct: 34 }, 'delayed'], // more than 15
    [{ today: '2026-03-11', plannedPct: 100, actualPct: 99 }, 'delayed'], // end passed
    [{ actualPct: 0, plannedPct: 4 }, 'at_risk'], // start is late
    [{ actualPct: 0, plannedPct: 0, today: '2026-02-20' }, 'not_started'],
    [{ hasBlockingIssue: true }, 'blocked'],
    [{ status: 'blocked' }, 'blocked'],
    [{ status: 'verified', actualPct: 0, today: '2026-04-01' }, 'on_track'],
  ] as const)('%j → %s', (over, out) => expect(delayFlag({ ...base, ...over })).toBe(out));

  it('lists likely causes', () => {
    expect(likelyCauses({ weatherLostDays: 2, materialShortage: true, labourShortfallPct: 25, openIssue: true })).toEqual(['weather', 'material_shortage', 'labour_shortfall', 'open_issue']);
    expect(likelyCauses({ weatherLostDays: 0, materialShortage: false, labourShortfallPct: 10, openIssue: false })).toEqual([]);
  });

  it.each([
    [5, 4, 'partial', true],
    [4, 4, 'partial', false],
    [0, 4, 'full', true],
    [6, 4, 'none', false],
  ] as const)('lost day: %s h lost, threshold %s, stopped %s → %s', (h, t, s, out) => expect(isLostDay(h, t, s)).toBe(out));
});

describe('stock', () => {
  it.each([
    ['in', 10, 10],
    ['return', 2, 2],
    ['transfer_in', 3, 3],
    ['issue', 4, -4],
    ['transfer_out', 1, -1],
    ['write_off', 5, -5],
    ['count_adjust', -2, -2],
  ] as const)('%s %s → %s', (t, q, out) => expect(signedQty(t, q)).toBe(out));
  it('rejects non-positive quantities for directional moves', () => {
    expect(() => signedQty('issue', 0)).toThrow();
    expect(() => signedQty('in', -1)).toThrow();
  });
  it('balance is the sum of rows', () => {
    expect(balance([{ qty: 100 }, { qty: -40.5 }, { qty: -0.25 }, { qty: 2 }])).toBe(61.25);
    expect(balance([])).toBe(0);
  });
  it.each([
    [100, 10, 10],
    [5, 10, 0],
    [100, 0, null],
    [-3, 2, 0],
  ])('daysOfStockLeft(%s, %s) → %s', (b, u, out) => expect(daysOfStockLeft(b, u)).toBe(out));
  it('low stock', () => {
    expect(isLowStock(9, 10)).toBe(true);
    expect(isLowStock(10, 10)).toBe(false);
    expect(isLowStock(0, null)).toBe(false);
  });
});

describe('variance checks', () => {
  it('cement 30 percent above norm (blueprint example)', () => {
    // 18 m2 blockwork at 0.25 bags/m2 + 0% waste = 4.5 bags allowed; 5.85 used = 30% over
    expect(usageVariance({ material: 'Cement', used: 5.85, qtyDone: 18, workUnit: 'm2', activity: 'blockwork', normPerUnit: 0.25, wastePct: 0 })).toEqual({
      code: 'usage_above_norm',
      pct: 30,
      message: 'Cement is 30 percent above what 18 m2 of blockwork should need.',
    });
  });
  it('within norm plus waste is fine', () => {
    expect(usageVariance({ material: 'Cement', used: 4.9, qtyDone: 18, workUnit: 'm2', activity: 'blockwork', normPerUnit: 0.25, wastePct: 10 })).toBeNull();
  });
  it('usage with no progress', () => {
    expect(usageVariance({ material: 'Cement', used: 40, qtyDone: 0, workUnit: 'm2', activity: 'slab', normPerUnit: 0.8, wastePct: 5 })?.code).toBe('large_issue_no_progress');
    expect(usageVariance({ material: 'Cement', used: 0, qtyDone: 0, workUnit: 'm2', activity: 'slab', normPerUnit: 0.8, wastePct: 5 })).toBeNull();
  });
  it.each([
    [880, 800, 5, 'price_above_list'],
    [820, 800, 5, null],
    [900, 0, 5, null],
  ])('price %s vs list %s tol %s → %s', (price, listPrice, tolerancePct, code) =>
    expect(priceVariance({ material: 'Cement', price, listPrice, tolerancePct })?.code ?? null).toBe(code));
  it('delivery mismatch', () => {
    expect(deliveryMismatch({ material: 'Cement', ordered: 100, onNote: 100, received: 100 })).toBeNull();
    expect(deliveryMismatch({ material: 'Cement', ordered: 100, onNote: 100, received: 96 })?.message).toBe('Cement: ordered 100, delivery note says 100, received 96.');
  });
});

describe('wages', () => {
  const rates: Rate[] = [
    { workerId: 'w1', effectiveFrom: '2026-01-01', dailyRateKes: 700, overtimeHourlyKes: 131 },
    { workerId: 'w1', effectiveFrom: '2026-03-04', dailyRateKes: 800, overtimeHourlyKes: 150 },
    { workerId: 'w2', effectiveFrom: '2026-01-01', dailyRateKes: 1000, overtimeHourlyKes: 188 },
  ];
  it('picks the rate in force on the day', () => {
    expect(rateOn(rates, 'w1', '2026-03-03')?.dailyRateKes).toBe(700);
    expect(rateOn(rates, 'w1', '2026-03-04')?.dailyRateKes).toBe(800);
    expect(rateOn(rates, 'w3', '2026-03-04')).toBeNull();
  });
  it('builds lines from attendance with half days, overtime, rate change and deductions', () => {
    const days = [
      { workerId: 'w1', date: '2026-03-02', status: 'present', overtimeHours: 0 },
      { workerId: 'w1', date: '2026-03-03', status: 'half_day', overtimeHours: 0 },
      { workerId: 'w1', date: '2026-03-04', status: 'present', overtimeHours: 2 },
      { workerId: 'w2', date: '2026-03-02', status: 'absent', overtimeHours: 0 },
      { workerId: 'w3', date: '2026-03-02', status: 'present', overtimeHours: 0 },
    ] as const;
    const { lines, missingRates } = generateWageLines(days, rates, new Map([['w1', 500]]));
    // w1: 700 + 350 + 800 + 2*150 = 2150 gross, 500 advance → 1650
    expect(lines).toEqual([{ workerId: 'w1', days: 2.5, overtimeHours: 2, grossKes: 2150, deductionsKes: 500, netKes: 1650 }]);
    expect(missingRates).toEqual(['w3']);
    expect(sheetTotal(lines)).toBe(1650);
  });
  it('deductions never make net negative', () => {
    const { lines } = generateWageLines([{ workerId: 'w2', date: '2026-03-02', status: 'present', overtimeHours: 0 }], rates, new Map([['w2', 5000]]));
    expect(lines[0]).toMatchObject({ grossKes: 1000, deductionsKes: 1000, netKes: 0 });
  });
  it.each([
    [500_000, 500_000, 'project_manager'],
    [500_001, 500_000, 'owner'],
    [1, 0, 'owner'],
  ] as const)('approval route %s vs limit %s → %s', (t, l, out) => expect(approvalRoute(t, l)).toBe(out));
  it('highlights differences from last week', () => {
    const line = (workerId: string, netKes: number) => ({ workerId, days: 0, overtimeHours: 0, grossKes: netKes, deductionsKes: 0, netKes });
    expect(differencesFromPrevious([line('a', 1000), line('b', 1300), line('c', 500), line('d', 10)], [line('a', 1000), line('b', 1000), line('d', 0)])).toEqual([
      { workerId: 'b', previousKes: 1000, currentKes: 1300 },
      { workerId: 'c', previousKes: 0, currentKes: 500 },
      { workerId: 'd', previousKes: 0, currentKes: 10 },
    ]);
  });
  it('worker SMS stays under 160 characters in both languages', () => {
    for (const l of ['en', 'sw'] as const) expect(wageSms(l, 6, 1_234_567, 'Friday').length).toBeLessThanOrEqual(160);
    expect(wageSms('en', 6, 3600, 'Friday')).toBe('MSINGI: 6 days worked this week. KES 3,600 due Friday. Wrong? Tell your foreman.');
  });
});

describe('sync', () => {
  it.each([
    [null, null, 'accept'],
    [{ rowVersion: 5, status: 'draft', authorId: 'me' }, 5, 'accept'],
    [{ rowVersion: 6, status: 'draft', authorId: 'me' }, 5, 'conflict'],
    [{ rowVersion: 6, status: 'draft', authorId: 'me' }, null, 'conflict'],
    [{ rowVersion: 5, status: 'approved', authorId: 'me' }, 5, 'reject'],
    [{ rowVersion: 5, status: 'draft', authorId: 'other' }, 5, 'reject'],
  ] as const)('server %j base %s → %s', (server, base, kind) => expect(decidePush(server, base, 'me').kind).toBe(kind));
  it('approved records are never overwritten', () => {
    expect(decidePush({ rowVersion: 1, status: 'approved' }, 1, 'me')).toEqual({ kind: 'reject', code: 'record_locked' });
  });
  it('state machine follows the documented transitions', () => {
    expect(nextSyncState('queued', 'push_started')).toBe('pushing');
    expect(nextSyncState('pushing', 'network_error')).toBe('queued');
    expect(nextSyncState('pushing', 'accepted')).toBe('synced');
    expect(nextSyncState('pushing', 'conflict')).toBe('conflict');
    expect(nextSyncState('conflict', 'resolved')).toBe('queued');
    expect(nextSyncState('rejected', 'edited')).toBe('queued');
    expect(() => nextSyncState('synced', 'accepted')).toThrow();
  });
  it('backoff and staleness', () => {
    expect(backoffMs(0)).toBe(5000);
    expect(backoffMs(3)).toBe(40000);
    expect(backoffMs(20)).toBe(900000);
    expect(syncIsStale(null, 0)).toBe(true);
    expect(syncIsStale(0, 24 * 3600_000)).toBe(false);
    expect(syncIsStale(0, 24 * 3600_000 + 1)).toBe(true);
  });
});
