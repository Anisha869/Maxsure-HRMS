import { Body, Controller, Get, Injectable, Module, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TaskPriority, TaskStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { AuthUser } from '../../common/types/auth-user.interface';

@Injectable()
export class EngagementService {
  constructor(private readonly prisma: PrismaService) {}

  // Notifications
  listNotifications(userId: string) {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  }

  markRead(userId: string, id: string) {
    return this.prisma.notification.updateMany({ where: { id, userId }, data: { isRead: true } });
  }

  markAllRead(userId: string) {
    return this.prisma.notification.updateMany({ where: { userId, isRead: false }, data: { isRead: true } });
  }

  // Tasks
  listTasks(companyId: string) {
    return this.prisma.task.findMany({
      where: { companyId },
      include: {
        assignee: { select: { id: true, fullName: true } },
        createdBy: { select: { id: true, fullName: true } },
      },
      orderBy: [{ status: 'asc' }, { dueDate: 'asc' }],
    });
  }

  createTask(actor: AuthUser, data: any) {
    return this.prisma.task.create({
      data: {
        companyId: actor.companyId,
        title: data.title,
        description: data.description,
        module: data.module || 'HR',
        priority: (data.priority as TaskPriority) || 'MEDIUM',
        status: 'TODO',
        assigneeId: data.assigneeId || actor.id,
        createdById: actor.id,
        dueDate: data.dueDate ? new Date(data.dueDate) : new Date(Date.now() + 7 * 86400000),
      },
    });
  }

  updateTask(actor: AuthUser, id: string, data: any) {
    return this.prisma.task.update({
      where: { id },
      data: {
        ...(data.status ? { status: data.status as TaskStatus } : {}),
        ...(data.priority ? { priority: data.priority as TaskPriority } : {}),
        ...(data.status === 'COMPLETED' ? { completedAt: new Date() } : {}),
      },
    });
  }

  // Recognitions (Kudos)
  listRecognitions(companyId: string) {
    return this.prisma.recognition.findMany({
      where: { companyId },
      include: {
        recipient: { select: { id: true, firstName: true, lastName: true, designation: { select: { title: true } } } },
        giver: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createRecognition(actor: AuthUser, data: any) {
    let giverId = actor.employeeId;
    if (!giverId) {
      const first = await this.prisma.employee.findFirst({ where: { companyId: actor.companyId } });
      giverId = first?.id;
    }
    return this.prisma.recognition.create({
      data: {
        companyId: actor.companyId,
        recipientId: data.recipientId,
        giverId: giverId!,
        badge: data.badge || 'STAR_PERFORMER',
        message: data.message,
        points: Number(data.points || 100),
      },
    });
  }

  // Pulse Surveys
  listSurveys(companyId: string) {
    return this.prisma.pulseSurvey.findMany({
      where: { companyId },
      include: { responses: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  createSurvey(companyId: string, data: any) {
    return this.prisma.pulseSurvey.create({
      data: {
        companyId,
        title: data.title,
        question: data.question,
        closesAt: data.closesAt ? new Date(data.closesAt) : new Date(Date.now() + 14 * 86400000),
      },
    });
  }

  respondSurvey(actor: AuthUser, surveyId: string, data: { rating: number; comment?: string; anonymous?: boolean }) {
    return this.prisma.pulseResponse.create({
      data: {
        surveyId,
        employeeId: data.anonymous ? null : actor.employeeId || null,
        rating: Math.min(5, Math.max(1, Number(data.rating))),
        comment: data.comment,
      },
    });
  }

  // Announcements
  listAnnouncements(companyId: string) {
    return this.prisma.announcement.findMany({
      where: { companyId },
      orderBy: [{ isPinned: 'desc' }, { publishedAt: 'desc' }],
    });
  }

  createAnnouncement(actor: AuthUser, data: any) {
    return this.prisma.announcement.create({
      data: {
        companyId: actor.companyId,
        title: data.title,
        content: data.content,
        category: data.category || 'GENERAL',
        isPinned: Boolean(data.isPinned),
        publishedBy: actor.fullName,
      },
    });
  }

  // Calendar
  listCalendar(companyId: string) {
    return this.prisma.calendarEvent.findMany({
      where: { companyId },
      orderBy: { startDate: 'asc' },
    });
  }

  createCalendarEvent(companyId: string, data: any) {
    return this.prisma.calendarEvent.create({
      data: {
        companyId,
        title: data.title,
        description: data.description,
        eventType: data.eventType || 'EVENT',
        startDate: new Date(data.startDate),
        endDate: data.endDate ? new Date(data.endDate) : null,
        location: data.location,
      },
    });
  }

  // Approval Workflows
  listWorkflows(companyId: string) {
    return this.prisma.approvalWorkflow.findMany({ where: { companyId }, orderBy: { module: 'asc' } });
  }

  createWorkflow(companyId: string, data: any) {
    return this.prisma.approvalWorkflow.create({
      data: {
        companyId,
        module: data.module,
        name: data.name,
        stepsJson: data.stepsJson || [{ level: 1, role: 'DEPARTMENT_MANAGER' }, { level: 2, role: 'HR_ADMIN' }],
        isActive: true,
      },
    });
  }
}

@ApiTags('Engagement & System')
@ApiBearerAuth()
@Controller('engagement')
export class EngagementController {
  constructor(private readonly service: EngagementService) {}

  @Get('notifications')
  notifications(@CurrentUser() user: AuthUser) { return this.service.listNotifications(user.id); }

  @Patch('notifications/:id/read')
  markRead(@CurrentUser() user: AuthUser, @Param('id') id: string) { return this.service.markRead(user.id, id); }

  @Patch('notifications/read-all')
  markAllRead(@CurrentUser() user: AuthUser) { return this.service.markAllRead(user.id); }

  @Get('tasks')
  @RequirePermissions('engagement.tasks.manage')
  tasks(@CurrentUser() user: AuthUser) { return this.service.listTasks(user.companyId); }

  @Post('tasks')
  @RequirePermissions('engagement.tasks.manage')
  createTask(@CurrentUser() user: AuthUser, @Body() body: any) { return this.service.createTask(user, body); }

  @Patch('tasks/:id')
  @RequirePermissions('engagement.tasks.manage')
  updateTask(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.service.updateTask(user, id, body);
  }

  @Get('recognitions')
  @RequirePermissions('engagement.self.view')
  recognitions(@CurrentUser() user: AuthUser) { return this.service.listRecognitions(user.companyId); }

  @Post('recognitions')
  @RequirePermissions('engagement.self.view')
  createRecognition(@CurrentUser() user: AuthUser, @Body() body: any) { return this.service.createRecognition(user, body); }

  @Get('surveys')
  @RequirePermissions('engagement.self.view')
  surveys(@CurrentUser() user: AuthUser) { return this.service.listSurveys(user.companyId); }

  @Post('surveys')
  @RequirePermissions('engagement.announcements.manage')
  createSurvey(@CurrentUser() user: AuthUser, @Body() body: any) { return this.service.createSurvey(user.companyId, body); }

  @Post('surveys/:id/respond')
  @RequirePermissions('engagement.self.view')
  respondSurvey(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.service.respondSurvey(user, id, body);
  }

  @Get('announcements')
  @RequirePermissions('engagement.self.view')
  announcements(@CurrentUser() user: AuthUser) { return this.service.listAnnouncements(user.companyId); }

  @Post('announcements')
  @RequirePermissions('engagement.announcements.manage')
  createAnnouncement(@CurrentUser() user: AuthUser, @Body() body: any) { return this.service.createAnnouncement(user, body); }

  @Get('calendar')
  @RequirePermissions('engagement.self.view')
  calendar(@CurrentUser() user: AuthUser) { return this.service.listCalendar(user.companyId); }

  @Post('calendar')
  @RequirePermissions('engagement.announcements.manage')
  createCalendar(@CurrentUser() user: AuthUser, @Body() body: any) { return this.service.createCalendarEvent(user.companyId, body); }

  @Get('workflows')
  @RequirePermissions('engagement.announcements.manage')
  workflows(@CurrentUser() user: AuthUser) { return this.service.listWorkflows(user.companyId); }

  @Post('workflows')
  @RequirePermissions('engagement.announcements.manage')
  createWorkflow(@CurrentUser() user: AuthUser, @Body() body: any) { return this.service.createWorkflow(user.companyId, body); }
}

@Module({
  controllers: [EngagementController],
  providers: [EngagementService],
})
export class EngagementModule {}
