import { Controller, ForbiddenException, Get, Injectable, Module, Param, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import * as XLSX from 'xlsx';
import { PrismaService } from '../../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { hasPerm } from '../../common/helpers/rbac-scope.helper';
import { CurrentUser, RequireAnyPermission, RequirePermissions } from '../../common/decorators/auth.decorators';
import { AuthUser } from '../../common/types/auth-user.interface';

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  async getDashboard(actor: AuthUser) {
    const cid = actor.companyId;
    const todayStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));
    const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
    const thirtyDaysLater = new Date(Date.now() + 30 * 86400000);

    const [
      totalEmployees,
      activeEmployees,
      probationCount,
      onNoticeCount,
      openRequisitions,
      pendingLeaves,
      pendingRequisitions,
      pendingCorrections,
      newJoiners,
      upcomingInterviews,
      todayAttendance,
      departments,
      applications,
      payrollRuns,
      trainings,
      assets,
      pendingAssetRequests,
      expiringDocs,
      recentAudit,
      recognitions,
      announcements,
      myLeaveBalances,
      myTodayAttendance,
      myTrainings,
      myReviews,
      myResignations,
    ] = await Promise.all([
      this.prisma.employee.count({ where: { companyId: cid } }),
      this.prisma.employee.count({ where: { companyId: cid, status: { in: ['ACTIVE', 'PROBATION', 'ON_LEAVE', 'ON_NOTICE'] } } }),
      this.prisma.employee.count({ where: { companyId: cid, status: 'PROBATION' } }),
      this.prisma.employee.count({ where: { companyId: cid, status: 'ON_NOTICE' } }),
      this.prisma.jobRequisition.count({ where: { companyId: cid, status: { in: ['OPEN', 'APPROVED'] } } }),
      this.prisma.leaveApplication.count({ where: { companyId: cid, status: { in: ['PENDING', 'MANAGER_APPROVED'] } } }),
      this.prisma.jobRequisition.count({ where: { companyId: cid, status: { in: ['PENDING_DEPT_HEAD', 'PENDING_HR'] } } }),
      this.prisma.attendanceCorrection.count({ where: { companyId: cid, status: 'PENDING' } }),
      this.prisma.employee.count({ where: { companyId: cid, joinDate: { gte: monthStart } } }),
      this.prisma.interview.findMany({
        where: { companyId: cid, status: 'SCHEDULED', scheduledAt: { gte: new Date() } },
        include: {
          application: { include: { candidate: { select: { fullName: true } }, requisition: { select: { title: true } } } },
          interviewer: { select: { fullName: true } },
        },
        orderBy: { scheduledAt: 'asc' },
        take: 6,
      }),
      this.prisma.attendance.findMany({ where: { companyId: cid, date: todayStart } }),
      this.prisma.department.findMany({
        where: { companyId: cid },
        include: { _count: { select: { employees: true } } },
      }),
      this.prisma.application.groupBy({
        by: ['stage'],
        where: { companyId: cid },
        _count: { id: true },
      }),
      this.prisma.payrollRun.findMany({
        where: { companyId: cid },
        orderBy: [{ year: 'asc' }, { month: 'asc' }],
        take: 6,
      }),
      this.prisma.employeeTraining.groupBy({
        by: ['status'],
        where: { companyId: cid },
        _count: { id: true },
      }),
      this.prisma.employeeAsset.groupBy({
        by: ['status'],
        where: { companyId: cid },
        _count: { id: true },
      }),
      this.prisma.assetRequest.count({ where: { companyId: cid, status: 'PENDING' } }),
      this.prisma.employeeDocument.findMany({
        where: { companyId: cid, expiryDate: { gte: new Date(), lte: thirtyDaysLater } },
        include: { employee: { select: { firstName: true, lastName: true, employeeCode: true } } },
        take: 5,
      }),
      this.prisma.auditLog.findMany({
        where: { companyId: cid },
        orderBy: { createdAt: 'desc' },
        take: 8,
      }),
      this.prisma.recognition.findMany({
        where: { companyId: cid },
        include: {
          recipient: { select: { firstName: true, lastName: true } },
          giver: { select: { firstName: true, lastName: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 4,
      }),
      this.prisma.announcement.findMany({
        where: { companyId: cid },
        orderBy: [{ isPinned: 'desc' }, { publishedAt: 'desc' }],
        take: 4,
      }),
      actor.employeeId
        ? this.prisma.leaveBalance.findMany({
            where: { employeeId: actor.employeeId, year: new Date().getFullYear() },
            include: { leaveType: true },
          })
        : Promise.resolve([]),
      actor.employeeId
        ? this.prisma.attendance.findUnique({
            where: { employeeId_date: { employeeId: actor.employeeId, date: todayStart } },
          })
        : Promise.resolve(null),
      actor.employeeId
        ? this.prisma.employeeTraining.count({ where: { employeeId: actor.employeeId, status: { not: 'COMPLETED' } } })
        : Promise.resolve(0),
      actor.employeeId
        ? this.prisma.performanceReview.findMany({ where: { employeeId: actor.employeeId }, orderBy: { createdAt: 'desc' }, take: 2 })
        : Promise.resolve([]),
      this.prisma.resignation.count({ where: { companyId: cid, status: { in: ['SUBMITTED', 'MANAGER_APPROVED', 'IN_CLEARANCE'] } } }),
    ]);

    const presentToday = todayAttendance.filter((a) => ['PRESENT', 'LATE', 'WORK_FROM_HOME'].includes(a.status)).length;
    const lateToday = todayAttendance.filter((a) => a.status === 'LATE').length;
    const anomalyToday = todayAttendance.filter((a) => a.isAnomaly).length;

    const totalTrainingCount = trainings.reduce((s, t) => s + t._count.id, 0);
    const completedTrainingCount = trainings.find((t) => t.status === 'COMPLETED')?._count.id || 0;
    const trainingCompletionRate = totalTrainingCount > 0 ? Math.round((completedTrainingCount / totalTrainingCount) * 100) : 0;

    return {
      kpis: {
        totalEmployees,
        activeEmployees,
        probationCount,
        onNoticeCount,
        openRequisitions,
        pendingApprovals: pendingLeaves + pendingRequisitions + pendingCorrections,
        pendingLeaves,
        pendingRequisitions,
        pendingCorrections,
        pendingAssetRequests,
        activeExits: myResignations,
        newJoiners,
        presentToday,
        lateToday,
        anomalyToday,
        attendanceRate: activeEmployees > 0 ? Math.min(100, Math.round((presentToday / activeEmployees) * 100)) : 0,
        trainingCompletionRate,
        latestPayrollNet: payrollRuns.length > 0 ? Number(payrollRuns[payrollRuns.length - 1].totalNetPay) : 0,
      },
      charts: {
        departmentWorkforce: departments.map((d) => ({ name: d.name, employees: d._count.employees })),
        recruitmentPipeline: applications.map((a) => ({ stage: a.stage, count: a._count.id })),
        payrollTrend: payrollRuns.map((r) => ({
          period: `${r.month}/${r.year}`,
          gross: Number(r.totalGross),
          deductions: Number(r.totalDeductions),
          netPay: Number(r.totalNetPay),
        })),
        assetSummary: assets.map((a) => ({ status: a.status, count: a._count.id })),
        trainingSummary: trainings.map((t) => ({ status: t.status, count: t._count.id })),
      },
      upcomingInterviews,
      expiringDocs,
      recentAudit,
      recognitions,
      announcements,
      selfService: {
        todayAttendance: myTodayAttendance,
        leaveBalances: myLeaveBalances,
        pendingTrainings: myTrainings,
        recentReviews: myReviews,
      },
    };
  }

  async getReportData(companyId: string, type: string) {
    switch (type) {
      case 'workforce': {
        const emps = await this.prisma.employee.findMany({
          where: { companyId },
          include: { department: true, designation: true, branch: true },
        });
        return emps.map((e) => ({
          EmployeeCode: e.employeeCode,
          Name: `${e.firstName} ${e.lastName}`,
          Email: e.workEmail,
          Department: e.department?.name || '-',
          Designation: e.designation?.title || '-',
          Branch: e.branch?.name || '-',
          Status: e.status,
          JoinDate: e.joinDate.toISOString().slice(0, 10),
        }));
      }
      case 'recruitment': {
        const apps = await this.prisma.application.findMany({
          where: { companyId },
          include: { candidate: true, requisition: { include: { department: true } } },
        });
        return apps.map((a) => ({
          Requisition: a.requisition.code,
          Role: a.requisition.title,
          Department: a.requisition.department.name,
          Candidate: a.candidate.fullName,
          Email: a.candidate.email,
          ExperienceYrs: Number(a.candidate.totalExperience),
          AiMatchScore: a.aiMatchScore ?? '-',
          Stage: a.stage,
        }));
      }
      case 'attendance': {
        const recs = await this.prisma.attendance.findMany({
          where: { companyId },
          include: { employee: { include: { department: true } } },
          orderBy: { date: 'desc' },
          take: 500,
        });
        return recs.map((r) => ({
          Date: r.date.toISOString().slice(0, 10),
          EmployeeCode: r.employee.employeeCode,
          Name: `${r.employee.firstName} ${r.employee.lastName}`,
          Department: r.employee.department?.name || '-',
          Status: r.status,
          WorkHours: Number(r.workHours),
          OvertimeHours: Number(r.overtimeHours),
          LateMins: r.lateMinutes,
          Anomaly: r.isAnomaly ? 'YES' : 'NO',
        }));
      }
      case 'leave': {
        const leaves = await this.prisma.leaveApplication.findMany({
          where: { companyId },
          include: { employee: true, leaveType: true },
          orderBy: { createdAt: 'desc' },
        });
        return leaves.map((l) => ({
          EmployeeCode: l.employee.employeeCode,
          Name: `${l.employee.firstName} ${l.employee.lastName}`,
          LeaveType: l.leaveType.name,
          StartDate: l.startDate.toISOString().slice(0, 10),
          EndDate: l.endDate.toISOString().slice(0, 10),
          Days: Number(l.days),
          Status: l.status,
        }));
      }
      case 'payroll': {
        const slips = await this.prisma.payslip.findMany({
          where: { companyId },
          include: { employee: { include: { department: true } } },
          orderBy: [{ year: 'desc' }, { month: 'desc' }],
        });
        return slips.map((p) => ({
          Month: `${p.month}/${p.year}`,
          EmployeeCode: p.employee.employeeCode,
          Name: `${p.employee.firstName} ${p.employee.lastName}`,
          Department: p.employee.department?.name || '-',
          GrossINR: Number(p.grossEarnings),
          PF: Number(p.pfEmployee),
          ESI: Number(p.esiEmployee),
          PT: Number(p.professionalTax),
          TDS: Number(p.tds),
          NetPayINR: Number(p.netPay),
        }));
      }
      case 'performance': {
        const revs = await this.prisma.performanceReview.findMany({
          where: { companyId },
          include: { employee: { include: { department: true } } },
        });
        return revs.map((r) => ({
          Cycle: r.cycleLabel,
          EmployeeCode: r.employee.employeeCode,
          Name: `${r.employee.firstName} ${r.employee.lastName}`,
          Department: r.employee.department?.name || '-',
          SelfScore: r.selfScore ? Number(r.selfScore) : '-',
          ManagerScore: r.managerScore ? Number(r.managerScore) : '-',
          FinalScore: r.finalScore ? Number(r.finalScore) : '-',
          Rating: r.ratingLabel || '-',
          Status: r.status,
        }));
      }
      case 'training': {
        const trs = await this.prisma.employeeTraining.findMany({
          where: { companyId },
          include: { employee: true, course: true },
        });
        return trs.map((t) => ({
          EmployeeCode: t.employee.employeeCode,
          Name: `${t.employee.firstName} ${t.employee.lastName}`,
          Course: t.course.title,
          Category: t.course.category,
          ProgressPct: t.progressPercent,
          Status: t.status,
          Certificate: t.certificateCode || '-',
        }));
      }
      case 'turnover': {
        const ex = await this.prisma.resignation.findMany({
          where: { companyId },
          include: { employee: { include: { department: true } }, finalSettlement: true },
        });
        return ex.map((e) => ({
          EmployeeCode: e.employee.employeeCode,
          Name: `${e.employee.firstName} ${e.employee.lastName}`,
          Department: e.employee.department?.name || '-',
          Reason: e.reasonCategory,
          LastWorkingDate: e.lastWorkingDate.toISOString().slice(0, 10),
          Status: e.status,
          NetSettlementINR: e.finalSettlement ? Number(e.finalSettlement.netPayable) : '-',
        }));
      }
      default:
        return [];
    }
  }
}

@ApiTags('Analytics & Reports')
@ApiBearerAuth()
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly service: AnalyticsService) {}

  private assertReportPermission(actor: AuthUser, type: string) {
    if (type === 'payroll') {
      if (!hasPerm(actor, 'analytics.finance.view') && !hasPerm(actor, 'payroll.runs.view')) {
        throw new ForbiddenException('Missing permission for payroll analytics report');
      }
      return;
    }
    if (type === 'recruitment') {
      if (!hasPerm(actor, 'analytics.hr.view') && !hasPerm(actor, 'recruitment.candidates.view')) {
        throw new ForbiddenException('Missing permission for recruitment analytics report');
      }
      return;
    }
    if (!hasPerm(actor, 'analytics.hr.view') && !hasPerm(actor, 'analytics.team.view') && !hasPerm(actor, 'analytics.finance.view') && !hasPerm(actor, 'analytics.it.view')) {
      throw new ForbiddenException('Missing permission for this analytics report');
    }
  }

  @Get('dashboard')
  @RequirePermissions('analytics.dashboard.view')
  dashboard(@CurrentUser() user: AuthUser) {
    return this.service.getDashboard(user);
  }

  @Get('reports/:type')
  @RequireAnyPermission('analytics.hr.view', 'analytics.team.view', 'analytics.finance.view', 'analytics.it.view')
  report(@CurrentUser() user: AuthUser, @Param('type') type: string) {
    this.assertReportPermission(user, type);
    return this.service.getReportData(user.companyId, type);
  }

  @Get('reports/:type/export')
  @RequirePermissions('analytics.reports.export')
  async exportReport(
    @CurrentUser() user: AuthUser,
    @Param('type') type: string,
    @Query('format') format: string,
    @Res() res: Response,
  ) {
    this.assertReportPermission(user, type);
    const rows = await this.service.getReportData(user.companyId, type);
    const worksheet = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Message: 'No records available' }]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, type.toUpperCase().slice(0, 30));

    if (format === 'xlsx') {
      const buf = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="nexushrms-${type}-report.xlsx"`);
      return res.send(buf);
    }

    const csv = XLSX.utils.sheet_to_csv(worksheet);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="nexushrms-${type}-report.csv"`);
    return res.send(csv);
  }
}

@Module({
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
