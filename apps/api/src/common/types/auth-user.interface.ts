import { DataScope } from '../constants/rbac.constants';

export interface AuthUser {
  id: string;
  companyId: string;
  email: string;
  fullName: string;
  roles: string[];
  permissions: string[];
  dataScope: DataScope;
  approvalLevel: number;
  allowedBranchIds: string[];
  allowedDepartmentIds: string[];
  employeeId?: string | null;
  departmentId?: string | null;
  branchId?: string | null;
}
