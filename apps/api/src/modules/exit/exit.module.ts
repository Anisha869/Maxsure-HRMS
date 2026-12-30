import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ClearanceDepartment, ClearanceStatus, ResignationStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { assertNotSelfApproval, buildOwnedRecordScopeWhere, hasPerm } from '../../common/helpers/rbac-scope.helper';
import { CurrentUser, RequireAnyPermission, RequirePermissions } from '../../common/decorators/auth.decorators';
import { AuthUser } from '../../common/types/auth-user.interface';

@Injectable()
export class ExitService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  listResignations(actor: AuthUser) {
    return this.prisma.resignation.findMany({
      where: buildOwnedRecordScopeWhere(actor, 'exit.requests.view'),
      include: {
        employee: {
          select: {
            id: true, firstName: true, lastName: true, employeeCode: true, joinDate: true, annualCtc: true,
            department: { select: { name: true } },
            designation: { select: { title: true } },
            assets: true,
          },
        },
        clearances: { orderBy: { department: 'asc' } },
        exitInterview: true,
        finalSettlement: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async submitResignation(actor: AuthUser, data: any) {
    const employeeId = data.employeeId || actor.employeeId;
    if (!employeeId) throw new BadRequestException('Employee profile required');

    const noticeDays = Number(data.noticePeriodDays || 30);
    const lwd = data.lastWorkingDate ? new Date(data.lastWorkingDate) : new Date(Date.now() + noticeDays * 86400000);

    const res = await this.prisma.resignation.create({
      data: {
        companyId: actor.companyId,
        employeeId,
        noticePeriodDays: noticeDays,
        lastWorkingDate: lwd,
        reasonCategory: data.reasonCategory || 'BETTER_OPPORTUNITY',
        reasonDetails: data.reasonDetails,
        status: 'SUBMITTED',
      },
    });

    await this.prisma.employee.update({ where: { id: employeeId }, data: { status: 'ON_NOTICE' } });
    return res;
  }

  async reviewResignation(actor: AuthUser, id: string, action: 'APPROVE' | 'REJECT') {
    const res = await this.prisma.resignation.findFirst({
      where: { id, companyId: actor.companyId },
    });
    if (!res) throw new NotFoundException('Resignation not found');
    assertNotSelfApproval(actor, res.employeeId, null, 'resignation');

    if (action === 'REJECT') {
      await this.prisma.employee.update({ where: { id: res.employeeId }, data: { status: 'ACTIVE' } });
      return this.prisma.resignation.update({ where: { id }, data: { status: 'REJECTED' } });
    }

    const isHr = actor.approvalLevel >= 2 && hasPerm(actor, 'exit.clearance.hr');
    const nextStatus: ResignationStatus =
      res.status === 'SUBMITTED' && !isHr ? 'MANAGER_APPROVED' : 'IN_CLEARANCE';

    const updated = await this.prisma.resignation.update({
      where: { id },
      data: {
        status: nextStatus,
        ...(isHr
          ? { hrApprovedBy: actor.fullName, hrApprovedAt: new Date() }
          : { managerApprovedBy: actor.fullName, managerApprovedAt: new Date() }),
      },
    });

    // Connected Lifecycle Trigger: Auto-create 4-department clearance checklist
    if (nextStatus === 'IN_CLEARANCE') {
      const depts: ClearanceDepartment[] = ['IT', 'FINANCE', 'HR', 'MANAGER'];
      for (const department of depts) {
        await this.prisma.clearanceRecord.upsert({
          where: { resignationId_department: { resignationId: id, department } },
          update: {},
          create: { companyId: actor.companyId, resignationId: id, department, status: 'PENDING' },
        });
      }
    }

    await this.audit.log({
      companyId: actor.companyId, userId: actor.id, userEmail: actor.email,
      action: `RESIGNATION_${nextStatus}`, entity: 'Resignation', entityId: id,
    });
    return updated;
  }

  saveExitInterview(actor: AuthUser, resignationId: string, data: any) {
    return this.prisma.exitInterview.upsert({
      where: { resignationId },
      update: {
        overallSatisfaction: Number(data.overallSatisfaction || 4),
        wouldRecommend: data.wouldRecommend !== false,
        likedMost: data.likedMost,
        improvementAreas: data.improvementAreas,
        rehireEligible: data.rehireEligible !== false,
      },
      create: {
        companyId: actor.companyId,
        resignationId,
        conductedBy: actor.fullName,
        overallSatisfaction: Number(data.overallSatisfaction || 4),
        wouldRecommend: data.wouldRecommend !== false,
        likedMost: data.likedMost,
        improvementAreas: data.improvementAreas,
        rehireEligible: data.rehireEligible !== false,
      },
    });
  }

  async updateClearance(
    actor: AuthUser,
    clearanceId: string,
    data: { status: ClearanceStatus; checklistNote?: string; duesAmount?: number },
  ) {
    const rec = await this.prisma.clearanceRecord.findFirst({
      where: { id: clearanceId, companyId: actor.companyId },
      include: { resignation: true },
    });
    if (!rec) throw new NotFoundException('Clearance record not found');
    assertNotSelfApproval(actor, rec.resignation.employeeId, null, 'exit clearance');

    const deptPermMap: Record<string, string> = {
      IT: 'exit.clearance.it',
      FINANCE: 'exit.clearance.finance',
      HR: 'exit.clearance.hr',
      MANAGER: 'exit.clearance.manager',
    };
    const needed = deptPermMap[rec.department];
    if (needed && !hasPerm(actor, needed)) {
      throw new ForbiddenException(`You lack ${needed} permission to update ${rec.department} clearance.`);
    }

    return this.prisma.clearanceRecord.update({
      where: { id: clearanceId },
      data: {
        status: data.status,
        checklistNote: data.checklistNote,
        duesAmount: Number(data.duesAmount || 0),
        clearedBy: actor.fullName,
        clearedAt: new Date(),
      },
    });
  }

  /**
   * Compute Full & Final settlement (pro-rata salary, leave encashment, gratuity, notice recovery, deductions),
   * generate relieving/experience letter numbers, deactivate login & archive employee on completion.
   */
  async processFinalSettlement(actor: AuthUser, resignationId: string, data: any) {
    const res = await this.prisma.resignation.findFirst({
      where: { id: resignationId, companyId: actor.companyId },
      include: { employee: true, clearances: true },
    });
    if (!res) throw new NotFoundException('Resignation not found');

    const monthlyGross = Math.round(Number(res.employee.annualCtc || 0) / 12);
    const unpaidSalary = Number(data.unpaidSalary ?? Math.round(monthlyGross * 0.5));
    const leaveEncashment = Number(data.leaveEncashment ?? Math.round((monthlyGross / 30) * 8));

    const yearsServed = (Date.now() - res.employee.joinDate.getTime()) / (365.25 * 86400000);
    const basicMonthly = monthlyGross * 0.45;
    const autoGratuity = yearsServed >= 5 ? Math.round((15 / 26) * basicMonthly * Math.floor(yearsServed)) : 0;
    const gratuityAmount = Number(data.gratuityAmount ?? autoGratuity);
    const bonusPayable = Number(data.bonusPayable ?? 0);
    const noticeRecovery = Number(data.noticeRecovery ?? 0);
    const assetDeductions = Number(
      data.assetDeductions ?? res.clearances.reduce((s, c) => s + Number(c.duesAmount || 0), 0),
    );
    const taxDeduction = Number(data.taxDeduction ?? Math.round(unpaidSalary * 0.05));
    const netPayable = Math.max(
      0,
      unpaidSalary + leaveEncashment + gratuityAmount + bonusPayable - noticeRecovery - assetDeductions - taxDeduction,
    );

    const finalize = data.finalize === true;
    const settlement = await this.prisma.finalSettlement.upsert({
      where: { resignationId },
      update: {
        unpaidSalary, leaveEncashment, gratuityAmount, bonusPayable,
        noticeRecovery, assetDeductions, taxDeduction, netPayable,
        status: finalize ? 'PAID' : 'APPROVED',
        approvedBy: actor.fullName,
        ...(finalize ? { paidAt: new Date(), letterIssuedAt: new Date() } : {}),
        notes: data.notes,
      },
      create: {
        companyId: actor.companyId,
        resignationId,
        unpaidSalary, leaveEncashment, gratuityAmount, bonusPayable,
        noticeRecovery, assetDeductions, taxDeduction, netPayable,
        status: finalize ? 'PAID' : 'APPROVED',
        approvedBy: actor.fullName,
        ...(finalize ? { paidAt: new Date(), letterIssuedAt: new Date() } : {}),
        notes: data.notes,
      },
    });

    const year = new Date().getFullYear();
    const relievingLetterNo = `REL-${year}-${res.employee.employeeCode.slice(-4)}`;
    const experienceLetterNo = `EXP-${year}-${res.employee.employeeCode.slice(-4)}`;

    await this.prisma.resignation.update({
      where: { id: resignationId },
      data: {
        status: finalize ? 'COMPLETED' : 'SETTLED',
        relievingLetterNo,
        experienceLetterNo,
      },
    });

    if (finalize) {
      await this.prisma.employee.update({
        where: { id: res.employeeId },
        data: { status: 'RESIGNED', exitDate: res.lastWorkingDate },
      });
      if (res.employee.userId) {
        await this.prisma.user.update({
          where: { id: res.employee.userId },
          data: { status: 'DEACTIVATED' },
        });
      }
      await this.prisma.employeeHistory.create({
        data: {
          employeeId: res.employeeId,
          eventType: 'EXIT',
          title: 'Employee Relieved & Settled',
          toValue: relievingLetterNo,
          effectiveDate: res.lastWorkingDate,
          notes: `F&F settled: INR ${netPayable.toLocaleString('en-IN')}. Relieving & Experience letters issued.`,
          recordedBy: actor.fullName,
        },
      });
    }

    await this.audit.log({
      companyId: actor.companyId, userId: actor.id, userEmail: actor.email,
      action: finalize ? 'EXIT_COMPLETED' : 'FF_SETTLEMENT', entity: 'FinalSettlement', entityId: settlement.id,
      changes: { netPayable, relievingLetterNo, finalize },
    });

    return { settlement, relievingLetterNo, experienceLetterNo };
  }
}

@ApiTags('Exit Management')
@ApiBearerAuth()
@Controller('exit')
export class ExitController {
  constructor(private readonly service: ExitService) {}

  @Get('resignations')
  @RequireAnyPermission('exit.self.resign', 'exit.requests.view')
  list(@CurrentUser() user: AuthUser) { return this.service.listResignations(user); }

  @Post('resignations')
  @RequirePermissions('exit.self.resign')
  submit(@CurrentUser() user: AuthUser, @Body() body: any) { return this.service.submitResignation(user, body); }

  @Patch('resignations/:id/review')
  @RequirePermissions('exit.requests.approve')
  review(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { action: 'APPROVE' | 'REJECT' }) {
    return this.service.reviewResignation(user, id, body.action);
  }

  @Post('resignations/:id/interview')
  @RequirePermissions('exit.requests.approve')
  saveInterview(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.service.saveExitInterview(user, id, body);
  }

  @Patch('clearances/:id')
  @RequireAnyPermission('exit.clearance.it', 'exit.clearance.finance', 'exit.clearance.hr', 'exit.clearance.manager')
  updateClearance(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.service.updateClearance(user, id, body);
  }

  @Post('resignations/:id/settlement')
  @RequirePermissions('exit.settlement.manage')
  processSettlement(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.service.processFinalSettlement(user, id, body);
  }
}

@Module({
  controllers: [ExitController],
  providers: [ExitService],
  exports: [ExitService],
})
export class ExitModule {}
