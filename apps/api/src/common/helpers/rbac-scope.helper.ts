import { ForbiddenException } from '@nestjs/common';
import { AuthUser } from '../types/auth-user.interface';
import { RoleCode } from '../constants/rbac.constants';

export function hasPerm(user: AuthUser, code: string): boolean {
  return user.roles.includes(RoleCode.SUPER_ADMIN) || user.permissions.includes(code);
}

/**
 * Prevent users from approving/rejecting their own requests unless explicitly SUPER_ADMIN.
 */
export function assertNotSelfApproval(
  actor: AuthUser,
  targetEmployeeId?: string | null,
  targetUserId?: string | null,
  resourceLabel = 'request',
) {
  if (actor.roles.includes(RoleCode.SUPER_ADMIN)) return;
  if (
    (targetEmployeeId && actor.employeeId && actor.employeeId === targetEmployeeId) ||
    (targetUserId && actor.id === targetUserId)
  ) {
    throw new ForbiddenException(`You cannot approve or reject your own ${resourceLabel}.`);
  }
}

/**
 * Build a Prisma `where` clause for Employee records respecting tenant + role dataScope
 * (ALL | BRANCH | DEPARTMENT | TEAM | SELF) and any explicit user-level branch/department restrictions.
 */
export function buildEmployeeScopeWhere(actor: AuthUser): Record<string, any> {
  const base: Record<string, any> = { companyId: actor.companyId };
  if (actor.roles.includes(RoleCode.SUPER_ADMIN) || actor.dataScope === 'ALL') {
    if (actor.allowedDepartmentIds.length > 0 && !actor.roles.includes(RoleCode.SUPER_ADMIN)) {
      base.departmentId = { in: actor.allowedDepartmentIds };
    }
    if (actor.allowedBranchIds.length > 0 && !actor.roles.includes(RoleCode.SUPER_ADMIN)) {
      base.branchId = { in: actor.allowedBranchIds };
    }
    return base;
  }

  if (actor.dataScope === 'BRANCH') {
    const ids = actor.allowedBranchIds.length
      ? actor.allowedBranchIds
      : actor.branchId
        ? [actor.branchId]
        : [];
    return ids.length ? { ...base, branchId: { in: ids } } : { ...base, id: actor.employeeId || '__none__' };
  }

  if (actor.dataScope === 'DEPARTMENT') {
    const ids = actor.allowedDepartmentIds.length
      ? actor.allowedDepartmentIds
      : actor.departmentId
        ? [actor.departmentId]
        : [];
    return ids.length
      ? { ...base, departmentId: { in: ids } }
      : { ...base, id: actor.employeeId || '__none__' };
  }

  if (actor.dataScope === 'TEAM') {
    if (!actor.employeeId) return { ...base, id: '__none__' };
    return {
      ...base,
      OR: [{ id: actor.employeeId }, { reportingManagerId: actor.employeeId }],
    };
  }

  // SELF
  return { ...base, id: actor.employeeId || '__none__' };
}

/**
 * Build a Prisma `where` clause for employee-linked domain records (attendance, leave, reviews, exit).
 */
export function buildOwnedRecordScopeWhere(actor: AuthUser, fullScopePerm?: string): Record<string, any> {
  const base: Record<string, any> = { companyId: actor.companyId };
  if (actor.roles.includes(RoleCode.SUPER_ADMIN)) return base;

  // Explicit company-wide scope requires ALL scope AND (optional) explicit view perm
  if (actor.dataScope === 'ALL' && (!fullScopePerm || actor.permissions.includes(fullScopePerm))) {
    if (actor.allowedDepartmentIds.length > 0) {
      return { ...base, employee: { departmentId: { in: actor.allowedDepartmentIds } } };
    }
    return base;
  }

  if (actor.dataScope === 'BRANCH' && (!fullScopePerm || actor.permissions.includes(fullScopePerm))) {
    const ids = actor.allowedBranchIds.length
      ? actor.allowedBranchIds
      : actor.branchId
        ? [actor.branchId]
        : [];
    return ids.length ? { ...base, employee: { branchId: { in: ids } } } : { ...base, employeeId: actor.employeeId || '__none__' };
  }

  if (actor.dataScope === 'DEPARTMENT' && (!fullScopePerm || actor.permissions.includes(fullScopePerm))) {
    const ids = actor.allowedDepartmentIds.length
      ? actor.allowedDepartmentIds
      : actor.departmentId
        ? [actor.departmentId]
        : [];
    return ids.length ? { ...base, employee: { departmentId: { in: ids } } } : { ...base, employeeId: actor.employeeId || '__none__' };
  }

  if (actor.dataScope === 'TEAM' && actor.employeeId) {
    return {
      ...base,
      OR: [
        { employeeId: actor.employeeId },
        { employee: { reportingManagerId: actor.employeeId } },
      ],
    };
  }

  return { ...base, employeeId: actor.employeeId || '__none__' };
}
