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
import { TrainingMode, TrainingStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { buildOwnedRecordScopeWhere } from '../../common/helpers/rbac-scope.helper';
import { CurrentUser, RequireAnyPermission, RequirePermissions } from '../../common/decorators/auth.decorators';
import { AuthUser } from '../../common/types/auth-user.interface';

@Injectable()
export class LearningService {
  constructor(private readonly prisma: PrismaService) {}

  listPolicies(companyId: string) {
    return this.prisma.inductionPolicy.findMany({ where: { companyId }, orderBy: { createdAt: 'asc' } });
  }

  createPolicy(companyId: string, data: any) {
    return this.prisma.inductionPolicy.create({
      data: {
        companyId,
        title: data.title,
        category: data.category || 'COMPANY_INTRO',
        summary: data.summary,
        content: data.content,
        version: data.version || '1.0',
        isMandatory: data.isMandatory !== false,
      },
    });
  }

  async acknowledgePolicy(actor: AuthUser, id: string) {
    const policy = await this.prisma.inductionPolicy.findFirst({ where: { id, companyId: actor.companyId } });
    if (!policy) throw new NotFoundException('Policy not found');
    if (policy.acknowledgedByIds.includes(actor.id)) return policy;
    return this.prisma.inductionPolicy.update({
      where: { id },
      data: { acknowledgedByIds: { push: actor.id } },
    });
  }

  listCourses(companyId: string) {
    return this.prisma.course.findMany({
      where: { companyId },
      include: { _count: { select: { enrollments: true, sessions: true } }, assessments: true },
      orderBy: [{ isInduction: 'desc' }, { title: 'asc' }],
    });
  }

  createCourse(companyId: string, data: any) {
    const tags = Array.isArray(data.skillTags)
      ? data.skillTags
      : typeof data.skillTags === 'string'
        ? data.skillTags.split(',').map((s: string) => s.trim()).filter(Boolean)
        : [];
    return this.prisma.course.create({
      data: {
        companyId,
        code: data.code || `CRS-${Date.now().toString().slice(-4)}`,
        title: data.title,
        description: data.description,
        category: data.category || 'TECHNICAL',
        mode: (data.mode as TrainingMode) || 'ONLINE',
        durationHours: Number(data.durationHours || 4),
        provider: data.provider || 'Internal',
        isInduction: Boolean(data.isInduction),
        skillTags: tags,
        materialUrl: data.materialUrl,
      },
    });
  }

  listSessions(companyId: string) {
    return this.prisma.trainingSession.findMany({
      where: { companyId },
      include: { course: { select: { title: true, code: true } }, _count: { select: { enrollments: true } } },
      orderBy: { scheduledAt: 'asc' },
    });
  }

  createSession(companyId: string, data: any) {
    return this.prisma.trainingSession.create({
      data: {
        companyId,
        courseId: data.courseId,
        trainerName: data.trainerName,
        mode: (data.mode as TrainingMode) || 'ONLINE',
        scheduledAt: new Date(data.scheduledAt),
        location: data.location || 'Virtual Classroom',
        capacity: Number(data.capacity || 30),
      },
    });
  }

  listEnrollments(actor: AuthUser) {
    return this.prisma.employeeTraining.findMany({
      where: buildOwnedRecordScopeWhere(actor, 'learning.team.view'),
      include: {
        course: true,
        employee: { select: { id: true, firstName: true, lastName: true, employeeCode: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  enroll(actor: AuthUser, data: any) {
    const employeeId = data.employeeId || actor.employeeId;
    return this.prisma.employeeTraining.upsert({
      where: { employeeId_courseId: { employeeId, courseId: data.courseId } },
      update: {},
      create: {
        companyId: actor.companyId,
        employeeId,
        courseId: data.courseId,
        sessionId: data.sessionId || null,
        status: 'ASSIGNED',
        dueDate: data.dueDate ? new Date(data.dueDate) : new Date(Date.now() + 30 * 86400000),
      },
    });
  }

  async updateEnrollment(actor: AuthUser, id: string, data: any) {
    const rec = await this.prisma.employeeTraining.findFirst({ where: { id, companyId: actor.companyId } });
    if (!rec) throw new NotFoundException('Enrollment not found');
    const progress = data.progressPercent !== undefined ? Number(data.progressPercent) : rec.progressPercent;
    const isDone = progress >= 100 || data.status === 'COMPLETED';
    const certificateCode = isDone ? rec.certificateCode || `CERT-${new Date().getFullYear()}-${id.slice(0, 6).toUpperCase()}` : rec.certificateCode;

    return this.prisma.employeeTraining.update({
      where: { id },
      data: {
        progressPercent: isDone ? 100 : progress,
        status: (isDone ? 'COMPLETED' : progress > 0 ? 'IN_PROGRESS' : rec.status) as TrainingStatus,
        attendanceMarked: data.attendanceMarked ?? rec.attendanceMarked,
        assessmentScore: data.assessmentScore !== undefined ? Number(data.assessmentScore) : rec.assessmentScore,
        feedback: data.feedback ?? rec.feedback,
        certificateCode,
        completedAt: isDone ? new Date() : rec.completedAt,
      },
    });
  }

  listSkills(companyId: string) {
    return this.prisma.skill.findMany({ where: { companyId }, orderBy: { name: 'asc' } });
  }

  listSkillMatrix(companyId: string) {
    return this.prisma.employeeSkill.findMany({
      where: { companyId },
      include: {
        employee: { select: { id: true, firstName: true, lastName: true, employeeCode: true, department: { select: { name: true } } } },
        skill: true,
      },
      orderBy: [{ employee: { employeeCode: 'asc' } }],
    });
  }

  async upsertEmployeeSkill(actor: AuthUser, data: any) {
    const employeeId = data.employeeId || actor.employeeId;
    return this.prisma.employeeSkill.upsert({
      where: { employeeId_skillId: { employeeId, skillId: data.skillId } },
      update: {
        currentLevel: Number(data.currentLevel || 1),
        requiredLevel: Number(data.requiredLevel || 3),
        certified: Boolean(data.certified),
        lastAssessedAt: new Date(),
      },
      create: {
        companyId: actor.companyId,
        employeeId,
        skillId: data.skillId,
        currentLevel: Number(data.currentLevel || 1),
        requiredLevel: Number(data.requiredLevel || 3),
        certified: Boolean(data.certified),
      },
    });
  }

  async getRecommendations(actor: AuthUser) {
    const courses = await this.prisma.course.findMany({ where: { companyId: actor.companyId } });
    const skills = actor.employeeId
      ? await this.prisma.employeeSkill.findMany({
          where: { employeeId: actor.employeeId },
          include: { skill: true },
        })
      : await this.prisma.employeeSkill.findMany({
          where: { companyId: actor.companyId },
          include: { skill: true },
        });

    const gaps = skills.filter((s) => s.currentLevel < s.requiredLevel);
    const gapNames = new Set(gaps.map((g) => g.skill.name.toLowerCase()));

    return courses
      .map((c) => {
        const matchedGaps = c.skillTags.filter((t) => gapNames.has(t.toLowerCase()));
        return {
          course: c,
          matchedSkillGaps: matchedGaps,
          confidenceScore: matchedGaps.length > 0 ? Math.min(96, 65 + matchedGaps.length * 15) : c.isInduction ? 90 : 45,
          rationale:
            matchedGaps.length > 0
              ? `Advisory match: Closes identified skill gap(s) in ${matchedGaps.join(', ')}.`
              : c.isInduction
                ? 'Mandatory company induction module.'
                : 'General upskilling recommendation based on catalog.',
        };
      })
      .sort((a, b) => b.confidenceScore - a.confidenceScore)
      .slice(0, 6);
  }
}

@ApiTags('Induction & Learning')
@ApiBearerAuth()
@Controller('learning')
export class LearningController {
  constructor(private readonly service: LearningService) {}

  @Get('policies')
  @RequireAnyPermission('learning.self.view', 'learning.courses.manage')
  listPolicies(@CurrentUser() user: AuthUser) { return this.service.listPolicies(user.companyId); }

  @Post('policies')
  @RequirePermissions('learning.courses.manage')
  createPolicy(@CurrentUser() user: AuthUser, @Body() body: any) { return this.service.createPolicy(user.companyId, body); }

  @Post('policies/:id/acknowledge')
  @RequirePermissions('learning.self.view')
  acknowledgePolicy(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.acknowledgePolicy(user, id);
  }

  @Get('courses')
  @RequireAnyPermission('learning.self.view', 'learning.courses.manage')
  listCourses(@CurrentUser() user: AuthUser) { return this.service.listCourses(user.companyId); }

  @Post('courses')
  @RequirePermissions('learning.courses.manage')
  createCourse(@CurrentUser() user: AuthUser, @Body() body: any) { return this.service.createCourse(user.companyId, body); }

  @Get('sessions')
  @RequireAnyPermission('learning.self.view', 'learning.courses.manage')
  listSessions(@CurrentUser() user: AuthUser) { return this.service.listSessions(user.companyId); }

  @Post('sessions')
  @RequirePermissions('learning.courses.manage')
  createSession(@CurrentUser() user: AuthUser, @Body() body: any) { return this.service.createSession(user.companyId, body); }

  @Get('enrollments')
  @RequireAnyPermission('learning.self.view', 'learning.team.view')
  listEnrollments(@CurrentUser() user: AuthUser) { return this.service.listEnrollments(user); }

  @Post('enrollments')
  @RequireAnyPermission('learning.self.view', 'learning.courses.manage')
  enroll(@CurrentUser() user: AuthUser, @Body() body: any) { return this.service.enroll(user, body); }

  @Patch('enrollments/:id')
  @RequireAnyPermission('learning.self.view', 'learning.courses.manage')
  updateEnrollment(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.service.updateEnrollment(user, id, body);
  }

  @Get('skills')
  @RequireAnyPermission('learning.self.view', 'learning.team.view')
  listSkills(@CurrentUser() user: AuthUser) { return this.service.listSkills(user.companyId); }

  @Get('skill-matrix')
  @RequirePermissions('learning.team.view')
  listSkillMatrix(@CurrentUser() user: AuthUser) { return this.service.listSkillMatrix(user.companyId); }

  @Post('employee-skills')
  @RequireAnyPermission('learning.self.view', 'learning.courses.manage')
  upsertEmployeeSkill(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.service.upsertEmployeeSkill(user, body);
  }

  @Get('recommendations')
  @RequirePermissions('learning.self.view')
  recommendations(@CurrentUser() user: AuthUser) { return this.service.getRecommendations(user); }
}

@Module({
  controllers: [LearningController],
  providers: [LearningService],
  exports: [LearningService],
})
export class LearningModule {}
