import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import {
  DEFAULT_ROLE_MATRIX,
  PERMISSION_CATALOG,
  RoleCode,
} from '../src/common/constants/rbac.constants';

const prisma = new PrismaClient();

function encryptSeed(plain: string): string {
  const rawKey =
    process.env.FIELD_ENCRYPTION_KEY ||
    crypto.createHash('sha256').update('nexushrms-dev-fallback-key').digest('hex');
  const key = rawKey.length === 64 ? Buffer.from(rawKey, 'hex') : crypto.createHash('sha256').update(rawKey).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return `${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${enc.toString('hex')}`;
}

async function main() {
  console.log('Seeding NexusHRMS database...');

  // 1. Granular Permissions Catalog & Strict Least-Privilege Roles
  const permByCode: Record<string, string> = {};
  for (const p of PERMISSION_CATALOG) {
    const row = await prisma.permission.upsert({
      where: { code: p.code },
      update: { module: p.module, feature: p.feature, action: p.action, description: p.description },
      create: { code: p.code, module: p.module, feature: p.feature, action: p.action, description: p.description },
    });
    permByCode[p.code] = row.id;
  }

  const roles: Record<string, any> = {};
  for (const r of DEFAULT_ROLE_MATRIX) {
    const roleRow = await prisma.role.upsert({
      where: { code: r.code },
      update: {
        name: r.name,
        description: r.description,
        dataScope: r.dataScope,
        approvalLevel: r.approvalLevel,
        isSystem: true,
      },
      create: {
        code: r.code,
        name: r.name,
        description: r.description,
        dataScope: r.dataScope,
        approvalLevel: r.approvalLevel,
        isSystem: true,
      },
    });
    roles[r.code] = roleRow;

    // Reset role permissions to strict least-privilege defaults on seed
    await prisma.rolePermission.deleteMany({ where: { roleId: roleRow.id } });
    const permRows = r.permissions
      .map((code) => permByCode[code])
      .filter(Boolean)
      .map((permissionId) => ({ roleId: roleRow.id, permissionId }));
    if (permRows.length > 0) {
      await prisma.rolePermission.createMany({ data: permRows, skipDuplicates: true });
    }
  }

  // 2. Company (Tenant)
  const company = await prisma.company.upsert({
    where: { code: 'APEXNOVA' },
    update: {},
    create: {
      code: 'APEXNOVA',
      name: 'ApexNova Technologies',
      legalName: 'ApexNova Technologies Pvt. Ltd.',
      industry: 'Information Technology & SaaS',
      registrationNumber: 'U72200KA2021PTC145678',
      gstNumber: '29AABCA1234F1Z5',
      panNumber: 'AABCA1234F',
      email: 'people@nexushrms.in',
      phone: '+91 80 4123 8900',
      website: 'https://nexushrms.in',
      address: 'Outer Ring Road, Bellandur',
      city: 'Bengaluru',
      state: 'Karnataka',
      country: 'India',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
    },
  });

  // 3. Branches, Departments, Designations
  const hq = await prisma.branch.upsert({
    where: { companyId_code: { companyId: company.id, code: 'BLR-HQ' } },
    update: {},
    create: { companyId: company.id, name: 'Bengaluru HQ', code: 'BLR-HQ', city: 'Bengaluru', state: 'Karnataka', isHeadOffice: true },
  });
  await prisma.branch.upsert({
    where: { companyId_code: { companyId: company.id, code: 'PNQ-DC' } },
    update: {},
    create: { companyId: company.id, name: 'Pune Delivery Center', code: 'PNQ-DC', city: 'Pune', state: 'Maharashtra' },
  });

  const deptEng = await prisma.department.upsert({
    where: { companyId_code: { companyId: company.id, code: 'ENG' } },
    update: {},
    create: { companyId: company.id, branchId: hq.id, name: 'Engineering', code: 'ENG', description: 'Product & Platform Engineering', budgetCtc: 18500000 },
  });
  const deptHr = await prisma.department.upsert({
    where: { companyId_code: { companyId: company.id, code: 'HR' } },
    update: {},
    create: { companyId: company.id, branchId: hq.id, name: 'People Operations', code: 'HR', description: 'Talent, Culture & HRBP', budgetCtc: 6200000 },
  });
  const deptFin = await prisma.department.upsert({
    where: { companyId_code: { companyId: company.id, code: 'FIN' } },
    update: {},
    create: { companyId: company.id, branchId: hq.id, name: 'Finance', code: 'FIN', description: 'Payroll, FP&A & Compliance', budgetCtc: 5400000 },
  });
  const deptIt = await prisma.department.upsert({
    where: { companyId_code: { companyId: company.id, code: 'IT' } },
    update: {},
    create: { companyId: company.id, branchId: hq.id, name: 'IT & Security', code: 'IT', description: 'Infrastructure, Devices & Access', budgetCtc: 4800000 },
  });
  const deptProd = await prisma.department.upsert({
    where: { companyId_code: { companyId: company.id, code: 'PROD' } },
    update: {},
    create: { companyId: company.id, branchId: hq.id, name: 'Product & Design', code: 'PROD', description: 'Product Management & UX', budgetCtc: 7200000 },
  });

  const desigCto = await prisma.designation.upsert({
    where: { companyId_code: { companyId: company.id, code: 'VP-ENG' } },
    update: {},
    create: { companyId: company.id, departmentId: deptEng.id, title: 'VP of Engineering', code: 'VP-ENG', level: 8, minCtc: 4500000, maxCtc: 6500000 },
  });
  const desigHrHead = await prisma.designation.upsert({
    where: { companyId_code: { companyId: company.id, code: 'HR-MGR' } },
    update: {},
    create: { companyId: company.id, departmentId: deptHr.id, title: 'Senior HR Manager', code: 'HR-MGR', level: 6, minCtc: 1800000, maxCtc: 2800000 },
  });
  const desigMgr = await prisma.designation.upsert({
    where: { companyId_code: { companyId: company.id, code: 'ENG-MGR' } },
    update: {},
    create: { companyId: company.id, departmentId: deptEng.id, title: 'Engineering Manager', code: 'ENG-MGR', level: 6, minCtc: 2800000, maxCtc: 4200000 },
  });
  const desigSwe = await prisma.designation.upsert({
    where: { companyId_code: { companyId: company.id, code: 'SR-SWE' } },
    update: {},
    create: { companyId: company.id, departmentId: deptEng.id, title: 'Senior Software Engineer', code: 'SR-SWE', level: 4, minCtc: 1400000, maxCtc: 2400000 },
  });
  const desigIt = await prisma.designation.upsert({
    where: { companyId_code: { companyId: company.id, code: 'IT-LEAD' } },
    update: {},
    create: { companyId: company.id, departmentId: deptIt.id, title: 'IT Systems Lead', code: 'IT-LEAD', level: 5, minCtc: 1200000, maxCtc: 2000000 },
  });
  const desigFin = await prisma.designation.upsert({
    where: { companyId_code: { companyId: company.id, code: 'FIN-CTRL' } },
    update: {},
    create: { companyId: company.id, departmentId: deptFin.id, title: 'Finance Controller', code: 'FIN-CTRL', level: 6, minCtc: 2000000, maxCtc: 3200000 },
  });
  const desigPm = await prisma.designation.upsert({
    where: { companyId_code: { companyId: company.id, code: 'PM' } },
    update: {},
    create: { companyId: company.id, departmentId: deptProd.id, title: 'Product Manager', code: 'PM', level: 5, minCtc: 1800000, maxCtc: 3000000 },
  });

  // 4. Shifts & Holidays
  const shiftGen = await prisma.shift.upsert({
    where: { companyId_code: { companyId: company.id, code: 'GEN' } },
    update: {},
    create: { companyId: company.id, name: 'General Shift', code: 'GEN', startTime: '09:30', endTime: '18:30', graceMinutes: 15, fullDayHours: 8, isDefault: true },
  });
  const year = new Date().getFullYear();
  const existingHolidays = await prisma.holiday.count({ where: { companyId: company.id } });
  if (existingHolidays === 0) {
    await prisma.holiday.createMany({
      data: [
        { companyId: company.id, name: 'Republic Day', date: new Date(`${year}-01-26`), year },
        { companyId: company.id, name: 'Holi', date: new Date(`${year}-03-14`), year },
        { companyId: company.id, name: 'Independence Day', date: new Date(`${year}-08-15`), year },
        { companyId: company.id, name: 'Gandhi Jayanti', date: new Date(`${year}-10-02`), year },
        { companyId: company.id, name: 'Diwali', date: new Date(`${year}-11-08`), year },
        { companyId: company.id, name: 'Christmas', date: new Date(`${year}-12-25`), year },
      ],
    });
  }

  // 5. Leave Types
  const ltCl = await prisma.leaveType.upsert({
    where: { companyId_code: { companyId: company.id, code: 'CL' } },
    update: {},
    create: { companyId: company.id, name: 'Casual Leave', code: 'CL', annualQuota: 12, isPaid: true },
  });
  const ltSl = await prisma.leaveType.upsert({
    where: { companyId_code: { companyId: company.id, code: 'SL' } },
    update: {},
    create: { companyId: company.id, name: 'Sick Leave', code: 'SL', annualQuota: 10, isPaid: true },
  });
  const ltEl = await prisma.leaveType.upsert({
    where: { companyId_code: { companyId: company.id, code: 'EL' } },
    update: {},
    create: { companyId: company.id, name: 'Earned Leave', code: 'EL', annualQuota: 18, isPaid: true, carryForwardMax: 15, isEncashable: true },
  });
  const ltLop = await prisma.leaveType.upsert({
    where: { companyId_code: { companyId: company.id, code: 'LOP' } },
    update: {},
    create: { companyId: company.id, name: 'Loss of Pay (Unpaid)', code: 'LOP', annualQuota: 0, isPaid: false },
  });

  // 6. Demo Users (7 Roles) & Employees
  const passwordHash = await bcrypt.hash('Hrms@2026!', 12);

  async function upsertEmpUser(cfg: {
    email: string;
    fullName: string;
    firstName: string;
    lastName: string;
    empCode: string;
    role: string;
    deptId: string;
    desigId: string;
    ctc: number;
    joinDate: string;
    managerId?: string;
    status?: 'ACTIVE' | 'PROBATION' | 'ON_NOTICE';
  }) {
    const user = await prisma.user.upsert({
      where: { email: cfg.email },
      update: {},
      create: {
        companyId: company.id,
        email: cfg.email,
        fullName: cfg.fullName,
        phone: '+91 98450 12345',
        passwordHash,
        status: 'ACTIVE',
      },
    });
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: roles[cfg.role].id } },
      update: {},
      create: { userId: user.id, roleId: roles[cfg.role].id },
    });

    const emp = await prisma.employee.upsert({
      where: { companyId_employeeCode: { companyId: company.id, employeeCode: cfg.empCode } },
      update: {},
      create: {
        companyId: company.id,
        userId: user.id,
        employeeCode: cfg.empCode,
        firstName: cfg.firstName,
        lastName: cfg.lastName,
        workEmail: cfg.email,
        phone: '+91 98450 12345',
        branchId: hq.id,
        departmentId: cfg.deptId,
        designationId: cfg.desigId,
        reportingManagerId: cfg.managerId || null,
        shiftId: shiftGen.id,
        status: cfg.status || 'ACTIVE',
        joinDate: new Date(cfg.joinDate),
        location: 'Bengaluru',
        annualCtc: cfg.ctc,
        bankName: 'HDFC Bank',
        bankIfsc: 'HDFC0000240',
        bankAccountEnc: encryptSeed('50100456789123'),
        panEncrypted: encryptSeed('ABCDE1234F'),
        aadhaarEncrypted: encryptSeed('456789012345'),
        uanEncrypted: encryptSeed('100987654321'),
      },
    });

    // Salary structure
    const monthlyGross = Math.round(cfg.ctc / 12);
    const basic = Math.round(monthlyGross * 0.45);
    const hra = Math.round(monthlyGross * 0.22);
    const special = Math.max(0, monthlyGross - basic - hra);
    const existingStruct = await prisma.salaryStructure.findUnique({ where: { employeeId: emp.id } });
    if (!existingStruct) {
      await prisma.salaryStructure.create({
        data: {
          companyId: company.id,
          employeeId: emp.id,
          effectiveFrom: new Date(cfg.joinDate),
          annualCtc: cfg.ctc,
          monthlyGross,
          pfOptedIn: true,
          esiApplicable: monthlyGross <= 21000,
          components: {
            create: [
              { name: 'Basic Salary', code: 'BASIC', type: 'EARNING', monthlyAmount: basic, isTaxable: true },
              { name: 'House Rent Allowance', code: 'HRA', type: 'EARNING', monthlyAmount: hra, isTaxable: true },
              { name: 'Special Allowance', code: 'SPECIAL', type: 'EARNING', monthlyAmount: special, isTaxable: true },
            ],
          },
        },
      });
    }

    // Leave balances
    for (const lt of [ltCl, ltSl, ltEl]) {
      await prisma.leaveBalance.upsert({
        where: { employeeId_leaveTypeId_year: { employeeId: emp.id, leaveTypeId: lt.id, year } },
        update: {},
        create: { companyId: company.id, employeeId: emp.id, leaveTypeId: lt.id, year, allocated: lt.annualQuota, used: lt.code === 'CL' ? 2 : 0 },
      });
    }
    return { user, emp };
  }

  const admin = await upsertEmpUser({
    email: 'superadmin@nexushrms.in', fullName: 'Vikram Mehta', firstName: 'Vikram', lastName: 'Mehta',
    empCode: 'EMP-2026-0001', role: RoleCode.SUPER_ADMIN, deptId: deptEng.id, desigId: desigCto.id,
    ctc: 5200000, joinDate: '2021-04-01',
  });
  const hr = await upsertEmpUser({
    email: 'hr@nexushrms.in', fullName: 'Ananya Sharma', firstName: 'Ananya', lastName: 'Sharma',
    empCode: 'EMP-2026-0002', role: RoleCode.HR_ADMIN, deptId: deptHr.id, desigId: desigHrHead.id,
    ctc: 2400000, joinDate: '2022-01-10', managerId: admin.emp.id,
  });
  const mgr = await upsertEmpUser({
    email: 'manager@nexushrms.in', fullName: 'Rohan Kulkarni', firstName: 'Rohan', lastName: 'Kulkarni',
    empCode: 'EMP-2026-0003', role: RoleCode.DEPARTMENT_MANAGER, deptId: deptEng.id, desigId: desigMgr.id,
    ctc: 3400000, joinDate: '2022-06-15', managerId: admin.emp.id,
  });
  const emp1 = await upsertEmpUser({
    email: 'employee@nexushrms.in', fullName: 'Priya Nair', firstName: 'Priya', lastName: 'Nair',
    empCode: 'EMP-2026-0004', role: RoleCode.EMPLOYEE, deptId: deptEng.id, desigId: desigSwe.id,
    ctc: 1800000, joinDate: '2023-08-01', managerId: mgr.emp.id,
  });
  const interviewer = await upsertEmpUser({
    email: 'interviewer@nexushrms.in', fullName: 'Siddharth Rao', firstName: 'Siddharth', lastName: 'Rao',
    empCode: 'EMP-2026-0005', role: RoleCode.INTERVIEWER, deptId: deptEng.id, desigId: desigSwe.id,
    ctc: 2100000, joinDate: '2023-02-20', managerId: mgr.emp.id,
  });
  const it = await upsertEmpUser({
    email: 'it@nexushrms.in', fullName: 'Karthik Reddy', firstName: 'Karthik', lastName: 'Reddy',
    empCode: 'EMP-2026-0006', role: RoleCode.IT_TEAM, deptId: deptIt.id, desigId: desigIt.id,
    ctc: 1650000, joinDate: '2022-11-01', managerId: admin.emp.id,
  });
  const fin = await upsertEmpUser({
    email: 'finance@nexushrms.in', fullName: 'Meera Iyer', firstName: 'Meera', lastName: 'Iyer',
    empCode: 'EMP-2026-0007', role: RoleCode.FINANCE_TEAM, deptId: deptFin.id, desigId: desigFin.id,
    ctc: 2600000, joinDate: '2022-03-14', managerId: admin.emp.id,
  });
  const emp8 = await upsertEmpUser({
    email: 'arjun.patel@nexushrms.in', fullName: 'Arjun Patel', firstName: 'Arjun', lastName: 'Patel',
    empCode: 'EMP-2026-0008', role: RoleCode.EMPLOYEE, deptId: deptProd.id, desigId: desigPm.id,
    ctc: 2200000, joinDate: '2024-01-08', managerId: admin.emp.id,
  });
  const emp9 = await upsertEmpUser({
    email: 'sneha.verma@nexushrms.in', fullName: 'Sneha Verma', firstName: 'Sneha', lastName: 'Verma',
    empCode: 'EMP-2026-0009', role: RoleCode.EMPLOYEE, deptId: deptEng.id, desigId: desigSwe.id,
    ctc: 1500000, joinDate: `${year}-11-10`, managerId: mgr.emp.id, status: 'PROBATION',
  });

  // 7. Statutory Config
  await prisma.statutoryConfig.upsert({
    where: { companyId_financialYear: { companyId: company.id, financialYear: '2026-27' } },
    update: {},
    create: {
      companyId: company.id,
      financialYear: '2026-27',
      tdsSlabsJson: [
        { upTo: 400000, rate: 0 },
        { upTo: 800000, rate: 5 },
        { upTo: 1200000, rate: 10 },
        { upTo: 1600000, rate: 15 },
        { upTo: 2000000, rate: 20 },
        { upTo: 2400000, rate: 25 },
        { upTo: null, rate: 30 },
      ],
    },
  });

  // 8. Recruitment Seed
  const req1 = await prisma.jobRequisition.upsert({
    where: { companyId_code: { companyId: company.id, code: 'REQ-2026-001' } },
    update: {},
    create: {
      companyId: company.id, code: 'REQ-2026-001', title: 'Senior Full-Stack Engineer (Next.js + NestJS)',
      departmentId: deptEng.id, branchId: hq.id, designationId: desigSwe.id, requestedById: mgr.emp.id,
      openings: 2, minExperience: 4, maxExperience: 8, minSalary: 1800000, maxSalary: 2800000,
      location: 'Bengaluru (Hybrid)', description: 'Build scalable multi-tenant SaaS modules using React, Next.js, NestJS, Prisma and PostgreSQL.',
      requiredSkills: ['TypeScript', 'Next.js', 'NestJS', 'PostgreSQL', 'Prisma'],
      status: 'OPEN', deptApprovedAt: new Date(), deptApprovedBy: mgr.user.fullName, hrApprovedAt: new Date(), hrApprovedBy: hr.user.fullName,
    },
  });
  const req2 = await prisma.jobRequisition.upsert({
    where: { companyId_code: { companyId: company.id, code: 'REQ-2026-002' } },
    update: {},
    create: {
      companyId: company.id, code: 'REQ-2026-002', title: 'DevOps & Cloud Security Engineer',
      departmentId: deptIt.id, branchId: hq.id, requestedById: it.emp.id,
      openings: 1, minExperience: 3, maxExperience: 6, minSalary: 1600000, maxSalary: 2400000,
      location: 'Bengaluru / Remote', description: 'Own AWS/Docker CI/CD pipelines, Kubernetes reliability and SOC2 readiness.',
      requiredSkills: ['AWS', 'Docker', 'Kubernetes', 'Terraform', 'Security'],
      status: 'PENDING_HR', deptApprovedAt: new Date(), deptApprovedBy: it.user.fullName,
    },
  });

  if ((await prisma.candidate.count({ where: { companyId: company.id } })) === 0) {
    const c1 = await prisma.candidate.create({
      data: {
        companyId: company.id, fullName: 'Aarav Deshmukh', email: 'aarav.d@example.com', phone: '+91 99001 11223',
        currentCompany: 'FinStack Labs', currentTitle: 'Software Engineer II', totalExperience: 5.2,
        currentCtc: 1600000, expectedCtc: 2150000, noticePeriodDays: 30, source: 'LINKEDIN',
        skills: ['TypeScript', 'Next.js', 'NestJS', 'PostgreSQL', 'Redis'],
        resumeText: '5+ years building enterprise SaaS platforms in TypeScript, Next.js, NestJS, Prisma, and PostgreSQL.',
        location: 'Bengaluru',
      },
    });
    const c2 = await prisma.candidate.create({
      data: {
        companyId: company.id, fullName: 'Divya Krishnan', email: 'divya.k@example.com', phone: '+91 98112 44556',
        currentCompany: 'CloudPulse India', currentTitle: 'Full-Stack Developer', totalExperience: 4.5,
        currentCtc: 1450000, expectedCtc: 1950000, noticePeriodDays: 15, source: 'REFERRAL',
        skills: ['TypeScript', 'React', 'Next.js', 'Node.js', 'PostgreSQL'],
        resumeText: 'Full-stack engineer focused on React, Next.js, REST APIs, and PostgreSQL performance tuning.',
        location: 'Pune',
      },
    });
    const c3 = await prisma.candidate.create({
      data: {
        companyId: company.id, fullName: 'Nikhil Joshi', email: 'nikhil.j@example.com', phone: '+91 97400 77889',
        currentCompany: 'ByteCraft', currentTitle: 'Senior Engineer', totalExperience: 6.0,
        currentCtc: 1900000, expectedCtc: 2500000, noticePeriodDays: 30, source: 'PORTAL',
        skills: ['TypeScript', 'Next.js', 'NestJS', 'PostgreSQL', 'Prisma', 'Docker'],
        location: 'Bengaluru',
      },
    });

    const app1 = await prisma.application.create({
      data: {
        companyId: company.id, requisitionId: req1.id, candidateId: c1.id, stage: 'INTERVIEWING',
        aiMatchScore: 92, aiMatchedSkills: ['TypeScript', 'Next.js', 'NestJS', 'PostgreSQL', 'Prisma'], aiMissingSkills: [],
        aiMatchSummary: 'Advisory match: 92/100 (5/5 required skills matched, 5.2 yrs exp vs 4 yrs target). Strong core skill coverage. Human reviewer must make final decisions.',
        aiScreenedAt: new Date(),
      },
    });
    await prisma.application.create({
      data: {
        companyId: company.id, requisitionId: req1.id, candidateId: c2.id, stage: 'SHORTLISTED',
        aiMatchScore: 76, aiMatchedSkills: ['TypeScript', 'Next.js', 'PostgreSQL'], aiMissingSkills: ['NestJS', 'Prisma'],
        aiMatchSummary: 'Advisory match: 76/100 (3/5 required skills matched). Consider probing NestJS and Prisma depth.',
        aiScreenedAt: new Date(),
      },
    });
    const app3 = await prisma.application.create({
      data: {
        companyId: company.id, requisitionId: req1.id, candidateId: c3.id, stage: 'OFFER_SENT',
        aiMatchScore: 95, aiMatchedSkills: ['TypeScript', 'Next.js', 'NestJS', 'PostgreSQL', 'Prisma'], aiMissingSkills: [],
        aiMatchSummary: 'Advisory match: 95/100 (5/5 required skills matched, 6.0 yrs exp).',
        aiScreenedAt: new Date(),
      },
    });

    await prisma.interview.create({
      data: {
        companyId: company.id, applicationId: app1.id, interviewerId: interviewer.user.id,
        round: 'TECHNICAL', scheduledAt: new Date(Date.now() + 2 * 86400000),
        durationMins: 60, meetingLink: 'https://meet.nexushrms.in/tech-aarav', status: 'SCHEDULED',
      },
    });

    await prisma.offer.create({
      data: {
        companyId: company.id, applicationId: app3.id, offerCode: 'OFR-2026-001',
        offeredCtc: 2400000, fixedCtc: 2112000, variableCtc: 288000,
        designationText: 'Senior Full-Stack Engineer',
        joiningDate: new Date(Date.now() + 25 * 86400000),
        expiryDate: new Date(Date.now() + 7 * 86400000),
        status: 'SENT',
        letterContent: 'Dear Nikhil Joshi,\n\nWe are pleased to extend an offer for Senior Full-Stack Engineer at INR 24,00,000 CTC.',
      },
    });
  }

  // 9. Onboarding Seed
  if ((await prisma.onboardingRecord.count({ where: { companyId: company.id } })) === 0) {
    await prisma.onboardingRecord.create({
      data: {
        companyId: company.id, candidateName: 'Kavya Menon', candidateEmail: 'kavya.menon@example.com',
        phone: '+91 98450 99881', targetJoinDate: new Date(Date.now() + 10 * 86400000),
        departmentId: deptEng.id, designationId: desigSwe.id, branchId: hq.id,
        reportingManagerId: mgr.emp.id, offeredCtc: 1750000, status: 'VERIFICATION', progressPercent: 50,
        tasks: {
          create: [
            { title: 'Collect Aadhaar, PAN & Address Proof', category: 'DOCUMENTS', ownerRole: 'EMPLOYEE', isCompleted: true, completedAt: new Date(), sortOrder: 1 },
            { title: 'Verify Degree Certificates & Employment', category: 'VERIFICATION', ownerRole: 'HR_ADMIN', isCompleted: true, completedAt: new Date(), sortOrder: 2 },
            { title: 'Provision Work Email, SSO & GitHub Access', category: 'IT_SETUP', ownerRole: 'IT_TEAM', isCompleted: false, sortOrder: 3 },
            { title: 'Allocate MacBook Pro & Office Access Card', category: 'IT_SETUP', ownerRole: 'IT_TEAM', isCompleted: false, sortOrder: 4 },
          ],
        },
        verifications: {
          create: [
            { verificationType: 'IDENTITY', institutionOrOrg: 'UIDAI / Income Tax Dept', status: 'VERIFIED', verifiedBy: hr.user.fullName, verifiedAt: new Date() },
            { verificationType: 'EDUCATION', institutionOrOrg: 'NIT Surathkal', status: 'PENDING' },
          ],
        },
      },
    });
  }

  // 10. IT Assets & Requests
  if ((await prisma.employeeAsset.count({ where: { companyId: company.id } })) === 0) {
    await prisma.employeeAsset.createMany({
      data: [
        { companyId: company.id, assetTag: 'AST-LAP-001', category: 'LAPTOP', name: 'MacBook Pro 14" M3', brand: 'Apple', serialNumber: 'C02X1234', status: 'ASSIGNED', employeeId: emp1.emp.id, assignedAt: new Date('2023-08-01'), purchaseCost: 165000 },
        { companyId: company.id, assetTag: 'AST-LAP-002', category: 'LAPTOP', name: 'Dell Latitude 7440', brand: 'Dell', serialNumber: 'DL7440-982', status: 'ASSIGNED', employeeId: mgr.emp.id, assignedAt: new Date('2022-06-15'), purchaseCost: 118000 },
        { companyId: company.id, assetTag: 'AST-LAP-003', category: 'LAPTOP', name: 'MacBook Air 13" M3', brand: 'Apple', serialNumber: 'C02M5567', status: 'AVAILABLE', purchaseCost: 114000 },
        { companyId: company.id, assetTag: 'AST-MON-004', category: 'MONITOR', name: 'LG 27" 4K IPS Display', brand: 'LG', serialNumber: 'LG27-4K-11', status: 'AVAILABLE', purchaseCost: 29500 },
      ],
    });
    await prisma.assetRequest.create({
      data: { companyId: company.id, requestedFor: 'Kavya Menon', category: 'LAPTOP', description: 'New hire MacBook Pro 14" + SSO provisioning', status: 'PENDING' },
    });
  }

  // 11. Today's Attendance & Sample Leave
  const today = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));
  for (const [e, st, late] of [
    [admin.emp, 'PRESENT', 0],
    [hr.emp, 'PRESENT', 0],
    [mgr.emp, 'PRESENT', 0],
    [emp1.emp, 'WORK_FROM_HOME', 0],
    [interviewer.emp, 'LATE', 28],
    [it.emp, 'PRESENT', 0],
    [fin.emp, 'PRESENT', 0],
    [emp8.emp, 'PRESENT', 0],
  ] as const) {
    await prisma.attendance.upsert({
      where: { employeeId_date: { employeeId: e.id, date: today } },
      update: {},
      create: {
        companyId: company.id, employeeId: e.id, date: today,
        checkIn: new Date(today.getTime() + (4 + late / 60) * 3600000),
        status: st, lateMinutes: late, workMode: st === 'WORK_FROM_HOME' ? 'REMOTE' : 'OFFICE',
        workHours: 6.5, isAnomaly: late > 20, anomalyReason: late > 20 ? `Late by ${late} mins` : null,
      },
    });
  }

  if ((await prisma.leaveApplication.count({ where: { companyId: company.id } })) === 0) {
    await prisma.leaveApplication.create({
      data: {
        companyId: company.id, employeeId: emp1.emp.id, leaveTypeId: ltCl.id,
        startDate: new Date(Date.now() + 5 * 86400000), endDate: new Date(Date.now() + 6 * 86400000),
        days: 2, reason: 'Family function out of station', status: 'PENDING',
      },
    });
    await prisma.leaveApplication.create({
      data: {
        companyId: company.id, employeeId: emp9.emp.id, leaveTypeId: ltLop.id,
        startDate: new Date(Date.now() - 10 * 86400000), endDate: new Date(Date.now() - 10 * 86400000),
        days: 1, reason: 'Personal work during probation', status: 'APPROVED',
      },
    });
  }

  // 12. Historical Payroll Run
  const prevMonth = new Date().getUTCMonth() === 0 ? 12 : new Date().getUTCMonth();
  const prevYear = prevMonth === 12 ? year - 1 : year;
  const existingRun = await prisma.payrollRun.findUnique({
    where: { companyId_month_year: { companyId: company.id, month: prevMonth, year: prevYear } },
  });
  if (!existingRun) {
    const run = await prisma.payrollRun.create({
      data: {
        companyId: company.id, month: prevMonth, year: prevYear,
        periodStart: new Date(Date.UTC(prevYear, prevMonth - 1, 1)),
        periodEnd: new Date(Date.UTC(prevYear, prevMonth, 0)),
        workingDays: 22, employeeCount: 9, totalGross: 1891667, totalDeductions: 268450, totalNetPay: 1623217, totalEmployerPf: 16200,
        status: 'PAID', processedBy: fin.user.fullName, approvedBy: admin.user.fullName, approvedAt: new Date(), paidAt: new Date(),
      },
    });
    for (const e of [admin.emp, hr.emp, mgr.emp, emp1.emp, it.emp, fin.emp, emp8.emp, emp9.emp]) {
      const gross = Math.round(Number(e.annualCtc) / 12);
      const basic = Math.round(gross * 0.45);
      const hra = Math.round(gross * 0.22);
      const allow = gross - basic - hra;
      const pf = Math.min(1800, Math.round(basic * 0.12));
      const pt = 200;
      const tds = Math.round((gross * 12 > 1200000 ? gross * 0.12 : gross * 0.04));
      await prisma.payslip.create({
        data: {
          companyId: company.id, payrollRunId: run.id, employeeId: e.id, month: prevMonth, year: prevYear,
          workingDays: 22, paidDays: 22, basic, hra, allowances: allow, grossEarnings: gross,
          pfEmployee: pf, pfEmployer: pf, professionalTax: pt, tds, totalDeductions: pf + pt + tds,
          netPay: gross - (pf + pt + tds),
          earningsJson: [{ label: 'Basic Salary', amount: basic }, { label: 'HRA', amount: hra }, { label: 'Special Allowance', amount: allow }],
          deductionsJson: [{ label: 'EPF', amount: pf }, { label: 'Professional Tax', amount: pt }, { label: 'TDS', amount: tds }],
        },
      });
    }
  }

  // 13. Induction Policies, Courses & Skills
  if ((await prisma.inductionPolicy.count({ where: { companyId: company.id } })) === 0) {
    await prisma.inductionPolicy.createMany({
      data: [
        { companyId: company.id, title: 'Code of Conduct & Workplace Ethics', category: 'ETHICS', summary: 'Core values, mutual respect, conflict of interest and ethical decision making.', content: 'All team members are expected to uphold integrity, inclusivity and professionalism in every workplace interaction.', isMandatory: true },
        { companyId: company.id, title: 'Information Security & Data Privacy Policy', category: 'DATA_SECURITY', summary: 'Password hygiene, MFA, client data protection and DPDP Act compliance.', content: 'Never share credentials or store PII outside approved encrypted systems. Report security incidents within 1 hour.', isMandatory: true },
        { companyId: company.id, title: 'POSH (Prevention of Sexual Harassment)', category: 'POSH', summary: 'Zero-tolerance policy and Internal Complaints Committee escalation path.', content: 'ApexNova maintains a safe, dignified work environment for all employees with strict confidentiality for reports.', isMandatory: true },
        { companyId: company.id, title: 'Employee Benefits & Insurance Handbook', category: 'BENEFITS', summary: 'Medical insurance, learning stipend, hybrid work policy and wellness allowance.', content: 'Every full-time employee receives INR 5L family floater health insurance and INR 25,000 annual learning budget.', isMandatory: false },
      ],
    });
  }

  const course1 = await prisma.course.upsert({
    where: { companyId_code: { companyId: company.id, code: 'IND-101' } },
    update: {},
    create: {
      companyId: company.id,
      code: 'IND-101',
      title: 'ApexNova Induction & Security Essentials',
      description: 'Mandatory onboarding course covering company culture, data security, POSH compliance, and workplace ethics.',
      category: 'INDUCTION',
      mode: 'ONLINE',
      durationHours: 3,
      isInduction: true,
      skillTags: ['Security', 'Compliance'],
    },
  });
  const course2 = await prisma.course.upsert({
    where: { companyId_code: { companyId: company.id, code: 'ENG-201' } },
    update: {},
    create: {
      companyId: company.id,
      code: 'ENG-201',
      title: 'System Design & Scalable APIs',
      description: 'Hands-on architecture module covering multi-tenant REST APIs, NestJS patterns, caching, and PostgreSQL indexing.',
      category: 'TECHNICAL',
      mode: 'ONLINE',
      durationHours: 8,
      isInduction: false,
      skillTags: ['NestJS', 'System Design', 'PostgreSQL'],
    },
  });
  await prisma.course.upsert({
    where: { companyId_code: { companyId: company.id, code: 'LDR-301' } },
    update: {},
    create: {
      companyId: company.id,
      code: 'LDR-301',
      title: 'Coaching & High-Performance Leadership',
      description: 'Practical leadership workshop on effective 1:1s, goal setting, feedback delivery, and career coaching.',
      category: 'LEADERSHIP',
      mode: 'CLASSROOM',
      durationHours: 6,
      isInduction: false,
      skillTags: ['Leadership', 'Communication'],
    },
  });

  await prisma.employeeTraining.upsert({
    where: { employeeId_courseId: { employeeId: emp1.emp.id, courseId: course1.id } },
    update: {},
    create: { companyId: company.id, employeeId: emp1.emp.id, courseId: course1.id, status: 'COMPLETED', progressPercent: 100, attendanceMarked: true, assessmentScore: 94, certificateCode: 'CERT-2026-IND001', completedAt: new Date() },
  });
  await prisma.employeeTraining.upsert({
    where: { employeeId_courseId: { employeeId: emp9.emp.id, courseId: course1.id } },
    update: {},
    create: { companyId: company.id, employeeId: emp9.emp.id, courseId: course1.id, status: 'IN_PROGRESS', progressPercent: 60 },
  });
  await prisma.employeeTraining.upsert({
    where: { employeeId_courseId: { employeeId: emp1.emp.id, courseId: course2.id } },
    update: {},
    create: { companyId: company.id, employeeId: emp1.emp.id, courseId: course2.id, status: 'IN_PROGRESS', progressPercent: 45 },
  });

  const skTs = await prisma.skill.upsert({ where: { companyId_name: { companyId: company.id, name: 'TypeScript' } }, update: {}, create: { companyId: company.id, name: 'TypeScript', category: 'TECHNICAL' } });
  const skSd = await prisma.skill.upsert({ where: { companyId_name: { companyId: company.id, name: 'System Design' } }, update: {}, create: { companyId: company.id, name: 'System Design', category: 'TECHNICAL' } });
  const skSec = await prisma.skill.upsert({ where: { companyId_name: { companyId: company.id, name: 'Security' } }, update: {}, create: { companyId: company.id, name: 'Security', category: 'COMPLIANCE' } });
  await prisma.employeeSkill.upsert({
    where: { employeeId_skillId: { employeeId: emp1.emp.id, skillId: skTs.id } }, update: {},
    create: { companyId: company.id, employeeId: emp1.emp.id, skillId: skTs.id, currentLevel: 4, requiredLevel: 4, certified: true },
  });
  await prisma.employeeSkill.upsert({
    where: { employeeId_skillId: { employeeId: emp1.emp.id, skillId: skSd.id } }, update: {},
    create: { companyId: company.id, employeeId: emp1.emp.id, skillId: skSd.id, currentLevel: 2, requiredLevel: 4 },
  });
  await prisma.employeeSkill.upsert({
    where: { employeeId_skillId: { employeeId: emp9.emp.id, skillId: skSec.id } }, update: {},
    create: { companyId: company.id, employeeId: emp9.emp.id, skillId: skSec.id, currentLevel: 2, requiredLevel: 3 },
  });

  // 14. Performance Seed
  if ((await prisma.kra.count({ where: { companyId: company.id } })) === 0) {
    const kra = await prisma.kra.create({
      data: { companyId: company.id, departmentId: deptEng.id, title: 'Engineering Delivery & Reliability', weightage: 50, cycleYear: year, description: 'Ship high-quality features with 99.9% uptime.' },
    });
    const kpi = await prisma.kpi.create({
      data: { companyId: company.id, kraId: kra.id, title: 'Sprint Commitment Completion', metricUnit: '%', targetValue: 90, weightage: 100 },
    });
    await prisma.employeeGoal.create({
      data: { companyId: company.id, employeeId: emp1.emp.id, kpiId: kpi.id, title: 'Reduce API p95 latency below 180ms', cycleLabel: `Q4 ${year}`, targetValue: 100, currentValue: 78, progressPct: 78, status: 'ON_TRACK' },
    });
    await prisma.performanceReview.create({
      data: {
        companyId: company.id, employeeId: emp1.emp.id, reviewerId: mgr.user.id, cycleType: 'QUARTERLY', cycleLabel: `Q4 ${year}`,
        selfScore: 4.2, selfComments: 'Delivered Payroll module ahead of schedule and mentored 1 junior dev.',
        managerScore: 4.5, managerComments: 'Consistent ownership and strong technical architecture judgment.',
        finalScore: 4.41, ratingLabel: 'EXCEEDS', promotionRecommended: false, status: 'COMPLETED', completedAt: new Date(),
      },
    });
  }

  // 15. Engagement, Tasks, Kudos, Survey, Announcements, Workflows, Calendar
  if ((await prisma.recognition.count({ where: { companyId: company.id } })) === 0) {
    await prisma.recognition.create({
      data: { companyId: company.id, recipientId: emp1.emp.id, giverId: mgr.emp.id, badge: 'STAR_PERFORMER', message: 'Outstanding execution on the multi-tenant payroll calculation engine!', points: 250 },
    });
    await prisma.recognition.create({
      data: { companyId: company.id, recipientId: it.emp.id, giverId: hr.emp.id, badge: 'TEAM_PLAYER', message: 'Zero-delay onboarding laptop setup for our entire Q4 cohort.', points: 150 },
    });
  }

  if ((await prisma.announcement.count({ where: { companyId: company.id } })) === 0) {
    await prisma.announcement.createMany({
      data: [
        { companyId: company.id, title: 'Q4 Townhall & Town Square Awards', content: 'Join us this Friday at 4:00 PM IST for our quarterly product update and employee recognition awards.', category: 'EVENT', isPinned: true, publishedBy: hr.user.fullName },
        { companyId: company.id, title: 'FY 2026-27 Tax Regime Declaration Open', content: 'Please review your Old vs New Tax Regime selection in Payroll before the 15th of the month.', category: 'POLICY', isPinned: false, publishedBy: fin.user.fullName },
      ],
    });
  }

  if ((await prisma.pulseSurvey.count({ where: { companyId: company.id } })) === 0) {
    const survey = await prisma.pulseSurvey.create({
      data: { companyId: company.id, title: 'Hybrid Work & Wellness Pulse', question: 'How satisfied are you with our current hybrid work flexibility and tooling?' },
    });
    await prisma.pulseResponse.createMany({
      data: [
        { surveyId: survey.id, rating: 5, comment: 'Great flexibility and async culture!' },
        { surveyId: survey.id, rating: 4, comment: 'Very supportive team managers.' },
      ],
    });
  }

  if ((await prisma.task.count({ where: { companyId: company.id } })) === 0) {
    await prisma.task.createMany({
      data: [
        { companyId: company.id, title: 'Complete background verification for Kavya Menon', module: 'ONBOARDING', priority: 'HIGH', status: 'IN_PROGRESS', assigneeId: hr.user.id, createdById: hr.user.id, dueDate: new Date(Date.now() + 3 * 86400000) },
        { companyId: company.id, title: 'Provision MacBook Pro for Kavya Menon', module: 'IT_ASSETS', priority: 'HIGH', status: 'TODO', assigneeId: it.user.id, createdById: hr.user.id, dueDate: new Date(Date.now() + 5 * 86400000) },
        { companyId: company.id, title: 'Finalize current month payroll & bank payout CSV', module: 'PAYROLL', priority: 'URGENT', status: 'TODO', assigneeId: fin.user.id, createdById: admin.user.id, dueDate: new Date(Date.now() + 4 * 86400000) },
      ],
    });
  }

  if ((await prisma.approvalWorkflow.count({ where: { companyId: company.id } })) === 0) {
    await prisma.approvalWorkflow.createMany({
      data: [
        { companyId: company.id, module: 'REQUISITION', name: 'Hiring Requisition Approval', stepsJson: [{ level: 1, role: 'DEPARTMENT_MANAGER' }, { level: 2, role: 'HR_ADMIN' }] },
        { companyId: company.id, module: 'LEAVE', name: 'Multi-Level Leave Approval', stepsJson: [{ level: 1, role: 'DEPARTMENT_MANAGER' }, { level: 2, role: 'HR_ADMIN' }] },
        { companyId: company.id, module: 'RESIGNATION', name: 'Exit Approval & Clearance', stepsJson: [{ level: 1, role: 'DEPARTMENT_MANAGER' }, { level: 2, role: 'HR_ADMIN' }, { level: 3, role: 'IT_TEAM' }, { level: 4, role: 'FINANCE_TEAM' }] },
      ],
    });
  }

  if ((await prisma.calendarEvent.count({ where: { companyId: company.id } })) === 0) {
    await prisma.calendarEvent.createMany({
      data: [
        { companyId: company.id, title: 'Q4 All-Hands Townhall', eventType: 'TOWNHALL', startDate: new Date(Date.now() + 3 * 86400000), location: 'Main Auditorium / Zoom' },
        { companyId: company.id, title: 'System Design Workshop', eventType: 'TRAINING', startDate: new Date(Date.now() + 7 * 86400000), location: 'Virtual Classroom' },
        { companyId: company.id, title: 'Appraisal Calibration Cycle', eventType: 'REVIEW', startDate: new Date(Date.now() + 12 * 86400000), location: 'HR Conference Room' },
      ],
    });
  }

  if ((await prisma.notification.count({ where: { userId: hr.user.id } })) === 0) {
    await prisma.notification.createMany({
      data: [
        { companyId: company.id, userId: hr.user.id, type: 'APPROVAL', title: 'Pending Leave Request', message: 'Priya Nair applied for 2 days Casual Leave.', link: '/attendance' },
        { companyId: company.id, userId: hr.user.id, type: 'RECRUITMENT', title: 'Job Requisition Awaiting HR', message: 'REQ-2026-002 (DevOps Engineer) is ready for HR sign-off.', link: '/recruitment' },
        { companyId: company.id, userId: it.user.id, type: 'ONBOARDING', title: 'New Hire IT Setup', message: 'Laptop & SSO requested for Kavya Menon.', link: '/employees' },
      ],
    });
  }

  console.log('Seed complete! Demo password for all accounts: Hrms@2026!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
