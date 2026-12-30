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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  ApplicationStage,
  InterviewRecommendation,
  InterviewRound,
  InterviewStatus,
  OfferStatus,
  RequisitionStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { StorageService } from '../storage/storage.service';
import { RoleCode } from '../../common/constants/rbac.constants';
import { assertNotSelfApproval, hasPerm } from '../../common/helpers/rbac-scope.helper';
import { CurrentUser, RequireAnyPermission, RequirePermissions } from '../../common/decorators/auth.decorators';
import { AuthUser } from '../../common/types/auth-user.interface';

export function computeResumeMatch(
  requiredSkills: string[],
  candidateSkills: string[],
  minExp: number,
  candidateExp: number,
  resumeText = '',
) {
  const haystack = `${candidateSkills.join(' ')} ${resumeText}`.toLowerCase();
  const normalizedReq = requiredSkills.map((s) => s.trim()).filter(Boolean);
  const matched: string[] = [];
  const missing: string[] = [];

  for (const skill of normalizedReq) {
    if (haystack.includes(skill.toLowerCase())) matched.push(skill);
    else missing.push(skill);
  }

  const skillRatio = normalizedReq.length > 0 ? matched.length / normalizedReq.length : 0.7;
  const expScore = candidateExp >= minExp ? 1 : Math.max(0.3, candidateExp / Math.max(1, minExp));
  const score = Math.min(99, Math.max(15, Math.round(skillRatio * 75 + expScore * 25)));

  const summary =
    `Advisory match: ${score}/100 (${matched.length}/${normalizedReq.length || 0} required skills matched, ` +
    `${candidateExp} yrs exp vs ${minExp} yrs target). ` +
    `${missing.length ? `Consider probing: ${missing.join(', ')}. ` : 'Strong core skill coverage. '}` +
    `Note: Human reviewer must make final shortlisting/hiring decisions.`;

  return { score, matched, missing, summary };
}

@Injectable()
export class RecruitmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  listRequisitions(companyId: string, status?: string) {
    return this.prisma.jobRequisition.findMany({
      where: {
        companyId,
        ...(status ? { status: status as RequisitionStatus } : {}),
      },
      include: {
        department: { select: { id: true, name: true } },
        branch: { select: { id: true, name: true } },
        designation: { select: { id: true, title: true } },
        requestedBy: { select: { id: true, firstName: true, lastName: true } },
        _count: { select: { applications: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  listInternalJobs(companyId: string) {
    return this.prisma.jobRequisition.findMany({
      where: { companyId, status: { in: ['OPEN', 'APPROVED'] }, isInternalOpen: true },
      include: {
        department: { select: { id: true, name: true } },
        branch: { select: { id: true, name: true, city: true } },
        designation: { select: { id: true, title: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createRequisition(actor: AuthUser, data: any) {
    let requestedById = actor.employeeId;
    if (!requestedById) {
      const anyEmp = await this.prisma.employee.findFirst({ where: { companyId: actor.companyId } });
      if (!anyEmp) throw new BadRequestException('No employee record found to attribute requisition');
      requestedById = anyEmp.id;
    }

    const count = await this.prisma.jobRequisition.count({ where: { companyId: actor.companyId } });
    const code = `REQ-${new Date().getFullYear()}-${String(count + 1).padStart(3, '0')}`;
    const skills = Array.isArray(data.requiredSkills)
      ? data.requiredSkills
      : typeof data.requiredSkills === 'string'
        ? data.requiredSkills.split(',').map((s: string) => s.trim()).filter(Boolean)
        : [];

    const req = await this.prisma.jobRequisition.create({
      data: {
        companyId: actor.companyId,
        code,
        title: data.title,
        departmentId: data.departmentId,
        branchId: data.branchId || null,
        designationId: data.designationId || null,
        requestedById,
        openings: Number(data.openings || 1),
        employmentType: data.employmentType || 'FULL_TIME',
        minExperience: Number(data.minExperience || 0),
        maxExperience: Number(data.maxExperience || 10),
        minSalary: data.minSalary ? Number(data.minSalary) : null,
        maxSalary: data.maxSalary ? Number(data.maxSalary) : null,
        location: data.location || 'Bengaluru',
        description: data.description || 'Role description',
        requiredSkills: skills,
        isInternalOpen: data.isInternalOpen !== false,
        status: 'PENDING_DEPT_HEAD',
        targetJoinDate: data.targetJoinDate ? new Date(data.targetJoinDate) : null,
      },
      include: { department: { select: { name: true } } },
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      userEmail: actor.email,
      action: 'CREATE',
      entity: 'JobRequisition',
      entityId: req.id,
      changes: { code, title: req.title },
    });
    return req;
  }

  async approveRequisition(actor: AuthUser, id: string, action: 'APPROVE' | 'REJECT', reason?: string) {
    const req = await this.prisma.jobRequisition.findFirst({ where: { id, companyId: actor.companyId } });
    if (!req) throw new NotFoundException('Job requisition not found');
    assertNotSelfApproval(actor, req.requestedById, null, 'job requisition');

    if (action === 'REJECT') {
      return this.prisma.jobRequisition.update({
        where: { id },
        data: { status: 'REJECTED', rejectionReason: reason || 'Rejected during approval workflow' },
      });
    }

    let nextStatus: RequisitionStatus = req.status;
    const patch: Record<string, any> = {};

    if (req.status === 'PENDING_DEPT_HEAD' || req.status === 'DRAFT') {
      nextStatus =
        actor.roles.includes(RoleCode.HR_ADMIN) || actor.roles.includes(RoleCode.SUPER_ADMIN)
          ? 'OPEN'
          : 'PENDING_HR';
      patch.deptApprovedAt = new Date();
      patch.deptApprovedBy = actor.fullName;
      if (nextStatus === 'OPEN') {
        patch.hrApprovedAt = new Date();
        patch.hrApprovedBy = actor.fullName;
      }
    } else if (req.status === 'PENDING_HR' || req.status === 'APPROVED') {
      nextStatus = 'OPEN';
      patch.hrApprovedAt = new Date();
      patch.hrApprovedBy = actor.fullName;
    }

    const updated = await this.prisma.jobRequisition.update({
      where: { id },
      data: { ...patch, status: nextStatus },
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      userEmail: actor.email,
      action: 'APPROVE',
      entity: 'JobRequisition',
      entityId: id,
      changes: { from: req.status, to: nextStatus },
    });
    return updated;
  }

  listCandidates(companyId: string, search?: string) {
    return this.prisma.candidate.findMany({
      where: {
        companyId,
        ...(search
          ? {
              OR: [
                { fullName: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
                { currentTitle: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        applications: {
          include: { requisition: { select: { id: true, code: true, title: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createCandidate(actor: AuthUser, data: any) {
    const skills = Array.isArray(data.skills)
      ? data.skills
      : typeof data.skills === 'string'
        ? data.skills.split(',').map((s: string) => s.trim()).filter(Boolean)
        : [];

    const candidate = await this.prisma.candidate.create({
      data: {
        companyId: actor.companyId,
        fullName: data.fullName,
        email: data.email.toLowerCase().trim(),
        phone: data.phone,
        currentCompany: data.currentCompany,
        currentTitle: data.currentTitle,
        totalExperience: Number(data.totalExperience || 0),
        currentCtc: data.currentCtc ? Number(data.currentCtc) : null,
        expectedCtc: data.expectedCtc ? Number(data.expectedCtc) : null,
        noticePeriodDays: data.noticePeriodDays ? Number(data.noticePeriodDays) : null,
        source: data.source || 'PORTAL',
        skills,
        resumeText: data.resumeText || '',
        linkedinUrl: data.linkedinUrl,
        location: data.location,
      },
    });

    if (data.requisitionId) {
      await this.createApplication(actor, candidate.id, data.requisitionId);
    }

    return candidate;
  }

  async uploadResume(actor: AuthUser, candidateId: string, file: Express.Multer.File) {
    const candidate = await this.prisma.candidate.findFirst({
      where: { id: candidateId, companyId: actor.companyId },
    });
    if (!candidate) throw new NotFoundException('Candidate not found');
    const uploaded = await this.storage.uploadFile(actor.companyId, 'resumes', file);
    return this.prisma.candidate.update({
      where: { id: candidateId },
      data: {
        resumeKey: uploaded.key,
        resumeFileName: uploaded.fileName,
      },
    });
  }

  async createApplication(actor: AuthUser, candidateId: string, requisitionId: string) {
    const req = await this.prisma.jobRequisition.findFirst({
      where: { id: requisitionId, companyId: actor.companyId },
    });
    const cand = await this.prisma.candidate.findFirst({
      where: { id: candidateId, companyId: actor.companyId },
    });
    if (!req || !cand) throw new NotFoundException('Requisition or candidate not found');

    const match = computeResumeMatch(
      req.requiredSkills,
      cand.skills,
      req.minExperience,
      Number(cand.totalExperience),
      cand.resumeText || '',
    );

    return this.prisma.application.upsert({
      where: { requisitionId_candidateId: { requisitionId, candidateId } },
      update: {},
      create: {
        companyId: actor.companyId,
        requisitionId,
        candidateId,
        stage: 'APPLIED',
        aiMatchScore: match.score,
        aiMatchSummary: match.summary,
        aiMatchedSkills: match.matched,
        aiMissingSkills: match.missing,
        aiScreenedAt: new Date(),
      },
    });
  }

  listApplications(companyId: string, stage?: string, requisitionId?: string) {
    return this.prisma.application.findMany({
      where: {
        companyId,
        ...(stage ? { stage: stage as ApplicationStage } : {}),
        ...(requisitionId ? { requisitionId } : {}),
      },
      include: {
        candidate: true,
        requisition: {
          select: { id: true, code: true, title: true, department: { select: { name: true } }, requiredSkills: true },
        },
        interviews: {
          include: {
            interviewer: { select: { id: true, fullName: true } },
            feedback: true,
          },
        },
        offer: true,
      },
      orderBy: [{ aiMatchScore: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async runAiScreen(actor: AuthUser, applicationId: string) {
    const app = await this.prisma.application.findFirst({
      where: { id: applicationId, companyId: actor.companyId },
      include: { candidate: true, requisition: true },
    });
    if (!app) throw new NotFoundException('Application not found');

    const match = computeResumeMatch(
      app.requisition.requiredSkills,
      app.candidate.skills,
      app.requisition.minExperience,
      Number(app.candidate.totalExperience),
      app.candidate.resumeText || '',
    );

    return this.prisma.application.update({
      where: { id: applicationId },
      data: {
        aiMatchScore: match.score,
        aiMatchSummary: match.summary,
        aiMatchedSkills: match.matched,
        aiMissingSkills: match.missing,
        aiScreenedAt: new Date(),
        stage: app.stage === 'APPLIED' ? 'SCREENED' : app.stage,
      },
    });
  }

  async updateApplicationStage(actor: AuthUser, id: string, stage: ApplicationStage, notes?: string) {
    const app = await this.prisma.application.findFirst({ where: { id, companyId: actor.companyId } });
    if (!app) throw new NotFoundException('Application not found');

    const updated = await this.prisma.application.update({
      where: { id },
      data: {
        stage,
        ...(stage === 'REJECTED' ? { rejectedReason: notes } : { screeningNotes: notes }),
      },
    });
    await this.audit.log({
      companyId: actor.companyId, userId: actor.id, userEmail: actor.email,
      action: 'STAGE_CHANGE', entity: 'Application', entityId: id,
      changes: { from: app.stage, to: stage },
    });
    return updated;
  }

  listInterviews(actor: AuthUser) {
    const onlyMine = !hasPerm(actor, 'recruitment.candidates.manage') && !actor.roles.includes(RoleCode.SUPER_ADMIN);

    return this.prisma.interview.findMany({
      where: {
        companyId: actor.companyId,
        ...(onlyMine ? { interviewerId: actor.id } : {}),
      },
      include: {
        interviewer: { select: { id: true, fullName: true, email: true } },
        feedback: true,
        application: {
          include: {
            candidate: { select: { id: true, fullName: true, email: true, skills: true, totalExperience: true } },
            requisition: { select: { id: true, code: true, title: true } },
          },
        },
      },
      orderBy: { scheduledAt: 'asc' },
    });
  }

  async scheduleInterview(actor: AuthUser, data: any) {
    const app = await this.prisma.application.findFirst({
      where: { id: data.applicationId, companyId: actor.companyId },
      include: { candidate: true },
    });
    if (!app) throw new NotFoundException('Application not found');

    const interview = await this.prisma.interview.create({
      data: {
        companyId: actor.companyId,
        applicationId: data.applicationId,
        interviewerId: data.interviewerId || actor.id,
        round: (data.round as InterviewRound) || 'TECHNICAL',
        scheduledAt: new Date(data.scheduledAt),
        durationMins: Number(data.durationMins || 45),
        meetingLink: data.meetingLink || 'https://meet.nexushrms.in/interview',
        location: data.location || 'Virtual',
        status: 'SCHEDULED',
        notes: data.notes,
      },
      include: { interviewer: { select: { id: true, fullName: true } } },
    });

    await this.prisma.application.update({
      where: { id: app.id },
      data: { stage: 'INTERVIEWING' },
    });

    await this.prisma.notification.create({
      data: {
        companyId: actor.companyId,
        userId: interview.interviewerId,
        type: 'INTERVIEW',
        title: `Interview Scheduled: ${app.candidate.fullName}`,
        message: `${interview.round} round scheduled for ${new Date(interview.scheduledAt).toLocaleString('en-IN')}.`,
        link: '/recruitment',
      },
    });

    return interview;
  }

  async submitInterviewFeedback(actor: AuthUser, interviewId: string, data: any) {
    const interview = await this.prisma.interview.findFirst({
      where: { id: interviewId, companyId: actor.companyId },
    });
    if (!interview) throw new NotFoundException('Interview not found');

    const tech = Number(data.technicalScore || 3);
    const comm = Number(data.communicationScore || 3);
    const cult = Number(data.cultureFitScore || 3);
    const overall = Number(((tech + comm + cult) / 3).toFixed(2));

    const feedback = await this.prisma.interviewFeedback.create({
      data: {
        interviewId,
        submittedById: actor.id,
        technicalScore: tech,
        communicationScore: comm,
        cultureFitScore: cult,
        overallScore: overall,
        strengths: data.strengths,
        concerns: data.concerns,
        comments: data.comments,
        recommendation: (data.recommendation as InterviewRecommendation) || 'HIRE',
      },
    });

    await this.prisma.interview.update({
      where: { id: interviewId },
      data: { status: 'COMPLETED' as InterviewStatus },
    });

    return feedback;
  }

  listOffers(companyId: string) {
    return this.prisma.offer.findMany({
      where: { companyId },
      include: {
        application: {
          include: {
            candidate: true,
            requisition: { include: { department: { select: { name: true } } } },
          },
        },
        onboardingRecord: { select: { id: true, status: true, progressPercent: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createOffer(actor: AuthUser, data: any) {
    const app = await this.prisma.application.findFirst({
      where: { id: data.applicationId, companyId: actor.companyId },
      include: { candidate: true, requisition: { include: { department: true } } },
    });
    if (!app) throw new NotFoundException('Application not found');

    const count = await this.prisma.offer.count({ where: { companyId: actor.companyId } });
    const offerCode = `OFR-${new Date().getFullYear()}-${String(count + 1).padStart(3, '0')}`;
    const offeredCtc = Number(data.offeredCtc);
    const fixedCtc = Number(data.fixedCtc || Math.round(offeredCtc * 0.88));
    const variableCtc = Number(data.variableCtc || offeredCtc - fixedCtc);
    const joinDate = new Date(data.joiningDate || Date.now() + 30 * 86400000);
    const expiryDate = new Date(data.expiryDate || Date.now() + 10 * 86400000);

    const letterContent = `Dear ${app.candidate.fullName},\n\nWe are pleased to offer you the position of ${data.designationText || app.requisition.title} in the ${app.requisition.department.name} department.\n\nAnnual CTC: INR ${offeredCtc.toLocaleString('en-IN')}\n- Fixed Component: INR ${fixedCtc.toLocaleString('en-IN')}\n- Variable Component: INR ${variableCtc.toLocaleString('en-IN')}\n\nTarget Joining Date: ${joinDate.toDateString()}\nOffer Valid Until: ${expiryDate.toDateString()}\n\nWarm regards,\nPeople Operations Team`;

    const offer = await this.prisma.offer.create({
      data: {
        companyId: actor.companyId,
        applicationId: app.id,
        offerCode,
        offeredCtc,
        fixedCtc,
        variableCtc,
        joiningBonus: Number(data.joiningBonus || 0),
        designationText: data.designationText || app.requisition.title,
        joiningDate: joinDate,
        expiryDate,
        negotiationNotes: data.negotiationNotes,
        letterContent,
        status: 'SENT',
      },
    });

    await this.prisma.application.update({
      where: { id: app.id },
      data: { stage: 'OFFER_SENT' },
    });

    return offer;
  }

  /**
   * Connected Lifecycle Trigger: Accepting an Offer automatically creates an
   * OnboardingRecord, default cross-team checklist tasks, and an IT AssetRequest.
   */
  async updateOfferStatus(actor: AuthUser, offerId: string, status: OfferStatus) {
    const offer = await this.prisma.offer.findFirst({
      where: { id: offerId, companyId: actor.companyId },
      include: {
        application: {
          include: {
            candidate: true,
            requisition: true,
          },
        },
      },
    });
    if (!offer) throw new NotFoundException('Offer not found');

    const updated = await this.prisma.offer.update({
      where: { id: offerId },
      data: {
        status,
        ...(status === 'ACCEPTED' ? { acceptedAt: new Date() } : {}),
      },
    });

    if (status === 'ACCEPTED') {
      await this.prisma.application.update({
        where: { id: offer.applicationId },
        data: { stage: 'OFFER_ACCEPTED' },
      });

      const existingOnboarding = await this.prisma.onboardingRecord.findUnique({
        where: { offerId: offer.id },
      });

      if (!existingOnboarding) {
        const cand = offer.application.candidate;
        const req = offer.application.requisition;
        await this.prisma.onboardingRecord.create({
          data: {
            companyId: actor.companyId,
            offerId: offer.id,
            candidateName: cand.fullName,
            candidateEmail: cand.email,
            phone: cand.phone,
            targetJoinDate: offer.joiningDate,
            departmentId: req.departmentId,
            designationId: req.designationId,
            branchId: req.branchId,
            offeredCtc: offer.offeredCtc,
            status: 'IN_PROGRESS',
            progressPercent: 10,
            tasks: {
              create: [
                { title: 'Collect Aadhaar, PAN & Address Proof', category: 'DOCUMENTS', ownerRole: 'EMPLOYEE', sortOrder: 1 },
                { title: 'Verify Degree Certificates & Previous Employment', category: 'VERIFICATION', ownerRole: 'HR_ADMIN', sortOrder: 2 },
                { title: 'Provision Work Email, SSO & GitHub/Slack Access', category: 'IT_SETUP', ownerRole: 'IT_TEAM', sortOrder: 3 },
                { title: 'Allocate Laptop, Monitor & Office Access Card', category: 'IT_SETUP', ownerRole: 'IT_TEAM', sortOrder: 4 },
                { title: 'Assign Reporting Manager, Shift & Salary Structure', category: 'HR_SETUP', ownerRole: 'HR_ADMIN', sortOrder: 5 },
                { title: 'Complete Induction & Data Security Policies', category: 'INDUCTION', ownerRole: 'EMPLOYEE', sortOrder: 6 },
              ],
            },
            verifications: {
              create: [
                { verificationType: 'IDENTITY', institutionOrOrg: 'UIDAI / Income Tax Dept', status: 'PENDING' },
                { verificationType: 'EDUCATION', institutionOrOrg: 'Highest Qualification University', status: 'PENDING' },
                { verificationType: 'PREVIOUS_EMPLOYMENT', institutionOrOrg: cand.currentCompany || 'Previous Employer', status: 'PENDING' },
              ],
            },
          },
        });

        await this.prisma.assetRequest.create({
          data: {
            companyId: actor.companyId,
            requestedFor: cand.fullName,
            category: 'LAPTOP',
            description: `New hire IT provisioning for ${cand.fullName} (${offer.designationText}) joining ${offer.joiningDate.toISOString().slice(0, 10)}.`,
            status: 'PENDING',
          },
        });
      }
    }

    await this.audit.log({
      companyId: actor.companyId, userId: actor.id, userEmail: actor.email,
      action: 'OFFER_STATUS', entity: 'Offer', entityId: offerId,
      changes: { status, autoCreatedOnboarding: status === 'ACCEPTED' },
    });

    return updated;
  }
}

@ApiTags('Recruitment')
@ApiBearerAuth()
@Controller('recruitment')
export class RecruitmentController {
  constructor(private readonly service: RecruitmentService) {}

  @Get('requisitions')
  @RequirePermissions('recruitment.requisitions.view')
  listRequisitions(@CurrentUser() user: AuthUser, @Query('status') status?: string) {
    return this.service.listRequisitions(user.companyId, status);
  }

  @Get('internal-jobs')
  @RequirePermissions('recruitment.internal_jobs.view')
  listInternalJobs(@CurrentUser() user: AuthUser) {
    return this.service.listInternalJobs(user.companyId);
  }

  @Post('requisitions')
  @RequirePermissions('recruitment.requisitions.create')
  createRequisition(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.service.createRequisition(user, body);
  }

  @Post('requisitions/:id/approve')
  @RequirePermissions('recruitment.requisitions.approve')
  approveRequisition(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { action: 'APPROVE' | 'REJECT'; reason?: string },
  ) {
    return this.service.approveRequisition(user, id, body.action || 'APPROVE', body.reason);
  }

  @Get('candidates')
  @RequirePermissions('recruitment.candidates.view')
  listCandidates(@CurrentUser() user: AuthUser, @Query('search') search?: string) {
    return this.service.listCandidates(user.companyId, search);
  }

  @Post('candidates')
  @RequirePermissions('recruitment.candidates.manage')
  createCandidate(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.service.createCandidate(user, body);
  }

  @Post('candidates/:id/upload-resume')
  @RequirePermissions('recruitment.candidates.manage')
  @UseInterceptors(FileInterceptor('file'))
  uploadResume(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.service.uploadResume(user, id, file);
  }

  @Get('applications')
  @RequirePermissions('recruitment.candidates.view')
  listApplications(
    @CurrentUser() user: AuthUser,
    @Query('stage') stage?: string,
    @Query('requisitionId') requisitionId?: string,
  ) {
    return this.service.listApplications(user.companyId, stage, requisitionId);
  }

  @Post('applications')
  @RequirePermissions('recruitment.candidates.manage')
  createApplication(
    @CurrentUser() user: AuthUser,
    @Body() body: { candidateId: string; requisitionId: string },
  ) {
    return this.service.createApplication(user, body.candidateId, body.requisitionId);
  }

  @Post('applications/:id/ai-screen')
  @RequirePermissions('recruitment.candidates.manage')
  runAiScreen(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.runAiScreen(user, id);
  }

  @Patch('applications/:id/stage')
  @RequirePermissions('recruitment.candidates.manage')
  updateStage(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { stage: ApplicationStage; notes?: string },
  ) {
    return this.service.updateApplicationStage(user, id, body.stage, body.notes);
  }

  @Get('interviews')
  @RequirePermissions('recruitment.interviews.view')
  listInterviews(@CurrentUser() user: AuthUser) {
    return this.service.listInterviews(user);
  }

  @Post('interviews')
  @RequirePermissions('recruitment.interviews.schedule')
  scheduleInterview(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.service.scheduleInterview(user, body);
  }

  @Post('interviews/:id/feedback')
  @RequirePermissions('recruitment.interviews.feedback')
  submitFeedback(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.service.submitInterviewFeedback(user, id, body);
  }

  @Get('offers')
  @RequireAnyPermission('recruitment.offers.view', 'recruitment.offers.manage')
  listOffers(@CurrentUser() user: AuthUser) {
    return this.service.listOffers(user.companyId);
  }

  @Post('offers')
  @RequirePermissions('recruitment.offers.manage')
  createOffer(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.service.createOffer(user, body);
  }

  @Patch('offers/:id/status')
  @RequirePermissions('recruitment.offers.manage')
  updateOfferStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { status: OfferStatus },
  ) {
    return this.service.updateOfferStatus(user, id, body.status);
  }
}

@Module({
  controllers: [RecruitmentController],
  providers: [RecruitmentService],
  exports: [RecruitmentService],
})
export class RecruitmentModule {}
