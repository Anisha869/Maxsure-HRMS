import { ForbiddenException } from '@nestjs/common';
import { DEFAULT_ROLE_MATRIX, DataScope, RoleCode } from '../constants/rbac.constants';
import { evaluatePermissionAccess } from './permissions.guard';
import {
  assertNotSelfApproval,
  buildEmployeeScopeWhere,
  buildOwnedRecordScopeWhere,
} from '../helpers/rbac-scope.helper';
import { AuthUser } from '../types/auth-user.interface';

function mockUser(roleCode: string, overrides: Partial<AuthUser> = {}): AuthUser {
  const def = DEFAULT_ROLE_MATRIX.find((r) => r.code === roleCode)!;
  return {
    id: `user-${roleCode.toLowerCase()}`,
    companyId: 'comp-1',
    email: `${roleCode.toLowerCase()}@test.com`,
    fullName: def.name,
    roles: [def.code],
    permissions: [...def.permissions],
    dataScope: def.dataScope,
    approvalLevel: def.approvalLevel,
    allowedBranchIds: [],
    allowedDepartmentIds: [],
    employeeId: `emp-${roleCode.toLowerCase()}`,
    departmentId: 'dept-eng',
    branchId: 'branch-blr',
    ...overrides,
  };
}

describe('Strict Dynamic RBAC Enforcement', () => {
  it('denies HR Admin access to payroll runs/processing/export unless explicitly granted', () => {
    const hr = mockUser(RoleCode.HR_ADMIN);
    expect(evaluatePermissionAccess(hr, { mode: 'ALL', permissions: ['payroll.runs.view'] })).toBe(false);
    expect(evaluatePermissionAccess(hr, { mode: 'ALL', permissions: ['payroll.runs.process'] })).toBe(false);
    expect(evaluatePermissionAccess(hr, { mode: 'ALL', permissions: ['payroll.bank.export'] })).toBe(false);
    expect(evaluatePermissionAccess(hr, { mode: 'ALL', permissions: ['payroll.payslips.self_view'] })).toBe(false);
    expect(evaluatePermissionAccess(hr, { mode: 'ALL', permissions: ['rbac.roles.manage'] })).toBe(false);
  });

  it('grants HR Admin payroll immediately when permission is dynamically added', () => {
    const hr = mockUser(RoleCode.HR_ADMIN, {
      permissions: [...DEFAULT_ROLE_MATRIX.find((r) => r.code === RoleCode.HR_ADMIN)!.permissions, 'payroll.runs.view'],
    });
    expect(evaluatePermissionAccess(hr, { mode: 'ALL', permissions: ['payroll.runs.view'] })).toBe(true);
  });

  it('restricts Employee to SELF scope and denies payroll/HR/recruitment admin', () => {
    const emp = mockUser(RoleCode.EMPLOYEE);
    expect(evaluatePermissionAccess(emp, { mode: 'ALL', permissions: ['payroll.payslips.self_view'] })).toBe(true);
    expect(evaluatePermissionAccess(emp, { mode: 'ALL', permissions: ['payroll.payslips.view_all'] })).toBe(false);
    expect(evaluatePermissionAccess(emp, { mode: 'ALL', permissions: ['employees.profile.create'] })).toBe(false);
    expect(evaluatePermissionAccess(emp, { mode: 'ALL', permissions: ['recruitment.candidates.view'] })).toBe(false);
    expect(buildEmployeeScopeWhere(emp)).toEqual({ companyId: 'comp-1', id: 'emp-employee' });
  });

  it('restricts Department Manager data scope to their assigned department', () => {
    const mgr = mockUser(RoleCode.DEPARTMENT_MANAGER);
    expect(buildEmployeeScopeWhere(mgr)).toEqual({ companyId: 'comp-1', departmentId: { in: ['dept-eng'] } });
    expect(buildOwnedRecordScopeWhere(mgr, 'leave.requests.view')).toEqual({
      companyId: 'comp-1',
      employee: { departmentId: { in: ['dept-eng'] } },
    });
    expect(evaluatePermissionAccess(mgr, { mode: 'ALL', permissions: ['payroll.runs.view'] })).toBe(false);
  });

  it('prevents IT, Finance and Interviewer from crossing into unauthorized modules', () => {
    const it = mockUser(RoleCode.IT_TEAM);
    expect(evaluatePermissionAccess(it, { mode: 'ALL', permissions: ['assets.inventory.manage'] })).toBe(true);
    expect(evaluatePermissionAccess(it, { mode: 'ALL', permissions: ['exit.clearance.it'] })).toBe(true);
    expect(evaluatePermissionAccess(it, { mode: 'ALL', permissions: ['payroll.runs.view'] })).toBe(false);
    expect(evaluatePermissionAccess(it, { mode: 'ALL', permissions: ['performance.team.view'] })).toBe(false);

    const fin = mockUser(RoleCode.FINANCE_TEAM);
    expect(evaluatePermissionAccess(fin, { mode: 'ALL', permissions: ['payroll.runs.process'] })).toBe(true);
    expect(evaluatePermissionAccess(fin, { mode: 'ALL', permissions: ['exit.settlement.manage'] })).toBe(true);
    expect(evaluatePermissionAccess(fin, { mode: 'ALL', permissions: ['recruitment.candidates.view'] })).toBe(false);
    expect(evaluatePermissionAccess(fin, { mode: 'ALL', permissions: ['recruitment.interviews.feedback'] })).toBe(false);

    const iv = mockUser(RoleCode.INTERVIEWER);
    expect(evaluatePermissionAccess(iv, { mode: 'ALL', permissions: ['recruitment.interviews.feedback'] })).toBe(true);
    expect(evaluatePermissionAccess(iv, { mode: 'ALL', permissions: ['employees.profile.view'] })).toBe(false);
    expect(evaluatePermissionAccess(iv, { mode: 'ALL', permissions: ['payroll.runs.view'] })).toBe(false);
  });

  it('blocks self-approval for non-SUPER_ADMIN users', () => {
    const mgr = mockUser(RoleCode.DEPARTMENT_MANAGER);
    expect(() => assertNotSelfApproval(mgr, mgr.employeeId, null, 'leave application')).toThrow(ForbiddenException);
    expect(() => assertNotSelfApproval(mgr, 'someone-else', null, 'leave application')).not.toThrow();

    const admin = mockUser(RoleCode.SUPER_ADMIN, { dataScope: DataScope.ALL });
    expect(() => assertNotSelfApproval(admin, admin.employeeId, null, 'leave application')).not.toThrow();
  });
});
