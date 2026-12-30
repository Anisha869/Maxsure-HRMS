import { Body, Controller, Get, Injectable, Module, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { AuthUser } from '../../common/types/auth-user.interface';

@Injectable()
export class OrganizationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  getCompany(companyId: string) {
    return this.prisma.company.findUnique({ where: { id: companyId } });
  }

  async updateCompany(actor: AuthUser, data: any) {
    const allowed = [
      'name', 'legalName', 'industry', 'registrationNumber', 'gstNumber',
      'panNumber', 'email', 'phone', 'website', 'address', 'city', 'state', 'country',
    ];
    const patch: Record<string, unknown> = {};
    for (const k of allowed) if (data[k] !== undefined) patch[k] = data[k];

    const updated = await this.prisma.company.update({ where: { id: actor.companyId }, data: patch });
    await this.audit.log({
      companyId: actor.companyId, userId: actor.id, userEmail: actor.email,
      action: 'UPDATE', entity: 'Company', entityId: actor.companyId, changes: patch,
    });
    return updated;
  }

  listBranches(companyId: string) {
    return this.prisma.branch.findMany({
      where: { companyId },
      include: { _count: { select: { employees: true, departments: true } } },
      orderBy: [{ isHeadOffice: 'desc' }, { name: 'asc' }],
    });
  }

  createBranch(companyId: string, data: any) {
    return this.prisma.branch.create({
      data: {
        companyId,
        name: data.name,
        code: data.code,
        address: data.address,
        city: data.city,
        state: data.state,
        country: data.country || 'India',
        isHeadOffice: Boolean(data.isHeadOffice),
      },
    });
  }

  listDepartments(companyId: string) {
    return this.prisma.department.findMany({
      where: { companyId },
      include: {
        branch: { select: { id: true, name: true } },
        _count: { select: { employees: true, designations: true, requisitions: true } },
      },
      orderBy: { name: 'asc' },
    });
  }

  createDepartment(companyId: string, data: any) {
    return this.prisma.department.create({
      data: {
        companyId,
        name: data.name,
        code: data.code,
        description: data.description,
        branchId: data.branchId || null,
        headId: data.headId || null,
        budgetCtc: data.budgetCtc ? Number(data.budgetCtc) : null,
      },
    });
  }

  async updateDepartment(companyId: string, id: string, data: any) {
    const dept = await this.prisma.department.findFirst({ where: { id, companyId } });
    if (!dept) throw new NotFoundException('Department not found');
    return this.prisma.department.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.headId !== undefined ? { headId: data.headId } : {}),
        ...(data.budgetCtc !== undefined ? { budgetCtc: Number(data.budgetCtc) } : {}),
      },
    });
  }

  listDesignations(companyId: string) {
    return this.prisma.designation.findMany({
      where: { companyId },
      include: { department: { select: { id: true, name: true } }, _count: { select: { employees: true } } },
      orderBy: [{ level: 'desc' }, { title: 'asc' }],
    });
  }

  createDesignation(companyId: string, data: any) {
    return this.prisma.designation.create({
      data: {
        companyId,
        departmentId: data.departmentId || null,
        title: data.title,
        code: data.code,
        level: Number(data.level || 1),
        minCtc: data.minCtc ? Number(data.minCtc) : null,
        maxCtc: data.maxCtc ? Number(data.maxCtc) : null,
      },
    });
  }

  async getOrgChart(companyId: string) {
    const employees = await this.prisma.employee.findMany({
      where: { companyId, status: { in: ['ACTIVE', 'PROBATION', 'ON_NOTICE', 'ON_LEAVE'] } },
      select: {
        id: true,
        employeeCode: true,
        firstName: true,
        lastName: true,
        workEmail: true,
        reportingManagerId: true,
        department: { select: { name: true } },
        designation: { select: { title: true, level: true } },
      },
      orderBy: { employeeCode: 'asc' },
    });

    const nodeMap = new Map<string, any>();
    for (const emp of employees) {
      nodeMap.set(emp.id, {
        id: emp.id,
        employeeCode: emp.employeeCode,
        name: `${emp.firstName} ${emp.lastName}`,
        title: emp.designation?.title || 'Team Member',
        department: emp.department?.name || 'General',
        email: emp.workEmail,
        reportingManagerId: emp.reportingManagerId,
        children: [],
      });
    }

    const roots: any[] = [];
    for (const node of nodeMap.values()) {
      if (node.reportingManagerId && nodeMap.has(node.reportingManagerId)) {
        nodeMap.get(node.reportingManagerId).children.push(node);
      } else {
        roots.push(node);
      }
    }
    return roots;
  }
}

@ApiTags('Organization')
@ApiBearerAuth()
@Controller('organization')
export class OrganizationController {
  constructor(private readonly org: OrganizationService) {}

  @Get('company')
  @RequirePermissions('organization.company.view')
  getCompany(@CurrentUser() user: AuthUser) {
    return this.org.getCompany(user.companyId);
  }

  @Patch('company')
  @RequirePermissions('organization.company.edit')
  updateCompany(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.org.updateCompany(user, body);
  }

  @Get('branches')
  @RequirePermissions('organization.company.view')
  listBranches(@CurrentUser() user: AuthUser) {
    return this.org.listBranches(user.companyId);
  }

  @Post('branches')
  @RequirePermissions('organization.structure.manage')
  createBranch(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.org.createBranch(user.companyId, body);
  }

  @Get('departments')
  @RequirePermissions('organization.company.view')
  listDepartments(@CurrentUser() user: AuthUser) {
    return this.org.listDepartments(user.companyId);
  }

  @Post('departments')
  @RequirePermissions('organization.structure.manage')
  createDepartment(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.org.createDepartment(user.companyId, body);
  }

  @Patch('departments/:id')
  @RequirePermissions('organization.structure.manage')
  updateDepartment(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.org.updateDepartment(user.companyId, id, body);
  }

  @Get('designations')
  @RequirePermissions('organization.company.view')
  listDesignations(@CurrentUser() user: AuthUser) {
    return this.org.listDesignations(user.companyId);
  }

  @Post('designations')
  @RequirePermissions('organization.structure.manage')
  createDesignation(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.org.createDesignation(user.companyId, body);
  }

  @Get('org-chart')
  @RequirePermissions('organization.company.view')
  getOrgChart(@CurrentUser() user: AuthUser) {
    return this.org.getOrgChart(user.companyId);
  }
}

@Module({
  controllers: [OrganizationController],
  providers: [OrganizationService],
  exports: [OrganizationService],
})
export class OrganizationModule {}
