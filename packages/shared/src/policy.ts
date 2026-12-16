import { APPROVAL_PERMISSIONS, roleHas, type Permission } from './permissions.js';
import type { Role } from './roles.js';

export interface Actor {
  id: string;
  role: Role;
  /** Projects the user is assigned to. Owners see every project of their organisation. */
  projectIds: readonly string[];
  /** Set for subcontractor logins: the subcontractor they belong to. */
  subcontractorId?: string | null;
}

export interface ResourceContext {
  projectId?: string;
  /** Who submitted, generated or requested the record. */
  authorId?: string;
  status?: string;
  /** Activity owner, for subcontractor access. */
  subcontractorId?: string | null;
  /** Money amount in whole shillings, for approval limits. */
  amountKes?: number;
  /** Organisation approval limit for project managers, whole shillings. */
  pmApprovalLimitKes?: number;
}

export type DenyReason = 'role' | 'not_assigned' | 'author_cannot_approve' | 'above_limit' | 'not_own_work' | 'not_approved';
export type Decision = { allowed: true } | { allowed: false; reason: DenyReason };

const ALLOW: Decision = { allowed: true };
const deny = (reason: DenyReason): Decision => ({ allowed: false, reason });

/**
 * Central authorisation check. Deny by default; every rule must pass.
 * Used by the API (authoritative) and by clients (only to hide buttons).
 */
export function can(actor: Actor, permission: Permission, resource: ResourceContext = {}): Decision {
  if (!roleHas(actor.role, permission)) return deny('role');

  if (resource.projectId && actor.role !== 'owner' && !actor.projectIds.includes(resource.projectId)) {
    return deny('not_assigned');
  }

  // Separation of duties: whoever submits cannot approve (blueprint principle 6).
  if (APPROVAL_PERMISSIONS.has(permission) && resource.authorId !== undefined && resource.authorId === actor.id) {
    return deny('author_cannot_approve');
  }

  if (permission === 'wages.approve' && actor.role === 'project_manager') {
    // An unknown limit is treated as zero: PMs cannot approve until the owner sets one.
    const limit = resource.pmApprovalLimitKes ?? 0;
    if (resource.amountKes === undefined || resource.amountKes > limit) return deny('above_limit');
  }

  if (actor.role === 'subcontractor' && permission === 'progress.update') {
    if (!actor.subcontractorId || resource.subcontractorId !== actor.subcontractorId) return deny('not_own_work');
  }

  if (actor.role === 'client_viewer' && permission === 'log.read' && resource.status !== 'approved') {
    return deny('not_approved');
  }

  return ALLOW;
}
