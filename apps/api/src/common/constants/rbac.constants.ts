export const DataScope = {
  ALL: 'ALL',
  BRANCH: 'BRANCH',
  DEPARTMENT: 'DEPARTMENT',
  TEAM: 'TEAM',
  SELF: 'SELF',
} as const;

export type DataScope = (typeof DataScope)[keyof typeof DataScope];

/**
 * Replacement for Prisma enum RoleCode so custom roles created dynamically
 * by Super Admin work seamlessly alongside the 7 built-in system roles.
 */
export const RoleCode = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  HR_ADMIN: 'HR_ADMIN',
  DEPARTMENT_MANAGER: 'DEPARTMENT_MANAGER',
  EMPLOYEE: 'EMPLOYEE',
  INTERVIEWER: 'INTERVIEWER',
  IT_TEAM: 'IT_TEAM',
  FINANCE_TEAM: 'FINANCE_TEAM',
} as const;

export type RoleCodeType = (typeof RoleCode)[keyof typeof RoleCode] | string;

export interface PermissionDef {
  code: string;
  module: string;
  feature: string;
  action: 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'reject' | 'export' | 'download' | 'manage';
  description: string;
}

export const PERMISSION_CATALOG: PermissionDef[] = [
  // SYSTEM & RBAC
  { code: 'rbac.roles.view', module: 'SYSTEM', feature: 'roles', action: 'view', description: 'View roles and permission matrix' },
  { code: 'rbac.roles.manage', module: 'SYSTEM', feature: 'roles', action: 'manage', description: 'Create, edit, and delete custom roles and permissions' },
  { code: 'rbac.users.view', module: 'SYSTEM', feature: 'users', action: 'view', description: 'View user accounts and role assignments' },
  { code: 'rbac.users.manage', module: 'SYSTEM', feature: 'users', action: 'manage', description: 'Create users and assign roles/data scopes' },
  { code: 'audit.logs.view', module: 'SYSTEM', feature: 'audit', action: 'view', description: 'View system and permission audit logs' },

  // ORGANIZATION
  { code: 'organization.company.view', module: 'ORGANIZATION', feature: 'company', action: 'view', description: 'View company profile, branches, departments and org chart' },
  { code: 'organization.company.edit', module: 'ORGANIZATION', feature: 'company', action: 'edit', description: 'Edit company legal entity settings' },
  { code: 'organization.structure.manage', module: 'ORGANIZATION', feature: 'structure', action: 'manage', description: 'Create/edit branches, departments and designations' },

  // RECRUITMENT
  { code: 'recruitment.requisitions.view', module: 'RECRUITMENT', feature: 'requisitions', action: 'view', description: 'View job requisitions' },
  { code: 'recruitment.requisitions.create', module: 'RECRUITMENT', feature: 'requisitions', action: 'create', description: 'Raise hiring requisitions' },
  { code: 'recruitment.requisitions.approve', module: 'RECRUITMENT', feature: 'requisitions', action: 'approve', description: 'Approve or reject job requisitions' },
  { code: 'recruitment.internal_jobs.view', module: 'RECRUITMENT', feature: 'internal_jobs', action: 'view', description: 'Browse open internal job postings' },
  { code: 'recruitment.candidates.view', module: 'RECRUITMENT', feature: 'candidates', action: 'view', description: 'View candidate profiles and pipeline' },
  { code: 'recruitment.candidates.manage', module: 'RECRUITMENT', feature: 'candidates', action: 'manage', description: 'Add candidates, run AI screening, move stages' },
  { code: 'recruitment.interviews.view', module: 'RECRUITMENT', feature: 'interviews', action: 'view', description: 'View interview schedules (scoped for interviewers)' },
  { code: 'recruitment.interviews.schedule', module: 'RECRUITMENT', feature: 'interviews', action: 'create', description: 'Schedule candidate interviews' },
  { code: 'recruitment.interviews.feedback', module: 'RECRUITMENT', feature: 'interviews', action: 'approve', description: 'Submit interview ratings and feedback' },
  { code: 'recruitment.offers.view', module: 'RECRUITMENT', feature: 'offers', action: 'view', description: 'View candidate offer letters' },
  { code: 'recruitment.offers.manage', module: 'RECRUITMENT', feature: 'offers', action: 'manage', description: 'Generate offers and mark acceptance' },

  // ONBOARDING
  { code: 'onboarding.records.view', module: 'ONBOARDING', feature: 'records', action: 'view', description: 'View onboarding checklists' },
  { code: 'onboarding.records.manage', module: 'ONBOARDING', feature: 'records', action: 'manage', description: 'Create onboarding records, verify docs, activate employees' },
  { code: 'onboarding.tasks.update', module: 'ONBOARDING', feature: 'tasks', action: 'edit', description: 'Update assigned onboarding checklist tasks' },

  // EMPLOYEES
  { code: 'employees.profile.view', module: 'EMPLOYEES', feature: 'directory', action: 'view', description: 'View employee profiles within authorized scope' },
  { code: 'employees.profile.create', module: 'EMPLOYEES', feature: 'directory', action: 'create', description: 'Create new employee records' },
  { code: 'employees.profile.edit', module: 'EMPLOYEES', feature: 'directory', action: 'edit', description: 'Edit employee profile fields' },
  { code: 'employees.profile.self_edit', module: 'EMPLOYEES', feature: 'self', action: 'edit', description: 'Update permitted own personal contact fields' },
  { code: 'employees.sensitive.view', module: 'EMPLOYEES', feature: 'pii', action: 'view', description: 'View masked PAN/Aadhaar/Bank/CTC details' },
  { code: 'employees.transfer.manage', module: 'EMPLOYEES', feature: 'history', action: 'approve', description: 'Execute promotions, transfers and manager changes' },

  // IT ASSETS
  { code: 'assets.inventory.view', module: 'IT_ASSETS', feature: 'inventory', action: 'view', description: 'View IT asset inventory' },
  { code: 'assets.inventory.manage', module: 'IT_ASSETS', feature: 'inventory', action: 'manage', description: 'Add, assign and reclaim IT assets' },
  { code: 'assets.requests.view', module: 'IT_ASSETS', feature: 'requests', action: 'view', description: 'View IT asset and account requests' },
  { code: 'assets.requests.create', module: 'IT_ASSETS', feature: 'requests', action: 'create', description: 'Submit asset/access requests' },
  { code: 'assets.requests.approve', module: 'IT_ASSETS', feature: 'requests', action: 'approve', description: 'Fulfill or reject IT asset/access requests' },

  // ATTENDANCE & LEAVE
  { code: 'attendance.self.use', module: 'ATTENDANCE', feature: 'self', action: 'create', description: 'Check in/out and request attendance corrections for self' },
  { code: 'attendance.records.view', module: 'ATTENDANCE', feature: 'logs', action: 'view', description: 'View attendance logs within authorized scope' },
  { code: 'attendance.corrections.approve', module: 'ATTENDANCE', feature: 'corrections', action: 'approve', description: 'Approve or reject attendance correction requests' },
  { code: 'attendance.config.manage', module: 'ATTENDANCE', feature: 'config', action: 'manage', description: 'Manage shifts, holidays and leave types' },
  { code: 'leave.self.apply', module: 'LEAVE', feature: 'self', action: 'create', description: 'View own leave balance and apply for leave' },
  { code: 'leave.requests.view', module: 'LEAVE', feature: 'requests', action: 'view', description: 'View leave applications within authorized scope' },
  { code: 'leave.requests.approve', module: 'LEAVE', feature: 'requests', action: 'approve', description: 'Approve or reject team/employee leave requests' },

  // PAYROLL (HR_ADMIN intentionally does NOT receive payroll permissions by default!)
  { code: 'payroll.payslips.self_view', module: 'PAYROLL', feature: 'payslips', action: 'view', description: 'View and print own payslips only' },
  { code: 'payroll.payslips.view_all', module: 'PAYROLL', feature: 'payslips', action: 'view', description: 'View all authorized employee payslips' },
  { code: 'payroll.structures.view', module: 'PAYROLL', feature: 'structures', action: 'view', description: 'View employee salary structures' },
  { code: 'payroll.structures.manage', module: 'PAYROLL', feature: 'structures', action: 'manage', description: 'Create/edit salary structures and components' },
  { code: 'payroll.runs.view', module: 'PAYROLL', feature: 'runs', action: 'view', description: 'View monthly payroll runs' },
  { code: 'payroll.runs.process', module: 'PAYROLL', feature: 'runs', action: 'create', description: 'Process monthly payroll calculations' },
  { code: 'payroll.runs.approve', module: 'PAYROLL', feature: 'runs', action: 'approve', description: 'Approve and finalize payroll payout' },
  { code: 'payroll.statutory.manage', module: 'PAYROLL', feature: 'statutory', action: 'manage', description: 'Edit EPF, ESI, PT, TDS statutory configuration' },
  { code: 'payroll.bank.export', module: 'PAYROLL', feature: 'export', action: 'export', description: 'Export bank salary payout CSV' },

  // PERFORMANCE
  { code: 'performance.self.view', module: 'PERFORMANCE', feature: 'self', action: 'view', description: 'View own goals, reviews and submit self-assessment' },
  { code: 'performance.team.view', module: 'PERFORMANCE', feature: 'team', action: 'view', description: 'View performance reviews within authorized scope' },
  { code: 'performance.goals.manage', module: 'PERFORMANCE', feature: 'goals', action: 'manage', description: 'Create KRAs, KPIs and assign goals' },
  { code: 'performance.reviews.evaluate', module: 'PERFORMANCE', feature: 'reviews', action: 'approve', description: 'Evaluate employee reviews and recommend appraisals/PIPs' },
  { code: 'performance.appraisals.view', module: 'PERFORMANCE', feature: 'appraisals', action: 'view', description: 'View appraisal recommendations' },
  { code: 'performance.appraisals.approve', module: 'PERFORMANCE', feature: 'appraisals', action: 'approve', description: 'Approve salary appraisals and increments' },

  // LEARNING & INDUCTION
  { code: 'learning.self.view', module: 'LEARNING', feature: 'self', action: 'view', description: 'Access assigned courses, policies and skill recommendations' },
  { code: 'learning.courses.manage', module: 'LEARNING', feature: 'courses', action: 'manage', description: 'Create induction policies, courses and training sessions' },
  { code: 'learning.team.view', module: 'LEARNING', feature: 'team', action: 'view', description: 'View team training completion and skill matrix' },

  // EXIT MANAGEMENT
  { code: 'exit.self.resign', module: 'EXIT', feature: 'self', action: 'create', description: 'Submit own resignation and track clearance' },
  { code: 'exit.requests.view', module: 'EXIT', feature: 'resignations', action: 'view', description: 'View resignation cases within authorized scope' },
  { code: 'exit.requests.approve', module: 'EXIT', feature: 'resignations', action: 'approve', description: 'Approve or reject resignations and conduct exit interviews' },
  { code: 'exit.clearance.it', module: 'EXIT', feature: 'clearance', action: 'approve', description: 'Update IT asset return and account deactivation clearance' },
  { code: 'exit.clearance.finance', module: 'EXIT', feature: 'clearance', action: 'approve', description: 'Update Finance dues clearance' },
  { code: 'exit.clearance.hr', module: 'EXIT', feature: 'clearance', action: 'approve', description: 'Update HR clearance and issue relieving letters' },
  { code: 'exit.clearance.manager', module: 'EXIT', feature: 'clearance', action: 'approve', description: 'Update Manager handover clearance' },
  { code: 'exit.settlement.manage', module: 'EXIT', feature: 'settlement', action: 'approve', description: 'Calculate, approve and finalize Full & Final settlement' },

  // ANALYTICS & EXPORTS
  { code: 'analytics.dashboard.view', module: 'ANALYTICS', feature: 'dashboard', action: 'view', description: 'View role-specific dashboard summary' },
  { code: 'analytics.hr.view', module: 'ANALYTICS', feature: 'hr', action: 'view', description: 'View workforce, recruitment, attendance, leave, training & turnover reports' },
  { code: 'analytics.team.view', module: 'ANALYTICS', feature: 'team', action: 'view', description: 'View team performance and attendance reports' },
  { code: 'analytics.finance.view', module: 'ANALYTICS', feature: 'finance', action: 'view', description: 'View payroll and financial summary reports' },
  { code: 'analytics.it.view', module: 'ANALYTICS', feature: 'it', action: 'view', description: 'View IT asset and provisioning reports' },
  { code: 'analytics.reports.export', module: 'ANALYTICS', feature: 'export', action: 'export', description: 'Export authorized reports to CSV/Excel' },

  // ENGAGEMENT & ASSISTANT
  { code: 'engagement.self.view', module: 'ENGAGEMENT', feature: 'portal', action: 'view', description: 'View announcements, calendar, kudos, surveys and give recognition' },
  { code: 'engagement.tasks.manage', module: 'ENGAGEMENT', feature: 'tasks', action: 'manage', description: 'View, create and complete HR/operational tasks' },
  { code: 'engagement.announcements.manage', module: 'ENGAGEMENT', feature: 'announcements', action: 'manage', description: 'Publish announcements, surveys and workflows' },
  { code: 'ai.assistant.use', module: 'AI', feature: 'assistant', action: 'view', description: 'Ask the advisory AI HR Assistant' },
  { code: 'documents.download', module: 'DOCUMENTS', feature: 'storage', action: 'download', description: 'Download authorized documents from object storage' },
];

export const ALL_PERMISSION_CODES = PERMISSION_CATALOG.map((p) => p.code);

export interface DefaultRoleDef {
  code: string;
  name: string;
  description: string;
  dataScope: DataScope;
  approvalLevel: number;
  permissions: string[];
}

/**
 * Strict Least-Privilege Default Role Matrix.
 * - HR_ADMIN does NOT have payroll access unless explicitly granted by Super Admin.
 * - DEPARTMENT_MANAGER is strictly scoped to DEPARTMENT/TEAM.
 * - EMPLOYEE is strictly scoped to SELF.
 * - INTERVIEWER sees ONLY assigned interviews & candidates.
 * - IT_TEAM sees ONLY IT assets, onboarding IT tasks, and IT exit clearance.
 * - FINANCE_TEAM sees ONLY payroll, payroll-required attendance/leave summary, and F&F settlements.
 */
export const DEFAULT_ROLE_MATRIX: DefaultRoleDef[] = [
  {
    code: RoleCode.SUPER_ADMIN,
    name: 'Super Admin',
    description: 'Complete system configuration, dynamic RBAC, company, users and audit logs',
    dataScope: DataScope.ALL,
    approvalLevel: 4,
    permissions: ALL_PERMISSION_CODES,
  },
  {
    code: RoleCode.HR_ADMIN,
    name: 'HR Admin',
    description: 'Recruitment, onboarding, employees, attendance, leave, performance, L&D, exit & HR analytics (payroll only when explicitly granted)',
    dataScope: DataScope.ALL,
    approvalLevel: 2,
    permissions: [
      'organization.company.view',
      'organization.structure.manage',
      'recruitment.requisitions.view',
      'recruitment.requisitions.create',
      'recruitment.requisitions.approve',
      'recruitment.internal_jobs.view',
      'recruitment.candidates.view',
      'recruitment.candidates.manage',
      'recruitment.interviews.view',
      'recruitment.interviews.schedule',
      'recruitment.interviews.feedback',
      'recruitment.offers.view',
      'recruitment.offers.manage',
      'onboarding.records.view',
      'onboarding.records.manage',
      'onboarding.tasks.update',
      'employees.profile.view',
      'employees.profile.create',
      'employees.profile.edit',
      'employees.profile.self_edit',
      'employees.sensitive.view',
      'employees.transfer.manage',
      'assets.requests.create',
      'attendance.self.use',
      'attendance.records.view',
      'attendance.corrections.approve',
      'attendance.config.manage',
      'leave.self.apply',
      'leave.requests.view',
      'leave.requests.approve',
      'performance.self.view',
      'performance.team.view',
      'performance.goals.manage',
      'performance.reviews.evaluate',
      'performance.appraisals.view',
      'performance.appraisals.approve',
      'learning.self.view',
      'learning.courses.manage',
      'learning.team.view',
      'exit.self.resign',
      'exit.requests.view',
      'exit.requests.approve',
      'exit.clearance.hr',
      'analytics.dashboard.view',
      'analytics.hr.view',
      'analytics.reports.export',
      'engagement.self.view',
      'engagement.tasks.manage',
      'engagement.announcements.manage',
      'ai.assistant.use',
      'documents.download',
    ],
  },
  {
    code: RoleCode.DEPARTMENT_MANAGER,
    name: 'Department Manager',
    description: 'Manage assigned department/team employees, hiring requests, leave approvals, attendance & performance reviews',
    dataScope: DataScope.DEPARTMENT,
    approvalLevel: 1,
    permissions: [
      'recruitment.requisitions.view',
      'recruitment.requisitions.create',
      'recruitment.requisitions.approve',
      'recruitment.candidates.view',
      'recruitment.interviews.view',
      'recruitment.interviews.feedback',
      'employees.profile.view',
      'employees.profile.self_edit',
      'attendance.self.use',
      'attendance.records.view',
      'attendance.corrections.approve',
      'leave.self.apply',
      'leave.requests.view',
      'leave.requests.approve',
      'performance.self.view',
      'performance.team.view',
      'performance.goals.manage',
      'performance.reviews.evaluate',
      'performance.appraisals.view',
      'exit.requests.view',
      'exit.clearance.manager',
      'analytics.dashboard.view',
      'analytics.team.view',
    ],
  },
  {
    code: RoleCode.EMPLOYEE,
    name: 'Employee',
    description: 'Self-service access to own profile, attendance, leave, payslips, performance, training, internal jobs & resignation',
    dataScope: DataScope.SELF,
    approvalLevel: 0,
    permissions: [
      'recruitment.internal_jobs.view',
      'employees.profile.self_edit',
      'assets.requests.create',
      'attendance.self.use',
      'leave.self.apply',
      'payroll.payslips.self_view',
      'performance.self.view',
      'learning.self.view',
      'exit.self.resign',
      'analytics.dashboard.view',
      'engagement.self.view',
      'ai.assistant.use',
      'documents.download',
    ],
  },
  {
    code: RoleCode.INTERVIEWER,
    name: 'Interviewer',
    description: 'View ONLY assigned interview schedules, candidate profiles/resumes and submit evaluation feedback',
    dataScope: DataScope.SELF,
    approvalLevel: 0,
    permissions: [
      'recruitment.interviews.view',
      'recruitment.interviews.feedback',
      'analytics.dashboard.view',
      'documents.download',
    ],
  },
  {
    code: RoleCode.IT_TEAM,
    name: 'IT Team',
    description: 'Manage IT asset inventory, onboarding/exit IT requests, account access & IT clearance (no payroll/performance/PII)',
    dataScope: DataScope.ALL,
    approvalLevel: 1,
    permissions: [
      'onboarding.records.view',
      'onboarding.tasks.update',
      'assets.inventory.view',
      'assets.inventory.manage',
      'assets.requests.view',
      'assets.requests.create',
      'assets.requests.approve',
      'rbac.users.view',
      'exit.requests.view',
      'exit.clearance.it',
      'analytics.dashboard.view',
      'analytics.it.view',
    ],
  },
  {
    code: RoleCode.FINANCE_TEAM,
    name: 'Finance Team',
    description: 'Authorized payroll processing, statutory rules, bank exports, payroll-required attendance/leave & F&F settlements',
    dataScope: DataScope.ALL,
    approvalLevel: 3,
    permissions: [
      'employees.sensitive.view',
      'attendance.records.view',
      'leave.requests.view',
      'payroll.payslips.self_view',
      'payroll.payslips.view_all',
      'payroll.structures.view',
      'payroll.structures.manage',
      'payroll.runs.view',
      'payroll.runs.process',
      'payroll.runs.approve',
      'payroll.statutory.manage',
      'payroll.bank.export',
      'exit.requests.view',
      'exit.clearance.finance',
      'exit.settlement.manage',
      'analytics.dashboard.view',
      'analytics.finance.view',
      'analytics.reports.export',
      'documents.download',
    ],
  },
];

export const DATA_SCOPE_RANK: Record<DataScope, number> = {
  SELF: 1,
  TEAM: 2,
  DEPARTMENT: 3,
  BRANCH: 4,
  ALL: 5,
};
