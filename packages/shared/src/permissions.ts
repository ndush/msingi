import { FINANCE_ROLES, ROLES, WORKER_PII_ROLES, type Role } from './roles.js';

const ALL_STAFF: readonly Role[] = ROLES;
const SITE_AUTHORS: readonly Role[] = ['site_engineer', 'foreman'];
const APPROVERS: readonly Role[] = ['owner', 'project_manager'];

/**
 * Role-level permission matrix (blueprint section 4). A role absent from a list is denied.
 * Context rules (project assignment, author-cannot-approve, limits, ownership) live in policy.ts.
 */
export const PERMISSIONS = {
  'org.read': ALL_STAFF,
  'org.update': ['owner'],
  'users.read': ['owner', 'project_manager'],
  'users.manage': ['owner'],
  'audit.read': ['owner'],
  'settings.manage': ['owner'],

  'project.read': ALL_STAFF,
  'project.manage': APPROVERS,
  'structure.manage': APPROVERS,
  'plan.manage': APPROVERS,

  'log.read': ['owner', 'project_manager', 'site_engineer', 'foreman', 'safety_officer', 'qs_accountant', 'client_viewer'],
  'log.create': SITE_AUTHORS,
  'log.submit': SITE_AUTHORS,
  'log.approve': APPROVERS,
  'log.return': APPROVERS,
  'log.amend': SITE_AUTHORS,

  'progress.update': ['site_engineer', 'foreman', 'subcontractor'],
  'activity.verify': ['site_engineer', 'project_manager', 'owner'],

  'worker.read': ['owner', 'project_manager', 'site_engineer', 'foreman', 'safety_officer', 'qs_accountant', 'storekeeper'],
  'worker.create': ['owner', 'project_manager', 'site_engineer', 'foreman'],
  'worker.update': ['owner', 'project_manager', 'site_engineer', 'qs_accountant'],
  'worker.pii.read': WORKER_PII_ROLES,
  'worker.rates.read': FINANCE_ROLES,
  'worker.rates.write': ['owner', 'qs_accountant'],
  'attendance.record': SITE_AUTHORS,
  'overtime.approve': ['site_engineer'],

  'wages.read': FINANCE_ROLES,
  'wages.generate': ['qs_accountant'],
  'wages.submit': ['qs_accountant'],
  'wages.approve': APPROVERS,
  'wages.pay': ['owner', 'qs_accountant'],

  'stock.read': ['owner', 'project_manager', 'site_engineer', 'storekeeper', 'qs_accountant'],
  'stock.move': ['storekeeper'],
  'delivery.record': ['storekeeper'],
  'stock.writeoff.request': ['storekeeper'],
  'stock.writeoff.approve': APPROVERS,
  'requisition.create': SITE_AUTHORS,
  'requisition.approve': APPROVERS,
  'po.create': ['owner', 'project_manager', 'qs_accountant'],
  'budget.read': ['owner', 'project_manager', 'qs_accountant'],
  'budget.manage': ['owner', 'qs_accountant'],

  'incident.report': ALL_STAFF.filter((r) => r !== 'client_viewer'),
  'incident.triage': ['safety_officer'],
  'incident.investigate': ['safety_officer'],
  'incident.close': ['safety_officer'],
  'issue.raise': ['owner', 'project_manager', 'site_engineer', 'foreman', 'storekeeper', 'safety_officer'],
  'issue.manage': APPROVERS,
  'inspection.run': ['site_engineer', 'safety_officer'],

  'photo.capture': ['site_engineer', 'foreman', 'storekeeper', 'safety_officer', 'subcontractor'],
  // Matches the live Spring server (16 Dec): foreman, storekeeper, subcontractor and client viewer get 403 on every report.
  'report.read': ['owner', 'project_manager', 'site_engineer', 'safety_officer', 'qs_accountant'],
  'costs.read': ['owner', 'project_manager', 'qs_accountant'],

  'materials.manage': ['owner', 'project_manager', 'qs_accountant', 'storekeeper'],
  'suppliers.manage': ['owner', 'project_manager', 'qs_accountant'],
  'equipment.manage': ['owner', 'project_manager', 'site_engineer', 'storekeeper'],
  'subcontractors.manage': ['owner', 'project_manager', 'qs_accountant'],
  'documents.read': ALL_STAFF,
  'documents.manage': ['owner', 'project_manager', 'site_engineer', 'qs_accountant'],
  'safety.read': ['owner', 'project_manager', 'site_engineer', 'foreman', 'safety_officer', 'client_viewer'],
  'issue.read': ['owner', 'project_manager', 'site_engineer', 'foreman', 'storekeeper', 'safety_officer', 'qs_accountant', 'client_viewer'],
  'risk.manage': ['owner', 'project_manager', 'site_engineer'],
  'snag.manage': ['owner', 'project_manager', 'site_engineer', 'foreman'],
  'handover.record': ['owner', 'project_manager'],
  'dashboard.portfolio': ['owner', 'project_manager', 'qs_accountant', 'client_viewer'],
  'jobs.run': ['owner'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

/** Permissions where the record's author (submitter, generator, requester) may never act. */
export const APPROVAL_PERMISSIONS: ReadonlySet<Permission> = new Set<Permission>([
  'log.approve',
  'log.return',
  'wages.approve',
  'stock.writeoff.approve',
  'requisition.approve',
  'overtime.approve',
  'activity.verify',
]);

export const roleHas = (role: Role, permission: Permission): boolean =>
  (PERMISSIONS[permission] as readonly Role[]).includes(role);
