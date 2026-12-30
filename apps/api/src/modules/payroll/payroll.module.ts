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
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PayrollRunStatus } from '@prisma/client';
import { Response } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EncryptionService } from '../../common/services/encryption.service';
import { hasPerm } from '../../common/helpers/rbac-scope.helper';
import { CurrentUser, RequireAnyPermission, RequirePermissions } from '../../common/decorators/auth.decorators';
import { AuthUser } from '../../common/types/auth-user.interface';

export interface StatutoryRuleSet {
  epfEnabled: boolean;
  epfEmployeeRate: number;
  epfEmployerRate: number;
  epfWageCeiling: number;
  epfApplyCeiling: boolean;
  esiEnabled: boolean;
  esiEmployeeRate: number;
  esiEmployerRate: number;
  esiGrossCeiling: number;
  ptEnabled: boolean;
  ptMonthlyAmount: number;
  ptMinGrossThreshold: number;
  tdsEnabled: boolean;
  tdsStandardDeduction: number;
  tdsSlabsJson: Array<{ upTo: number | null; rate: number }>;
  overtimeMultiplier: number;
}

export function calculateAnnualTax(annualGross: number, standardDeduction: number, slabs: Array<{ upTo: number | null; rate: number }>) {
  let taxable = Math.max(0, annualGross - standardDeduction);
  let tax = 0;
  let prev = 0;
  for (const slab of slabs) {
    const cap = slab.upTo ?? Number.POSITIVE_INFINITY;
    if (taxable > prev) {
      const band = Math.min(taxable, cap) - prev;
      tax += (band * slab.rate) / 100;
      prev = cap;
    }
  }
  // 4% Health & Education Cess
  return Math.round(tax * 1.04);
}

export function computeMonthlyPayslip(input: {
  basic: number;
  hra: number;
  allowances: number;
  workingDays: number;
  lopDays: number;
  overtimeHours: number;
  incentives: number;
  pfOptedIn: boolean;
  rules: StatutoryRuleSet;
}) {
  const paidDays = Math.max(0, input.workingDays - input.lopDays);
  const factor = input.workingDays > 0 ? paidDays / input.workingDays : 1;

  const basicEarned = Math.round(input.basic * factor);
  const hraEarned = Math.round(input.hra * factor);
  const allowancesEarned = Math.round(input.allowances * factor);
  const hourlyRate = input.workingDays > 0 ? input.basic / (input.workingDays * 8) : 0;
  const overtimePay = Math.round(input.overtimeHours * hourlyRate * input.rules.overtimeMultiplier);
  const grossEarnings = basicEarned + hraEarned + allowancesEarned + overtimePay + input.incentives;

  // EPF
  let pfEmployee = 0;
  let pfEmployer = 0;
  if (input.rules.epfEnabled && input.pfOptedIn) {
    const pfBase = input.rules.epfApplyCeiling
      ? Math.min(basicEarned, input.rules.epfWageCeiling)
      : basicEarned;
    pfEmployee = Math.round((pfBase * input.rules.epfEmployeeRate) / 100);
    pfEmployer = Math.round((pfBase * input.rules.epfEmployerRate) / 100);
  }

  // ESI
  let esiEmployee = 0;
  let esiEmployer = 0;
  if (input.rules.esiEnabled && grossEarnings <= input.rules.esiGrossCeiling) {
    esiEmployee = Math.round((grossEarnings * input.rules.esiEmployeeRate) / 100);
    esiEmployer = Math.round((grossEarnings * input.rules.esiEmployerRate) / 100);
  }

  // Professional Tax
  const professionalTax =
    input.rules.ptEnabled && grossEarnings >= input.rules.ptMinGrossThreshold
      ? input.rules.ptMonthlyAmount
      : 0;

  // Monthly TDS estimate
  const annualTax = input.rules.tdsEnabled
    ? calculateAnnualTax(grossEarnings * 12, input.rules.tdsStandardDeduction, input.rules.tdsSlabsJson)
    : 0;
  const tds = Math.round(annualTax / 12);

  const totalDeductions = pfEmployee + esiEmployee + professionalTax + tds;
  const netPay = Math.max(0, grossEarnings - totalDeductions);

  return {
    paidDays,
    basic: basicEarned,
    hra: hraEarned,
    allowances: allowancesEarned,
    overtimePay,
    grossEarnings,
    pfEmployee,
    pfEmployer,
    esiEmployee,
    esiEmployer,
    professionalTax,
    tds,
    totalDeductions,
    netPay,
  };
}

@Injectable()
export class PayrollService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly encryption: EncryptionService,
  ) {}

  private defaultSlabs() {
    return [
      { upTo: 400000, rate: 0 },
      { upTo: 800000, rate: 5 },
      { upTo: 1200000, rate: 10 },
      { upTo: 1600000, rate: 15 },
      { upTo: 2000000, rate: 20 },
      { upTo: 2400000, rate: 25 },
      { upTo: null, rate: 30 },
    ];
  }

  async getStatutoryConfig(companyId: string) {
    const existing = await this.prisma.statutoryConfig.findFirst({
      where: { companyId, isActive: true },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) return existing;

    return this.prisma.statutoryConfig.create({
      data: {
        companyId,
        financialYear: '2026-27',
        tdsSlabsJson: this.defaultSlabs(),
      },
    });
  }

  async updateStatutoryConfig(actor: AuthUser, data: any) {
    const cfg = await this.getStatutoryConfig(actor.companyId);
    const updated = await this.prisma.statutoryConfig.update({
      where: { id: cfg.id },
      data: {
        ...(data.epfEnabled !== undefined ? { epfEnabled: Boolean(data.epfEnabled) } : {}),
        ...(data.epfEmployeeRate !== undefined ? { epfEmployeeRate: Number(data.epfEmployeeRate) } : {}),
        ...(data.epfEmployerRate !== undefined ? { epfEmployerRate: Number(data.epfEmployerRate) } : {}),
        ...(data.epfWageCeiling !== undefined ? { epfWageCeiling: Number(data.epfWageCeiling) } : {}),
        ...(data.epfApplyCeiling !== undefined ? { epfApplyCeiling: Boolean(data.epfApplyCeiling) } : {}),
        ...(data.esiEnabled !== undefined ? { esiEnabled: Boolean(data.esiEnabled) } : {}),
        ...(data.esiEmployeeRate !== undefined ? { esiEmployeeRate: Number(data.esiEmployeeRate) } : {}),
        ...(data.esiGrossCeiling !== undefined ? { esiGrossCeiling: Number(data.esiGrossCeiling) } : {}),
        ...(data.ptEnabled !== undefined ? { ptEnabled: Boolean(data.ptEnabled) } : {}),
        ...(data.ptMonthlyAmount !== undefined ? { ptMonthlyAmount: Number(data.ptMonthlyAmount) } : {}),
        ...(data.tdsEnabled !== undefined ? { tdsEnabled: Boolean(data.tdsEnabled) } : {}),
        ...(data.tdsStandardDeduction !== undefined ? { tdsStandardDeduction: Number(data.tdsStandardDeduction) } : {}),
        ...(data.overtimeMultiplier !== undefined ? { overtimeMultiplier: Number(data.overtimeMultiplier) } : {}),
      },
    });

    await this.audit.log({
      companyId: actor.companyId, userId: actor.id, userEmail: actor.email,
      action: 'UPDATE', entity: 'StatutoryConfig', entityId: cfg.id, changes: data,
    });
    return updated;
  }

  listStructures(companyId: string) {
    return this.prisma.salaryStructure.findMany({
      where: { companyId },
      include: {
        employee: {
          select: { id: true, firstName: true, lastName: true, employeeCode: true, department: { select: { name: true } }, designation: { select: { title: true } } },
        },
        components: true,
      },
      orderBy: { employee: { employeeCode: 'asc' } },
    });
  }

  async upsertStructure(actor: AuthUser, data: any) {
    const annualCtc = Number(data.annualCtc);
    const monthlyGross = Math.round(annualCtc / 12);
    const basic = Number(data.basic ?? Math.round(monthlyGross * 0.45));
    const hra = Number(data.hra ?? Math.round(monthlyGross * 0.22));
    const special = Math.max(0, monthlyGross - basic - hra);

    const existing = await this.prisma.salaryStructure.findUnique({ where: { employeeId: data.employeeId } });
    if (existing) {
      await this.prisma.salaryComponent.deleteMany({ where: { salaryStructureId: existing.id } });
    }

    const struct = await this.prisma.salaryStructure.upsert({
      where: { employeeId: data.employeeId },
      update: {
        annualCtc,
        monthlyGross,
        pfOptedIn: data.pfOptedIn !== false,
        esiApplicable: monthlyGross <= 21000,
        taxRegime: data.taxRegime || 'NEW',
        components: {
          create: [
            { name: 'Basic Salary', code: 'BASIC', type: 'EARNING', monthlyAmount: basic, isTaxable: true },
            { name: 'House Rent Allowance', code: 'HRA', type: 'EARNING', monthlyAmount: hra, isTaxable: true },
            { name: 'Special Allowance', code: 'SPECIAL', type: 'EARNING', monthlyAmount: special, isTaxable: true },
          ],
        },
      },
      create: {
        companyId: actor.companyId,
        employeeId: data.employeeId,
        effectiveFrom: new Date(data.effectiveFrom || Date.now()),
        annualCtc,
        monthlyGross,
        pfOptedIn: data.pfOptedIn !== false,
        esiApplicable: monthlyGross <= 21000,
        taxRegime: data.taxRegime || 'NEW',
        components: {
          create: [
            { name: 'Basic Salary', code: 'BASIC', type: 'EARNING', monthlyAmount: basic, isTaxable: true },
            { name: 'House Rent Allowance', code: 'HRA', type: 'EARNING', monthlyAmount: hra, isTaxable: true },
            { name: 'Special Allowance', code: 'SPECIAL', type: 'EARNING', monthlyAmount: special, isTaxable: true },
          ],
        },
      },
      include: { components: true },
    });

    await this.prisma.employee.update({ where: { id: data.employeeId }, data: { annualCtc } });
    return struct;
  }

  listRuns(companyId: string) {
    return this.prisma.payrollRun.findMany({
      where: { companyId },
      include: { _count: { select: { payslips: true } } },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
    });
  }

  /**
   * Connected Lifecycle Integration: Attendance overtime + Approved LOP Leaves -> Monthly Payroll Run
   */
  async processRun(actor: AuthUser, month: number, year: number, workingDays = 22) {
    if (month < 1 || month > 12) throw new BadRequestException('Invalid payroll month');
    const periodStart = new Date(Date.UTC(year, month - 1, 1));
    const periodEnd = new Date(Date.UTC(year, month, 0));

    const cfg = await this.getStatutoryConfig(actor.companyId);
    const rules: StatutoryRuleSet = {
      epfEnabled: cfg.epfEnabled,
      epfEmployeeRate: Number(cfg.epfEmployeeRate),
      epfEmployerRate: Number(cfg.epfEmployerRate),
      epfWageCeiling: Number(cfg.epfWageCeiling),
      epfApplyCeiling: cfg.epfApplyCeiling,
      esiEnabled: cfg.esiEnabled,
      esiEmployeeRate: Number(cfg.esiEmployeeRate),
      esiEmployerRate: Number(cfg.esiEmployerRate),
      esiGrossCeiling: Number(cfg.esiGrossCeiling),
      ptEnabled: cfg.ptEnabled,
      ptMonthlyAmount: Number(cfg.ptMonthlyAmount),
      ptMinGrossThreshold: Number(cfg.ptMinGrossThreshold),
      tdsEnabled: cfg.tdsEnabled,
      tdsStandardDeduction: Number(cfg.tdsStandardDeduction),
      tdsSlabsJson: Array.isArray(cfg.tdsSlabsJson) ? (cfg.tdsSlabsJson as any) : this.defaultSlabs(),
      overtimeMultiplier: Number(cfg.overtimeMultiplier),
    };

    const employees = await this.prisma.employee.findMany({
      where: {
        companyId: actor.companyId,
        status: { in: ['ACTIVE', 'PROBATION', 'ON_NOTICE', 'ON_LEAVE'] },
      },
      include: { salaryStructure: { include: { components: true } } },
    });

    const run = await this.prisma.payrollRun.upsert({
      where: { companyId_month_year: { companyId: actor.companyId, month, year } },
      update: { workingDays, status: 'CALCULATED', processedBy: actor.fullName },
      create: {
        companyId: actor.companyId,
        month,
        year,
        periodStart,
        periodEnd,
        workingDays,
        status: 'CALCULATED',
        processedBy: actor.fullName,
      },
    });

    await this.prisma.payslip.deleteMany({ where: { payrollRunId: run.id } });

    let totalGross = 0;
    let totalDeductions = 0;
    let totalNetPay = 0;
    let totalEmployerPf = 0;

    for (const emp of employees) {
      const monthlyGrossFallback = Math.round(Number(emp.annualCtc || 600000) / 12);
      const comps = emp.salaryStructure?.components || [];
      const basic = Number(comps.find((c) => c.code === 'BASIC')?.monthlyAmount ?? Math.round(monthlyGrossFallback * 0.45));
      const hra = Number(comps.find((c) => c.code === 'HRA')?.monthlyAmount ?? Math.round(monthlyGrossFallback * 0.22));
      const allowances = Number(
        comps
          .filter((c) => c.type === 'EARNING' && c.code !== 'BASIC' && c.code !== 'HRA')
          .reduce((sum, c) => sum + Number(c.monthlyAmount), 0) || Math.max(0, monthlyGrossFallback - basic - hra),
      );

      // Integrate attendance overtime
      const attAgg = await this.prisma.attendance.aggregate({
        where: { employeeId: emp.id, date: { gte: periodStart, lte: periodEnd } },
        _sum: { overtimeHours: true },
      });
      const overtimeHours = Number(attAgg._sum.overtimeHours || 0);

      // Integrate approved unpaid leave (LOP)
      const lopLeaves = await this.prisma.leaveApplication.findMany({
        where: {
          employeeId: emp.id,
          status: 'APPROVED',
          leaveType: { isPaid: false },
          startDate: { lte: periodEnd },
          endDate: { gte: periodStart },
        },
      });
      const lopDays = lopLeaves.reduce((s, l) => s + Number(l.days), 0);

      const calc = computeMonthlyPayslip({
        basic,
        hra,
        allowances,
        workingDays,
        lopDays,
        overtimeHours,
        incentives: 0,
        pfOptedIn: emp.salaryStructure?.pfOptedIn ?? true,
        rules,
      });

      await this.prisma.payslip.create({
        data: {
          companyId: actor.companyId,
          payrollRunId: run.id,
          employeeId: emp.id,
          month,
          year,
          workingDays,
          paidDays: calc.paidDays,
          lopDays,
          overtimeHours,
          overtimePay: calc.overtimePay,
          incentives: 0,
          basic: calc.basic,
          hra: calc.hra,
          allowances: calc.allowances,
          grossEarnings: calc.grossEarnings,
          pfEmployee: calc.pfEmployee,
          pfEmployer: calc.pfEmployer,
          esiEmployee: calc.esiEmployee,
          esiEmployer: calc.esiEmployer,
          professionalTax: calc.professionalTax,
          tds: calc.tds,
          totalDeductions: calc.totalDeductions,
          netPay: calc.netPay,
          earningsJson: [
            { label: 'Basic Salary', amount: calc.basic },
            { label: 'House Rent Allowance (HRA)', amount: calc.hra },
            { label: 'Special & Other Allowances', amount: calc.allowances },
            ...(calc.overtimePay > 0 ? [{ label: 'Overtime Pay', amount: calc.overtimePay }] : []),
          ],
          deductionsJson: [
            { label: 'Provident Fund (EPF)', amount: calc.pfEmployee },
            ...(calc.esiEmployee > 0 ? [{ label: 'ESI', amount: calc.esiEmployee }] : []),
            { label: 'Professional Tax', amount: calc.professionalTax },
            { label: 'Income Tax (TDS)', amount: calc.tds },
          ],
        },
      });

      totalGross += calc.grossEarnings;
      totalDeductions += calc.totalDeductions;
      totalNetPay += calc.netPay;
      totalEmployerPf += calc.pfEmployer;
    }

    const updatedRun = await this.prisma.payrollRun.update({
      where: { id: run.id },
      data: { employeeCount: employees.length, totalGross, totalDeductions, totalNetPay, totalEmployerPf },
    });

    await this.audit.log({
      companyId: actor.companyId, userId: actor.id, userEmail: actor.email,
      action: 'PROCESS_PAYROLL', entity: 'PayrollRun', entityId: run.id,
      changes: { month, year, employeeCount: employees.length, totalNetPay },
    });

    return updatedRun;
  }

  async updateRunStatus(actor: AuthUser, id: string, status: PayrollRunStatus) {
    const run = await this.prisma.payrollRun.findFirst({ where: { id, companyId: actor.companyId } });
    if (!run) throw new NotFoundException('Payroll run not found');

    const updated = await this.prisma.payrollRun.update({
      where: { id },
      data: {
        status,
        ...(status === 'APPROVED' ? { approvedBy: actor.fullName, approvedAt: new Date() } : {}),
        ...(status === 'PAID' ? { paidAt: new Date() } : {}),
      },
    });
    await this.audit.log({
      companyId: actor.companyId, userId: actor.id, userEmail: actor.email,
      action: `PAYROLL_${status}`, entity: 'PayrollRun', entityId: id,
    });
    return updated;
  }

  listPayslips(actor: AuthUser, runId?: string, employeeId?: string) {
    const canViewAll = hasPerm(actor, 'payroll.payslips.view_all');
    return this.prisma.payslip.findMany({
      where: {
        companyId: actor.companyId,
        ...(runId && canViewAll ? { payrollRunId: runId } : {}),
        ...(!canViewAll
          ? { employeeId: actor.employeeId || '__none__' }
          : employeeId
            ? { employeeId }
            : {}),
      },
      include: {
        employee: {
          select: { id: true, firstName: true, lastName: true, employeeCode: true, department: { select: { name: true } }, designation: { select: { title: true } } },
        },
        payrollRun: { select: { status: true, paidAt: true } },
      },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
    });
  }

  async exportBankCsv(companyId: string, runId: string) {
    const run = await this.prisma.payrollRun.findFirst({
      where: { id: runId, companyId },
      include: { payslips: { include: { employee: true } } },
    });
    if (!run) throw new NotFoundException('Payroll run not found');

    const header = 'EmployeeCode,EmployeeName,BankName,AccountNumber,IFSC,NetPayINR,Month,Year';
    const lines = run.payslips.map((p) => {
      const acct = this.encryption.mask(p.employee.bankAccountEnc, 4) || 'NOT_CONFIGURED';
      return [
        p.employee.employeeCode,
        `"${p.employee.firstName} ${p.employee.lastName}"`,
        `"${p.employee.bankName || 'HDFC Bank'}"`,
        acct,
        p.employee.bankIfsc || 'HDFC0000123',
        Number(p.netPay).toFixed(2),
        run.month,
        run.year,
      ].join(',');
    });
    return [header, ...lines].join('\n');
  }
}

@ApiTags('Payroll & Statutory')
@ApiBearerAuth()
@Controller('payroll')
export class PayrollController {
  constructor(private readonly service: PayrollService) {}

  @Get('statutory-config')
  @RequireAnyPermission('payroll.statutory.manage', 'payroll.runs.view')
  getStatutoryConfig(@CurrentUser() user: AuthUser) {
    return this.service.getStatutoryConfig(user.companyId);
  }

  @Patch('statutory-config')
  @RequirePermissions('payroll.statutory.manage')
  updateStatutoryConfig(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.service.updateStatutoryConfig(user, body);
  }

  @Get('structures')
  @RequirePermissions('payroll.structures.view')
  listStructures(@CurrentUser() user: AuthUser) {
    return this.service.listStructures(user.companyId);
  }

  @Post('structures')
  @RequirePermissions('payroll.structures.manage')
  upsertStructure(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.service.upsertStructure(user, body);
  }

  @Get('runs')
  @RequirePermissions('payroll.runs.view')
  listRuns(@CurrentUser() user: AuthUser) {
    return this.service.listRuns(user.companyId);
  }

  @Post('runs/process')
  @RequirePermissions('payroll.runs.process')
  processRun(@CurrentUser() user: AuthUser, @Body() body: { month: number; year: number; workingDays?: number }) {
    return this.service.processRun(user, Number(body.month), Number(body.year), Number(body.workingDays || 22));
  }

  @Patch('runs/:id/status')
  @RequirePermissions('payroll.runs.approve')
  updateRunStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { status: PayrollRunStatus },
  ) {
    return this.service.updateRunStatus(user, id, body.status);
  }

  @Get('payslips')
  @RequireAnyPermission('payroll.payslips.self_view', 'payroll.payslips.view_all')
  listPayslips(
    @CurrentUser() user: AuthUser,
    @Query('runId') runId?: string,
    @Query('employeeId') employeeId?: string,
  ) {
    return this.service.listPayslips(user, runId, employeeId);
  }

  @Get('runs/:id/export-bank')
  @RequirePermissions('payroll.bank.export')
  async exportBank(@CurrentUser() user: AuthUser, @Param('id') id: string, @Res() res: Response) {
    const csv = await this.service.exportBankCsv(user.companyId, id);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="bank-payout-${id.slice(0, 8)}.csv"`);
    res.send(csv);
  }
}

@Module({
  controllers: [PayrollController],
  providers: [PayrollService],
  exports: [PayrollService],
})
export class PayrollModule {}
