import { describe, expect, it } from 'vitest';
import { PERMISSIONS, roleHas, type Permission } from './permissions.js';
import { can, type Actor } from './policy.js';
import { ROLES, type Role } from './roles.js';

const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';
const actor = (role: Role, over: Partial<Actor> = {}): Actor => ({ id: `u-${role}`, role, projectIds: [P1], ...over });

describe('role matrix (blueprint section 4)', () => {
  // [role, permission, expected]. One row per "can do" / "cannot do" statement in the blueprint.
  const cases: [Role, Permission, boolean][] = [
    ['owner', 'org.update', true],
    ['project_manager', 'org.update', false], // PM cannot change organisation settings
    ['project_manager', 'log.approve', true],
    ['project_manager', 'requisition.approve', true],
    ['project_manager', 'wages.approve', true],
    ['site_engineer', 'log.create', true],
    ['site_engineer', 'log.submit', true],
    ['site_engineer', 'log.approve', false],
    ['site_engineer', 'progress.update', true],
    ['foreman', 'log.create', true],
    ['foreman', 'attendance.record', true],
    ['foreman', 'photo.capture', true],
    ['foreman', 'worker.rates.read', false], // foreman cannot see rates and wages
    ['foreman', 'wages.read', false],
    ['storekeeper', 'delivery.record', true],
    ['storekeeper', 'stock.move', true],
    ['storekeeper', 'stock.writeoff.approve', false], // cannot approve own write-offs
    ['safety_officer', 'incident.triage', true],
    ['safety_officer', 'incident.investigate', true],
    ['safety_officer', 'log.create', false], // cannot edit logs
    ['safety_officer', 'log.approve', false],
    ['qs_accountant', 'wages.generate', true],
    ['qs_accountant', 'worker.rates.read', true],
    ['qs_accountant', 'po.create', true],
    ['qs_accountant', 'log.create', false], // cannot edit site records
    ['qs_accountant', 'stock.move', false],
    ['subcontractor', 'progress.update', true],
    ['subcontractor', 'log.read', false], // anything else is denied
    ['subcontractor', 'worker.read', false],
    ['client_viewer', 'report.read', false], // Spring refuses every report to the client viewer
    ['site_engineer', 'report.read', true],
    ['client_viewer', 'log.create', false],
    ['client_viewer', 'costs.read', false], // no costs unless allowed
    ['client_viewer', 'incident.report', false],
  ];
  it.each(cases)('%s / %s → %s', (role, permission, expected) => {
    expect(roleHas(role, permission)).toBe(expected);
  });

  it('owner can do everything except author-restricted field capture', () => {
    const ownerDenied = (Object.keys(PERMISSIONS) as Permission[]).filter((p) => !roleHas('owner', p));
    // Owner directs; logs, attendance and store movements are recorded by people on site.
    expect(ownerDenied.sort()).toEqual(
      [
        'attendance.record', 'delivery.record', 'incident.close', 'incident.investigate', 'incident.triage',
        'inspection.run', 'log.amend', 'log.create', 'log.submit', 'overtime.approve', 'photo.capture',
        'progress.update', 'requisition.create', 'stock.move', 'stock.writeoff.request', 'wages.generate', 'wages.submit',
      ].sort(),
    );
  });

  it('every permission lists only known roles', () => {
    for (const roles of Object.values(PERMISSIONS)) for (const r of roles) expect(ROLES).toContain(r);
  });
});

describe('can(): context rules', () => {
  it('denies roles not in the matrix', () => {
    expect(can(actor('foreman'), 'log.approve')).toEqual({ allowed: false, reason: 'role' });
  });

  it('requires project assignment except for owners', () => {
    expect(can(actor('project_manager'), 'log.approve', { projectId: P2 })).toEqual({ allowed: false, reason: 'not_assigned' });
    expect(can(actor('project_manager'), 'log.approve', { projectId: P1 })).toEqual({ allowed: true });
    expect(can(actor('owner', { projectIds: [] }), 'log.approve', { projectId: P2 })).toEqual({ allowed: true });
  });

  it.each(['log.approve', 'log.return', 'requisition.approve', 'stock.writeoff.approve', 'activity.verify'] as const)(
    'author cannot %s their own record, even as owner',
    (permission) => {
      const owner = actor('owner');
      expect(can(owner, permission, { authorId: owner.id })).toEqual({ allowed: false, reason: 'author_cannot_approve' });
      expect(can(owner, permission, { authorId: 'someone-else' })).toEqual({ allowed: true });
    },
  );

  it('author cannot approve a wage sheet they generated', () => {
    const pm = actor('project_manager');
    expect(can(pm, 'wages.approve', { authorId: pm.id, amountKes: 1, pmApprovalLimitKes: 100 })).toEqual({
      allowed: false,
      reason: 'author_cannot_approve',
    });
  });

  it('overtime approval by the engineer who recorded it is denied', () => {
    const eng = actor('site_engineer');
    expect(can(eng, 'overtime.approve', { authorId: eng.id })).toEqual({ allowed: false, reason: 'author_cannot_approve' });
  });

  describe('PM wage approval limit', () => {
    const pm = actor('project_manager');
    it.each([
      [500_000, 500_000, true],
      [500_001, 500_000, false],
      [1, undefined, false],
      [undefined, 500_000, false],
    ])('amount %s with limit %s → %s', (amountKes, pmApprovalLimitKes, allowed) => {
      const d = can(pm, 'wages.approve', { authorId: 'acct', amountKes, pmApprovalLimitKes });
      expect(d.allowed).toBe(allowed);
      if (!d.allowed) expect(d.reason).toBe('above_limit');
    });
    it('owner has no limit', () => {
      expect(can(actor('owner'), 'wages.approve', { authorId: 'acct', amountKes: 99_000_000 })).toEqual({ allowed: true });
    });
  });

  it('subcontractors update only their own activities', () => {
    const sub = actor('subcontractor', { subcontractorId: 'sub-a' });
    expect(can(sub, 'progress.update', { subcontractorId: 'sub-a' })).toEqual({ allowed: true });
    expect(can(sub, 'progress.update', { subcontractorId: 'sub-b' })).toEqual({ allowed: false, reason: 'not_own_work' });
    expect(can(sub, 'progress.update', { subcontractorId: null })).toEqual({ allowed: false, reason: 'not_own_work' });
    expect(can(actor('subcontractor'), 'progress.update', { subcontractorId: 'sub-a' })).toEqual({
      allowed: false,
      reason: 'not_own_work',
    });
  });

  it('client viewers read approved logs only', () => {
    expect(can(actor('client_viewer'), 'log.read', { status: 'approved' })).toEqual({ allowed: true });
    expect(can(actor('client_viewer'), 'log.read', { status: 'submitted' })).toEqual({ allowed: false, reason: 'not_approved' });
  });
});
