import { Body, Controller, Injectable, Module, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../prisma/prisma.service';
import { CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { AuthUser } from '../../common/types/auth-user.interface';

@Injectable()
export class AiService {
  constructor(private readonly prisma: PrismaService) {}

  async askAssistant(actor: AuthUser, question: string) {
    const q = (question || '').toLowerCase();
    const cid = actor.companyId;

    const [activeEmps, openJobs, pendingLeaves, policies, courses, leaveTypes] = await Promise.all([
      this.prisma.employee.count({ where: { companyId: cid, status: { in: ['ACTIVE', 'PROBATION', 'ON_LEAVE', 'ON_NOTICE'] } } }),
      this.prisma.jobRequisition.count({ where: { companyId: cid, status: { in: ['OPEN', 'APPROVED'] } } }),
      this.prisma.leaveApplication.count({ where: { companyId: cid, status: { in: ['PENDING', 'MANAGER_APPROVED'] } } }),
      this.prisma.inductionPolicy.findMany({ where: { companyId: cid }, select: { title: true, summary: true, category: true } }),
      this.prisma.course.findMany({ where: { companyId: cid }, select: { title: true, category: true, durationHours: true } }),
      this.prisma.leaveType.findMany({ where: { companyId: cid }, select: { name: true, code: true, annualQuota: true, isPaid: true } }),
    ]);

    let answer = '';
    const sources: string[] = [];

    if (q.includes('leave') || q.includes('holiday') || q.includes('pto')) {
      const list = leaveTypes.map((l) => `${l.name} (${l.code}): ${l.annualQuota} days/year (${l.isPaid ? 'Paid' : 'Unpaid/LOP'})`).join('; ');
      answer = `Your organization offers the following leave policies: ${list || 'Standard CL/SL/EL policies'}. There are currently ${pendingLeaves} leave request(s) pending approval. You can apply for leave or view your exact balance under Attendance & Leave.`;
      sources.push('Leave Policies', 'Leave Applications');
    } else if (q.includes('payroll') || q.includes('salary') || q.includes('pf') || q.includes('esi') || q.includes('tds') || q.includes('tax')) {
      const cfg = await this.prisma.statutoryConfig.findFirst({ where: { companyId: cid, isActive: true } });
      answer = `Statutory payroll rules configured for FY ${cfg?.financialYear || '2026-27'}: EPF (${cfg?.epfEmployeeRate ?? 12}% employee / ${cfg?.epfEmployerRate ?? 12}% employer, ceiling INR ${cfg?.epfWageCeiling ?? 15000}), ESI (${cfg?.esiEmployeeRate ?? 0.75}% up to INR ${cfg?.esiGrossCeiling ?? 21000} gross), PT (INR ${cfg?.ptMonthlyAmount ?? 200}/month), and configurable TDS New Regime slabs. Payslips incorporate approved unpaid leave (LOP) and attendance overtime automatically.`;
      sources.push('Statutory Config', 'Payroll Engine');
    } else if (q.includes('hire') || q.includes('recruit') || q.includes('job') || q.includes('open') || q.includes('interview')) {
      answer = `There are currently ${openJobs} open job position(s). All internal employees can browse and apply via the Internal Job Portal. AI resume screening provides explainable skill-match guidance only—human interviewers and hiring managers always make final hiring decisions.`;
      sources.push('Job Requisitions', 'AI Governance Policy');
    } else if (q.includes('policy') || q.includes('security') || q.includes('ethics') || q.includes('posh') || q.includes('induction')) {
      const pList = policies.map((p) => `• ${p.title}: ${p.summary}`).join('\n');
      answer = `Here are the key company induction & compliance policies:\n${pList || 'Please visit Induction & Learning to review policies.'}`;
      sources.push('Induction Policies');
    } else if (q.includes('train') || q.includes('course') || q.includes('learn') || q.includes('skill')) {
      const cList = courses.slice(0, 4).map((c) => `${c.title} (${c.durationHours}h)`).join(', ');
      answer = `Available learning tracks include: ${cList || 'Induction and technical courses'}. Visit Learning & Development to inspect skill gaps and see personalized course suggestions.`;
      sources.push('Learning Catalog');
    } else if (q.includes('headcount') || q.includes('employee') || q.includes('how many')) {
      answer = `Live workforce snapshot: ${activeEmps} active employee(s), ${openJobs} open position(s), and ${pendingLeaves} pending leave approval(s). Open Analytics & Reports for department breakdowns and CSV/Excel exports.`;
      sources.push('Live HR Analytics');
    } else {
      answer = `Hello ${actor.fullName}! I can help you look up live workforce metrics (${activeEmps} active employees, ${openJobs} open roles), leave policies, Indian statutory payroll rules (EPF/ESI/PT/TDS), induction policies, and learning recommendations. Try asking: "What are our leave policies?", "Explain PF/ESI payroll rules", or "Show open positions".`;
      sources.push('HR Knowledge Base');
    }

    return {
      answer,
      sources,
      advisoryNotice: 'AI Assistant provides informational & decision-support guidance only. It does not make hiring, promotion, compensation, or termination decisions.',
      generatedAt: new Date().toISOString(),
    };
  }
}

@ApiTags('AI HR Assistant')
@ApiBearerAuth()
@Controller('ai')
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Post('assistant')
  @RequirePermissions('ai.assistant.use')
  ask(@CurrentUser() user: AuthUser, @Body() body: { question: string }) {
    return this.ai.askAssistant(user, body.question);
  }
}

@Module({
  controllers: [AiController],
  providers: [AiService],
})
export class AiModule {}
