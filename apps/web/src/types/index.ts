export type RoleCode = string;

export type DataScope = "ALL" | "BRANCH" | "DEPARTMENT" | "TEAM" | "SELF";

export interface AuthUser {
  id: string;
  companyId: string;
  company?: {
    id: string;
    name: string;
    code: string;
    currency: string;
    industry?: string;
  };
  email: string;
  fullName: string;
  phone?: string;
  avatarUrl?: string;
  roles: RoleCode[];
  permissions: string[];
  dataScope?: DataScope;
  approvalLevel?: number;
  allowedBranchIds?: string[];
  allowedDepartmentIds?: string[];
  employeeId?: string | null;
  employeeCode?: string | null;
  departmentId?: string | null;
  departmentName?: string | null;
  designationTitle?: string | null;
}

export const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: "Super Admin",
  HR_ADMIN: "HR Admin",
  DEPARTMENT_MANAGER: "Department Manager",
  EMPLOYEE: "Employee",
  INTERVIEWER: "Interviewer",
  IT_TEAM: "IT Team",
  FINANCE_TEAM: "Finance Team",
};

export function formatRoleLabel(code: string): string {
  if (ROLE_LABELS[code]) return ROLE_LABELS[code];
  return code
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export const DEMO_ACCOUNTS: Array<{ role: string; label: string; email: string; desc: string }> = [
  { role: "SUPER_ADMIN", label: "Super Admin", email: "superadmin@nexushrms.in", desc: "Full config, RBAC & audit" },
  { role: "HR_ADMIN", label: "HR Admin", email: "hr@nexushrms.in", desc: "HR ops (no payroll default)" },
  { role: "DEPARTMENT_MANAGER", label: "Manager", email: "manager@nexushrms.in", desc: "Team, hiring & approvals" },
  { role: "EMPLOYEE", label: "Employee", email: "employee@nexushrms.in", desc: "Self-service portal only" },
  { role: "INTERVIEWER", label: "Interviewer", email: "interviewer@nexushrms.in", desc: "Assigned interviews only" },
  { role: "IT_TEAM", label: "IT Team", email: "it@nexushrms.in", desc: "Assets & IT clearance" },
  { role: "FINANCE_TEAM", label: "Finance", email: "finance@nexushrms.in", desc: "Payroll, TDS & F&F only" },
];
