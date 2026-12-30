import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import {
  DEFAULT_ROLE_MATRIX,
  PERMISSION_CATALOG,
  RoleCode,
} from '../src/common/constants/rbac.constants';

const prisma = new PrismaClient();

async function main() {
  if (process.env.ALLOW_DESTRUCTIVE_RESET !== 'true') {
    console.error(
      'SAFETY BLOCK: Refusing to wipe permanent PostgreSQL data.\n' +
        'If you genuinely want to delete all records, run with ALLOW_DESTRUCTIVE_RESET=true.',
    );
    process.exit(1);
  }
  console.log('Resetting NexusHRMS to a clean production-ready slate...');

  // 1. Delete all sample/transactional records in dependency order
  await prisma.auditLog.deleteMany();
  await prisma.permissionChangeLog.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.task.deleteMany();
  await prisma.recognition.deleteMany();
  await prisma.pulseResponse.deleteMany();
  await prisma.pulseSurvey.deleteMany();
  await prisma.announcement.deleteMany();
  await prisma.calendarEvent.deleteMany();
  await prisma.approvalWorkflow.deleteMany();

  await prisma.finalSettlement.deleteMany();
  await prisma.clearanceRecord.deleteMany();
  await prisma.exitInterview.deleteMany();
  await prisma.resignation.deleteMany();

  await prisma.employeeSkill.deleteMany();
  await prisma.skill.deleteMany();
  await prisma.assessment.deleteMany();
  await prisma.employeeTraining.deleteMany();
  await prisma.trainingSession.deleteMany();
  await prisma.course.deleteMany();
  await prisma.inductionPolicy.deleteMany();

  await prisma.pip.deleteMany();
  await prisma.appraisalRecord.deleteMany();
  await prisma.peerFeedback.deleteMany();
  await prisma.performanceReview.deleteMany();
  await prisma.employeeGoal.deleteMany();
  await prisma.kpi.deleteMany();
  await prisma.kra.deleteMany();

  await prisma.payslip.deleteMany();
  await prisma.payrollRun.deleteMany();
  await prisma.salaryComponent.deleteMany();
  await prisma.salaryStructure.deleteMany();

  await prisma.leaveApproval.deleteMany();
  await prisma.leaveApplication.deleteMany();
  await prisma.leaveBalance.deleteMany();
  await prisma.attendanceCorrection.deleteMany();
  await prisma.attendance.deleteMany();
  await prisma.holiday.deleteMany();

  await prisma.assetRequest.deleteMany();
  await prisma.employeeAsset.deleteMany();
  await prisma.verificationRecord.deleteMany();
  await prisma.employeeDocument.deleteMany();
  await prisma.onboardingTask.deleteMany();
  await prisma.onboardingRecord.deleteMany();

  await prisma.offer.deleteMany();
  await prisma.interviewFeedback.deleteMany();
  await prisma.interview.deleteMany();
  await prisma.application.deleteMany();
  await prisma.candidate.deleteMany();
  await prisma.jobRequisition.deleteMany();

  await prisma.employeeHistory.deleteMany();
  await prisma.employeeContact.deleteMany();
  await prisma.employee.deleteMany();

  await prisma.refreshToken.deleteMany();
  await prisma.userRole.deleteMany();
  await prisma.user.deleteMany();

  // 2. Re-sync strict least-privilege RBAC catalog & 7 built-in roles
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

    await prisma.rolePermission.deleteMany({ where: { roleId: roleRow.id } });
    const permRows = r.permissions
      .map((code) => permByCode[code])
      .filter(Boolean)
      .map((permissionId) => ({ roleId: roleRow.id, permissionId }));
    if (permRows.length > 0) {
      await prisma.rolePermission.createMany({ data: permRows, skipDuplicates: true });
    }
  }

  // 3. Ensure default company + essential config exist (NO sample employees/data)
  const company = await prisma.company.upsert({
    where: { code: 'APEXNOVA' },
    update: {},
    create: {
      code: 'APEXNOVA',
      name: 'ApexNova Technologies',
      legalName: 'ApexNova Technologies Pvt. Ltd.',
      industry: 'IT & SaaS',
      country: 'India',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
    },
  });

  await prisma.branch.upsert({
    where: { companyId_code: { companyId: company.id, code: 'BLR-HQ' } },
    update: {},
    create: { companyId: company.id, name: 'Head Office', code: 'BLR-HQ', city: 'Bengaluru', state: 'Karnataka', isHeadOffice: true },
  });

  await prisma.department.upsert({
    where: { companyId_code: { companyId: company.id, code: 'GEN' } },
    update: {},
    create: { companyId: company.id, name: 'General', code: 'GEN', description: 'Default department' },
  });

  await prisma.shift.upsert({
    where: { companyId_code: { companyId: company.id, code: 'GEN' } },
    update: {},
    create: { companyId: company.id, name: 'General Shift', code: 'GEN', startTime: '09:30', endTime: '18:30', graceMinutes: 15, fullDayHours: 8, isDefault: true },
  });

  for (const [name, code, annualQuota, isPaid] of [
    ['Casual Leave', 'CL', 12, true],
    ['Sick Leave', 'SL', 10, true],
    ['Earned Leave', 'EL', 18, true],
    ['Loss of Pay (Unpaid)', 'LOP', 0, false],
  ] as const) {
    await prisma.leaveType.upsert({
      where: { companyId_code: { companyId: company.id, code } },
      update: {},
      create: { companyId: company.id, name, code, annualQuota, isPaid },
    });
  }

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

  // 4. Create ONLY the bootstrap Super Admin login so you can approve new signups & test cleanly
  const passwordHash = await bcrypt.hash('Hrms@2026!', 12);
  const superAdmin = await prisma.user.create({
    data: {
      companyId: company.id,
      email: 'superadmin@nexushrms.in',
      fullName: 'Super Admin',
      passwordHash,
      status: 'ACTIVE',
      userRoles: { create: [{ roleId: roles[RoleCode.SUPER_ADMIN].id }] },
    },
  });

  console.log('Clean reset complete!');
  console.log(`All sample records deleted. Bootstrap Super Admin kept: ${superAdmin.email} / Hrms@2026!`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
