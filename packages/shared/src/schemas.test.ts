import { describe, expect, it } from 'vitest';
import { activityEntrySchema, activitySchema, attendanceEntrySchema, fieldLoginSchema, isOfficeRole, kenyanPhone, officeLoginSchema, orgSettingsSchema, userCreateSchema, wagePeriodSchema, workerCreateSchema, workerPatchSchema } from './index.js';

describe('kenyanPhone', () => {
  it.each([
    ['0712 345 678', '+254712345678'],
    ['254712345678', '+254712345678'],
    ['+254 112-345-678', '+254112345678'],
  ])('%s → %s', (input, out) => expect(kenyanPhone.parse(input)).toBe(out));

  it.each(['0812345678', '12345', '+255712345678'])('rejects %s', (input) => {
    expect(kenyanPhone.safeParse(input).success).toBe(false);
  });
});

describe('strict schemas reject unknown fields', () => {
  it('field login', () => {
    expect(fieldLoginSchema.safeParse({ phone: '0712345678', pin: '1234', role: 'owner' }).success).toBe(false);
  });
  it('office login', () => {
    expect(officeLoginSchema.parse({ email: ' A@B.co ', password: 'x'.repeat(12) }).email).toBe('a@b.co');
  });
});

describe('userCreateSchema', () => {
  it('needs a phone or an email', () => {
    expect(userCreateSchema.safeParse({ name: 'Wanjiru', role: 'foreman' }).success).toBe(false);
    expect(userCreateSchema.parse({ name: 'Wanjiru', role: 'foreman', phone: '0712345678' }).projectIds).toEqual([]);
  });
});

describe('orgSettingsSchema defaults', () => {
  it('fills blueprint defaults', () => {
    expect(orgSettingsSchema.parse({})).toEqual({
      pmWageApprovalLimitKes: 0,
      poOwnerApprovalAboveKes: 500_000,
      priceTolerancePct: 5,
      logDueHourLocal: 19,
      missingLogAlertHourLocal: 9,
      lostDayThresholdHours: 4,
      wageCycle: 'weekly',
      dataRetentionYears: 7,
    });
  });
});

describe('isOfficeRole', () => {
  it.each([
    ['owner', true],
    ['qs_accountant', true],
    ['foreman', false],
    ['storekeeper', false],
  ] as const)('%s → %s', (role, expected) => expect(isOfficeRole(role)).toBe(expected));
});

describe('domain rules in plain language', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const msg = (r: { success: boolean; error?: { issues: { message: string }[] } }) => r.error?.issues[0]?.message;

  it.each([
    ['worker needs consent', () => workerCreateSchema.safeParse({ name: 'Otieno', nationalId: '12345678', trade: 'mason', workerType: 'casual', consent: false }), 'The worker must agree to SMS and data use'],
    ['blocking needs a reason', () => workerPatchSchema.safeParse({ status: 'blocked' }), 'Give a reason for blocking'],
    ['overtime needs a note', () => attendanceEntrySchema.safeParse({ id, workerId: id, status: 'present', hours: 8, overtimeHours: 2 }), "Overtime needs the engineer's approval note"],
    ['work needs qty or step', () => activityEntrySchema.safeParse({ id, activityId: id }), 'Enter a quantity or pick a step'],
    ['wage period runs forward', () => wagePeriodSchema.safeParse({ siteId: id, periodStart: '2026-12-10', periodEnd: '2026-12-01' }), undefined],
    ['activity ends after it starts', () => activitySchema.safeParse({ projectId: id, phaseId: id, code: 'A-1', name: 'Walls', plannedStart: '2026-12-10', plannedEnd: '2026-12-01' }), 'End must be on or after start'],
  ])('%s', (_name, run, expected) => {
    const r = run();
    expect(r.success).toBe(false);
    if (expected) expect(msg(r)).toBe(expected);
  });

  it('accepts the valid versions', () => {
    expect(workerPatchSchema.safeParse({ status: 'blocked', statusReason: 'Left site' }).success).toBe(true);
    expect(attendanceEntrySchema.safeParse({ id, workerId: id, status: 'present', hours: 8, overtimeHours: 2, overtimeNote: 'Eng. approved' }).success).toBe(true);
    expect(activityEntrySchema.safeParse({ id, activityId: id, pctStep: 50 }).success).toBe(true);
    expect(wagePeriodSchema.safeParse({ siteId: id, periodStart: '2026-12-01', periodEnd: '2026-12-07' }).success).toBe(true);
  });
});
