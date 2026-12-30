import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { DocumentVerificationStatus, OnboardingStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RoleCode } from '../../common/constants/rbac.constants';
import { CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { AuthUser } from '../../common/types/auth-user.interface';

@Injectable()
export class OnboardingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  list(companyId: string) {
    return this.prisma.onboardingRecord.findMany({
      where: { companyId },
      include: {
        tasks: { orderBy: { sortOrder: 'asc' } },
        documents: true,
        verifications: true,
        offer: { select: { offerCode: true, designationText: true, offeredCtc: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getById(companyId: string, id: string) {
    const rec = await this.prisma.onboardingRecord.findFirst({
      where: { id, companyId },
      include: {
        tasks: { orderBy: { sortOrder: 'asc' } },
        documents: true,
        verifications: true,
        offer: true,
      },
    });
    if (!rec) throw new NotFoundException('Onboarding record not found');
    return rec;
  }

  async create(actor: AuthUser, data: any) {
    return this.prisma.onboardingRecord.create({
      data: {
        companyId: actor.companyId,
        candidateName: data.candidateName,
        candidateEmail: data.candidateEmail,
        phone: data.phone,
        targetJoinDate: new Date(data.targetJoinDate || Date.now() + 7 * 86400000),
        departmentId: data.departmentId || null,
        designationId: data.designationId || null,
        branchId: data.branchId || null,
        reportingManagerId: data.reportingManagerId || null,
        offeredCtc: data.offeredCtc ? Number(data.offeredCtc) : null,
        status: 'IN_PROGRESS',
        progressPercent: 0,
        tasks: {
          create: [
            { title: 'Submit Identity & Address Documents', category: 'DOCUMENTS', ownerRole: 'EMPLOYEE', sortOrder: 1 },
            { title: 'Verify Educational & Employment History', category: 'VERIFICATION', ownerRole: 'HR_ADMIN', sortOrder: 2 },
            { title: 'IT Account & Email Provisioning', category: 'IT_SETUP', ownerRole: 'IT_TEAM', sortOrder: 3 },
            { title: 'Allocate Laptop & Access Card', category: 'IT_SETUP', ownerRole: 'IT_TEAM', sortOrder: 4 },
            { title: 'Complete Induction & Policy Sign-off', category: 'INDUCTION', ownerRole: 'EMPLOYEE', sortOrder: 5 },
          ],
        },
        verifications: {
          create: [
            { verificationType: 'IDENTITY', institutionOrOrg: 'Government ID', status: 'PENDING' },
            { verificationType: 'EDUCATION', institutionOrOrg: 'University Degree', status: 'PENDING' },
          ],
        },
      },
      include: { tasks: true, verifications: true },
    });
  }

  private async recalculateProgress(onboardingRecordId: string) {
    const tasks = await this.prisma.onboardingTask.findMany({ where: { onboardingRecordId } });
    const done = tasks.filter((t) => t.isCompleted).length;
    const progressPercent = tasks.length > 0 ? Math.round((done / tasks.length) * 100) : 0;
    const status: OnboardingStatus =
      progressPercent === 100 ? 'READY_TO_ACTIVATE' : progressPercent >= 50 ? 'VERIFICATION' : 'IN_PROGRESS';

    return this.prisma.onboardingRecord.update({
      where: { id: onboardingRecordId },
      data: { progressPercent, status },
    });
  }

  async toggleTask(actor: AuthUser, taskId: string, isCompleted: boolean) {
    const task = await this.prisma.onboardingTask.findUnique({
      where: { id: taskId },
      include: { onboardingRecord: true },
    });
    if (!task || task.onboardingRecord.companyId !== actor.companyId) {
      throw new NotFoundException('Onboarding task not found');
    }

    await this.prisma.onboardingTask.update({
      where: { id: taskId },
      data: {
        isCompleted,
        completedAt: isCompleted ? new Date() : null,
        completedBy: isCompleted ? actor.fullName : null,
      },
    });
    return this.recalculateProgress(task.onboardingRecordId);
  }

  async addDocument(actor: AuthUser, onboardingRecordId: string, data: any) {
    const rec = await this.prisma.onboardingRecord.findFirst({
      where: { id: onboardingRecordId, companyId: actor.companyId },
    });
    if (!rec) throw new NotFoundException('Onboarding record not found');

    return this.prisma.employeeDocument.create({
      data: {
        companyId: actor.companyId,
        onboardingRecordId,
        docType: data.docType || 'AADHAAR',
        title: data.title,
        storageKey: `${actor.companyId}/onboarding/${Date.now()}-${(data.fileName || 'doc.pdf').replace(/[^a-zA-Z0-9._-]/g, '_')}`,
        fileName: data.fileName || 'document.pdf',
        mimeType: data.mimeType || 'application/pdf',
        expiryDate: data.expiryDate ? new Date(data.expiryDate) : null,
        verificationStatus: 'PENDING',
      },
    });
  }

  async verifyDocument(
    actor: AuthUser,
    docId: string,
    status: DocumentVerificationStatus,
    reason?: string,
  ) {
    const doc = await this.prisma.employeeDocument.findFirst({
      where: { id: docId, companyId: actor.companyId },
    });
    if (!doc) throw new NotFoundException('Document not found');

    return this.prisma.employeeDocument.update({
      where: { id: docId },
      data: {
        verificationStatus: status,
        verifiedBy: actor.fullName,
        verifiedAt: new Date(),
        rejectionReason: status === 'REJECTED' ? reason : null,
      },
    });
  }

  async updateVerification(actor: AuthUser, id: string, status: DocumentVerificationStatus, remarks?: string) {
    const v = await this.prisma.verificationRecord.findUnique({
      where: { id },
      include: { onboardingRecord: true },
    });
    if (!v || v.onboardingRecord.companyId !== actor.companyId) {
      throw new NotFoundException('Verification record not found');
    }
    return this.prisma.verificationRecord.update({
      where: { id },
      data: { status, remarks, verifiedBy: actor.fullName, verifiedAt: new Date() },
    });
  }

  /**
   * Connected Lifecycle Trigger: Activate Onboarding ->
   * 1) Generates unique Employee ID (EMP-YYYY-XXXX) & Appointment Letter No
   * 2) Creates Employee profile & SalaryStructure
   * 3) Creates User login with EMPLOYEE role (if missing)
   * 4) Allocates LeaveBalance for all active LeaveTypes
   * 5) Enrolls in all mandatory Induction courses
   * 6) Logs EmployeeHistory JOINED event & marks Offer/Application JOINED
   */
  async activate(actor: AuthUser, id: string, overrides?: { departmentId?: string; designationId?: string; reportingManagerId?: string }) {
    const rec = await this.prisma.onboardingRecord.findFirst({
      where: { id, companyId: actor.companyId },
      include: { offer: { include: { application: { include: { requisition: true } } } } },
    });
    if (!rec) throw new NotFoundException('Onboarding record not found');
    if (rec.status === 'COMPLETED' && rec.activatedEmployeeId) {
      throw new BadRequestException('This onboarding record has already been activated');
    }

    const empCount = await this.prisma.employee.count({ where: { companyId: actor.companyId } });
    const year = new Date().getFullYear();
    const employeeCode = `EMP-${year}-${String(empCount + 1).padStart(4, '0')}`;
    const appointmentLetterNo = `APT-${year}-${String(empCount + 1).padStart(4, '0')}`;

    const parts = rec.candidateName.trim().split(/\s+/);
    const firstName = parts[0] || 'New';
    const lastName = parts.slice(1).join(' ') || 'Hire';
    const defaultShift = await this.prisma.shift.findFirst({
      where: { companyId: actor.companyId, isDefault: true },
    });

    // Ensure user account exists
    let user = await this.prisma.user.findUnique({ where: { email: rec.candidateEmail.toLowerCase() } });
    if (!user) {
      const empRole = await this.prisma.role.findUnique({ where: { code: RoleCode.EMPLOYEE } });
      const passwordHash = await bcrypt.hash('Welcome@2026!', 12);
      user = await this.prisma.user.create({
        data: {
          companyId: actor.companyId,
          email: rec.candidateEmail.toLowerCase(),
          fullName: rec.candidateName,
          phone: rec.phone,
          passwordHash,
          status: 'ACTIVE',
          ...(empRole ? { userRoles: { create: [{ roleId: empRole.id }] } } : {}),
        },
      });
    }

    const annualCtc = Number(rec.offeredCtc || 900000);
    const monthlyGross = Math.round(annualCtc / 12);
    const basic = Math.round(monthlyGross * 0.45);
    const hra = Math.round(monthlyGross * 0.22);
    const special = Math.max(0, monthlyGross - basic - hra);

    const employee = await this.prisma.employee.create({
      data: {
        companyId: actor.companyId,
        userId: user.id,
        employeeCode,
        firstName,
        lastName,
        workEmail: rec.candidateEmail.toLowerCase(),
        phone: rec.phone,
        departmentId: overrides?.departmentId || rec.departmentId,
        designationId: overrides?.designationId || rec.designationId,
        branchId: rec.branchId,
        reportingManagerId: overrides?.reportingManagerId || rec.reportingManagerId,
        shiftId: defaultShift?.id || null,
        status: 'PROBATION',
        joinDate: rec.targetJoinDate,
        probationEndDate: new Date(rec.targetJoinDate.getTime() + 90 * 86400000),
        annualCtc,
        history: {
          create: {
            eventType: 'JOINED',
            title: `Joined as ${rec.offer?.designationText || 'Team Member'}`,
            toValue: employeeCode,
            effectiveDate: rec.targetJoinDate,
            notes: `Activated from onboarding. Appointment letter: ${appointmentLetterNo}`,
            recordedBy: actor.fullName,
          },
        },
        salaryStructure: {
          create: {
            companyId: actor.companyId,
            effectiveFrom: rec.targetJoinDate,
            annualCtc,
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
        },
      },
    });

    // Attach onboarding documents to the new employee profile
    await this.prisma.employeeDocument.updateMany({
      where: { onboardingRecordId: rec.id },
      data: { employeeId: employee.id },
    });

    // Auto-allocate leave balances
    const leaveTypes = await this.prisma.leaveType.findMany({ where: { companyId: actor.companyId, isActive: true } });
    for (const lt of leaveTypes) {
      await this.prisma.leaveBalance.upsert({
        where: { employeeId_leaveTypeId_year: { employeeId: employee.id, leaveTypeId: lt.id, year } },
        update: {},
        create: {
          companyId: actor.companyId,
          employeeId: employee.id,
          leaveTypeId: lt.id,
          year,
          allocated: lt.annualQuota,
        },
      });
    }

    // Auto-enroll in mandatory Induction courses
    const inductionCourses = await this.prisma.course.findMany({
      where: { companyId: actor.companyId, isInduction: true },
    });
    for (const course of inductionCourses) {
      await this.prisma.employeeTraining.upsert({
        where: { employeeId_courseId: { employeeId: employee.id, courseId: course.id } },
        update: {},
        create: {
          companyId: actor.companyId,
          employeeId: employee.id,
          courseId: course.id,
          status: 'ASSIGNED',
          dueDate: new Date(Date.now() + 14 * 86400000),
        },
      });
    }

    // Update onboarding, offer, application & requisition filled count
    await this.prisma.onboardingRecord.update({
      where: { id: rec.id },
      data: {
        status: 'COMPLETED',
        progressPercent: 100,
        generatedEmployeeId: employeeCode,
        appointmentLetterNo,
        activatedEmployeeId: employee.id,
        completedAt: new Date(),
      },
    });

    if (rec.offer) {
      await this.prisma.offer.update({ where: { id: rec.offer.id }, data: { status: 'JOINED' } });
      await this.prisma.application.update({
        where: { id: rec.offer.applicationId },
        data: { stage: 'JOINED' },
      });
      await this.prisma.jobRequisition.update({
        where: { id: rec.offer.application.requisitionId },
        data: { filledCount: { increment: 1 } },
      });
    }

    await this.audit.log({
      companyId: actor.companyId, userId: actor.id, userEmail: actor.email,
      action: 'ACTIVATE', entity: 'OnboardingRecord', entityId: rec.id,
      changes: { employeeCode, appointmentLetterNo, employeeId: employee.id },
    });

    return { employee, employeeCode, appointmentLetterNo, tempLoginEmail: rec.candidateEmail };
  }
}

@ApiTags('Onboarding')
@ApiBearerAuth()
@Controller('onboarding')
export class OnboardingController {
  constructor(private readonly service: OnboardingService) {}

  @Get()
  @RequirePermissions('onboarding.records.view')
  list(@CurrentUser() user: AuthUser) {
    return this.service.list(user.companyId);
  }

  @Get(':id')
  @RequirePermissions('onboarding.records.view')
  getById(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.getById(user.companyId, id);
  }

  @Post()
  @RequirePermissions('onboarding.records.manage')
  create(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.service.create(user, body);
  }

  @Patch('tasks/:taskId')
  @RequirePermissions('onboarding.tasks.update')
  toggleTask(
    @CurrentUser() user: AuthUser,
    @Param('taskId') taskId: string,
    @Body() body: { isCompleted: boolean },
  ) {
    return this.service.toggleTask(user, taskId, Boolean(body.isCompleted));
  }

  @Post(':id/documents')
  @RequirePermissions('onboarding.records.manage')
  addDocument(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.service.addDocument(user, id, body);
  }

  @Patch('documents/:docId/verify')
  @RequirePermissions('onboarding.records.manage')
  verifyDocument(
    @CurrentUser() user: AuthUser,
    @Param('docId') docId: string,
    @Body() body: { status: DocumentVerificationStatus; reason?: string },
  ) {
    return this.service.verifyDocument(user, docId, body.status, body.reason);
  }

  @Patch('verifications/:id')
  @RequirePermissions('onboarding.records.manage')
  updateVerification(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { status: DocumentVerificationStatus; remarks?: string },
  ) {
    return this.service.updateVerification(user, id, body.status, body.remarks);
  }

  @Post(':id/activate')
  @RequirePermissions('onboarding.records.manage')
  activate(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.service.activate(user, id, body);
  }
}

@Module({
  controllers: [OnboardingController],
  providers: [OnboardingService],
  exports: [OnboardingService],
})
export class OnboardingModule {}
