import {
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
import { ApprovalStatus, ReviewCycleType, ReviewStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { assertNotSelfApproval, buildOwnedRecordScopeWhere } from '../../common/helpers/rbac-scope.helper';
import { CurrentUser, RequireAnyPermission, RequirePermissions } from '../../common/decorators/auth.decorators';
import { AuthUser } from '../../common/types/auth-user.interface';

@Injectable()
export class PerformanceService {
  constructor(private readonly prisma: PrismaService) {}

  listKras(companyId: string) {
    return this.prisma.kra.findMany({
      where: { companyId },
      include: { department: { select: { name: true } }, kpis: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  createKra(companyId: string, data: any) {
    return this.prisma.kra.create({
      data: {
        companyId,
        departmentId: data.departmentId || null,
        title: data.title,
        description: data.description,
        weightage: Number(data.weightage || 25),
        cycleYear: Number(data.cycleYear || new Date().getFullYear()),
      },
    });
  }

  createKpi(companyId: string, data: any) {
    return this.prisma.kpi.create({
      data: {
        companyId,
        kraId: data.kraId,
        title: data.title,
        metricUnit: data.metricUnit || '%',
        targetValue: Number(data.targetValue || 100),
        weightage: Number(data.weightage || 100),
      },
    });
  }

  listGoals(actor: AuthUser) {
    return this.prisma.employeeGoal.findMany({
      where: buildOwnedRecordScopeWhere(actor, 'performance.team.view'),
      include: {
        employee: { select: { id: true, firstName: true, lastName: true, employeeCode: true } },
        kpi: { select: { title: true, metricUnit: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  createGoal(actor: AuthUser, data: any) {
    return this.prisma.employeeGoal.create({
      data: {
        companyId: actor.companyId,
        employeeId: data.employeeId || actor.employeeId,
        kpiId: data.kpiId || null,
        title: data.title,
        description: data.description,
        cycleLabel: data.cycleLabel || 'Q4 2026',
        targetValue: Number(data.targetValue || 100),
        currentValue: Number(data.currentValue || 0),
        progressPct: Math.min(100, Math.round((Number(data.currentValue || 0) / Math.max(1, Number(data.targetValue || 100))) * 100)),
        status: data.status || 'ON_TRACK',
        dueDate: data.dueDate ? new Date(data.dueDate) : null,
      },
    });
  }

  async updateGoal(actor: AuthUser, id: string, data: any) {
    const goal = await this.prisma.employeeGoal.findFirst({ where: { id, companyId: actor.companyId } });
    if (!goal) throw new NotFoundException('Goal not found');
    const current = data.currentValue !== undefined ? Number(data.currentValue) : Number(goal.currentValue);
    const target = Number(goal.targetValue || 100);
    const progressPct = Math.min(100, Math.round((current / Math.max(1, target)) * 100));
    return this.prisma.employeeGoal.update({
      where: { id },
      data: {
        currentValue: current,
        progressPct,
        status: progressPct >= 100 ? 'COMPLETED' : data.status || goal.status,
      },
    });
  }

  listReviews(actor: AuthUser) {
    return this.prisma.performanceReview.findMany({
      where: buildOwnedRecordScopeWhere(actor, 'performance.team.view'),
      include: {
        employee: {
          select: { id: true, firstName: true, lastName: true, employeeCode: true, department: { select: { name: true } }, designation: { select: { title: true } } },
        },
        peerFeedback: { include: { giver: { select: { firstName: true, lastName: true } } } },
        appraisal: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  createReview(actor: AuthUser, data: any) {
    return this.prisma.performanceReview.create({
      data: {
        companyId: actor.companyId,
        employeeId: data.employeeId,
        reviewerId: data.reviewerId || actor.id,
        cycleType: (data.cycleType as ReviewCycleType) || 'QUARTERLY',
        cycleLabel: data.cycleLabel || 'Q4 2026',
        status: 'SELF_PENDING',
      },
    });
  }

  async updateReview(actor: AuthUser, id: string, data: any) {
    const rev = await this.prisma.performanceReview.findFirst({ where: { id, companyId: actor.companyId } });
    if (!rev) throw new NotFoundException('Review not found');

    const selfScore = data.selfScore !== undefined ? Number(data.selfScore) : rev.selfScore ? Number(rev.selfScore) : null;
    const managerScore = data.managerScore !== undefined ? Number(data.managerScore) : rev.managerScore ? Number(rev.managerScore) : null;
    const finalScore =
      managerScore !== null && selfScore !== null
        ? Number((managerScore * 0.7 + selfScore * 0.3).toFixed(2))
        : managerScore ?? selfScore;

    const ratingLabel =
      finalScore === null
        ? rev.ratingLabel
        : finalScore >= 4.5
          ? 'OUTSTANDING'
          : finalScore >= 3.8
            ? 'EXCEEDS'
            : finalScore >= 2.8
              ? 'MEETS'
              : 'NEEDS_IMPROVEMENT';

    const status: ReviewStatus =
      data.status || (managerScore !== null ? 'COMPLETED' : selfScore !== null ? 'MANAGER_PENDING' : rev.status);

    return this.prisma.performanceReview.update({
      where: { id },
      data: {
        selfScore,
        selfComments: data.selfComments ?? rev.selfComments,
        managerScore,
        managerComments: data.managerComments ?? rev.managerComments,
        finalScore,
        ratingLabel,
        promotionRecommended: data.promotionRecommended ?? (finalScore !== null && finalScore >= 4.5),
        pipRecommended: data.pipRecommended ?? (finalScore !== null && finalScore < 2.5),
        status,
        completedAt: status === 'COMPLETED' ? new Date() : rev.completedAt,
      },
    });
  }

  addPeerFeedback(actor: AuthUser, reviewId: string, data: any) {
    if (!actor.employeeId) throw new NotFoundException('Employee profile required for peer feedback');
    return this.prisma.peerFeedback.create({
      data: {
        performanceReviewId: reviewId,
        giverEmployeeId: actor.employeeId,
        rating: Number(data.rating || 4),
        strengths: data.strengths,
        improvements: data.improvements,
      },
    });
  }

  listAppraisals(companyId: string) {
    return this.prisma.appraisalRecord.findMany({
      where: { companyId },
      include: { employee: { select: { firstName: true, lastName: true, employeeCode: true, department: { select: { name: true } } } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createAppraisal(actor: AuthUser, data: any) {
    const emp = await this.prisma.employee.findFirst({ where: { id: data.employeeId, companyId: actor.companyId } });
    if (!emp) throw new NotFoundException('Employee not found');
    const currentCtc = Number(emp.annualCtc || 0);
    const incPct = Number(data.incrementPercent || 10);
    const proposedCtc = Math.round(data.proposedCtc ? Number(data.proposedCtc) : currentCtc * (1 + incPct / 100));

    return this.prisma.appraisalRecord.create({
      data: {
        companyId: actor.companyId,
        employeeId: emp.id,
        performanceReviewId: data.performanceReviewId || null,
        currentCtc,
        proposedCtc,
        incrementPercent: incPct,
        proposedDesignation: data.proposedDesignation,
        effectiveDate: new Date(data.effectiveDate || Date.now() + 30 * 86400000),
        justification: data.justification,
        status: 'PENDING',
      },
    });
  }

  async approveAppraisal(actor: AuthUser, id: string, status: ApprovalStatus) {
    const rec = await this.prisma.appraisalRecord.findFirst({ where: { id, companyId: actor.companyId } });
    if (!rec) throw new NotFoundException('Appraisal record not found');
    assertNotSelfApproval(actor, rec.employeeId, null, 'appraisal');
    const updated = await this.prisma.appraisalRecord.update({
      where: { id },
      data: { status, approvedBy: actor.fullName, approvedAt: new Date() },
    });
    if (status === 'APPROVED') {
      await this.prisma.employee.update({ where: { id: rec.employeeId }, data: { annualCtc: rec.proposedCtc } });
      await this.prisma.employeeHistory.create({
        data: {
          employeeId: rec.employeeId,
          eventType: 'SALARY_REVISION',
          title: `Appraisal Increment (${rec.incrementPercent}%)`,
          fromValue: `INR ${Number(rec.currentCtc).toLocaleString('en-IN')}`,
          toValue: `INR ${Number(rec.proposedCtc).toLocaleString('en-IN')}`,
          effectiveDate: rec.effectiveDate,
          recordedBy: actor.fullName,
        },
      });
    }
    return updated;
  }

  listPips(companyId: string) {
    return this.prisma.pip.findMany({
      where: { companyId },
      include: { employee: { select: { firstName: true, lastName: true, employeeCode: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  createPip(actor: AuthUser, data: any) {
    return this.prisma.pip.create({
      data: {
        companyId: actor.companyId,
        employeeId: data.employeeId,
        managerId: data.managerId || actor.id,
        reason: data.reason,
        objectives: data.objectives,
        startDate: new Date(data.startDate || Date.now()),
        endDate: new Date(data.endDate || Date.now() + 60 * 86400000),
        status: 'ACTIVE',
      },
    });
  }
}

@ApiTags('Performance Management')
@ApiBearerAuth()
@Controller('performance')
export class PerformanceController {
  constructor(private readonly service: PerformanceService) {}

  @Get('kras')
  @RequireAnyPermission('performance.self.view', 'performance.team.view', 'performance.goals.manage')
  listKras(@CurrentUser() user: AuthUser) { return this.service.listKras(user.companyId); }

  @Post('kras')
  @RequirePermissions('performance.goals.manage')
  createKra(@CurrentUser() user: AuthUser, @Body() body: any) { return this.service.createKra(user.companyId, body); }

  @Post('kpis')
  @RequirePermissions('performance.goals.manage')
  createKpi(@CurrentUser() user: AuthUser, @Body() body: any) { return this.service.createKpi(user.companyId, body); }

  @Get('goals')
  @RequireAnyPermission('performance.self.view', 'performance.team.view')
  listGoals(@CurrentUser() user: AuthUser) { return this.service.listGoals(user); }

  @Post('goals')
  @RequireAnyPermission('performance.self.view', 'performance.goals.manage')
  createGoal(@CurrentUser() user: AuthUser, @Body() body: any) { return this.service.createGoal(user, body); }

  @Patch('goals/:id')
  @RequireAnyPermission('performance.self.view', 'performance.goals.manage')
  updateGoal(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.service.updateGoal(user, id, body);
  }

  @Get('reviews')
  @RequireAnyPermission('performance.self.view', 'performance.team.view')
  listReviews(@CurrentUser() user: AuthUser) { return this.service.listReviews(user); }

  @Post('reviews')
  @RequirePermissions('performance.reviews.evaluate')
  createReview(@CurrentUser() user: AuthUser, @Body() body: any) { return this.service.createReview(user, body); }

  @Patch('reviews/:id')
  @RequireAnyPermission('performance.self.view', 'performance.reviews.evaluate')
  updateReview(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.service.updateReview(user, id, body);
  }

  @Post('reviews/:id/peer-feedback')
  @RequireAnyPermission('performance.self.view', 'performance.team.view')
  addPeerFeedback(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.service.addPeerFeedback(user, id, body);
  }

  @Get('appraisals')
  @RequireAnyPermission('performance.appraisals.view', 'performance.appraisals.approve')
  listAppraisals(@CurrentUser() user: AuthUser) { return this.service.listAppraisals(user.companyId); }

  @Post('appraisals')
  @RequirePermissions('performance.reviews.evaluate')
  createAppraisal(@CurrentUser() user: AuthUser, @Body() body: any) { return this.service.createAppraisal(user, body); }

  @Patch('appraisals/:id/review')
  @RequirePermissions('performance.appraisals.approve')
  approveAppraisal(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { status: ApprovalStatus }) {
    return this.service.approveAppraisal(user, id, body.status);
  }

  @Get('pips')
  @RequirePermissions('performance.team.view')
  listPips(@CurrentUser() user: AuthUser) { return this.service.listPips(user.companyId); }

  @Post('pips')
  @RequirePermissions('performance.reviews.evaluate')
  createPip(@CurrentUser() user: AuthUser, @Body() body: any) { return this.service.createPip(user, body); }
}

@Module({
  controllers: [PerformanceController],
  providers: [PerformanceService],
  exports: [PerformanceService],
})
export class PerformanceModule {}
