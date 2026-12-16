/** Roles from blueprint section 4. Workers have no login and are not a role. */
export const ROLES = [
  'owner',
  'project_manager',
  'site_engineer',
  'foreman',
  'storekeeper',
  'safety_officer',
  'qs_accountant',
  'subcontractor',
  'client_viewer',
] as const;
export type Role = (typeof ROLES)[number];

/** Office roles sign in with email + password + TOTP; field roles with phone + PIN. */
export const OFFICE_ROLES: readonly Role[] = ['owner', 'project_manager', 'qs_accountant', 'client_viewer'];
export const FIELD_ROLES: readonly Role[] = ['site_engineer', 'foreman', 'storekeeper', 'safety_officer', 'subcontractor'];

/** Roles that may see pay rates and wage amounts (blueprint 4 and 7.1). */
export const FINANCE_ROLES: readonly Role[] = ['owner', 'project_manager', 'qs_accountant'];

/** Roles that may see national ID and phone numbers of workers (blueprint 20, privacy). */
export const WORKER_PII_ROLES: readonly Role[] = ['owner', 'project_manager', 'qs_accountant', 'site_engineer'];

export const isOfficeRole = (role: Role): boolean => OFFICE_ROLES.includes(role);
