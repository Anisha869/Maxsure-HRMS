import {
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
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ApprovalStatus, AssetStatus, EmploymentStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EncryptionService } from '../../common/services/encryption.service';
import { RoleCode } from '../../common/constants/rbac.constants';
import { buildEmployeeScopeWhere, hasPerm } from '../../common/helpers/rbac-scope.helper';
import { CurrentUser, RequireAnyPermission, RequirePermissions } from '../../common/decorators/auth.decorators';
import { AuthUser } from '../../common/types/auth-user.interface';

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly encryption: EncryptionService,
  ) {}

  private canViewSensitive(actor: AuthUser, targetEmployeeId: string) {
    return actor.employeeId === targetEmployeeId || hasPerm(actor, 'employees.sensitive.view');
  }

  private sanitizeEmployee(actor: AuthUser, emp: any) {
    const allowed = this.canViewSensitive(actor, emp.id);
    return {
      ...emp,
      panMasked: allowed ? this.encryption.mask(emp.panEncrypted, 4) : null,
      aadhaarMasked: allowed ? this.encryption.mask(emp.aadhaarEncrypted, 4) : null,
      uanMasked: allowed ? this.encryption.mask(emp.uanEncrypted, 4) : null,
      bankAccountMasked: allowed ? this.encryption.mask(emp.bankAccountEnc, 4) : null,
      annualCtc: allowed ? Number(emp.annualCtc) : undefined,
      panEncrypted: undefined,
      aadhaarEncrypted: undefined,
      uanEncrypted: undefined,
      bankAccountEnc: undefined,
    };
  }

  async findAll(
    actor: AuthUser,
    query: { search?: string; departmentId?: string; status?: string; page?: number; limit?: number },
  ) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 25));
    const scopeWhere = buildEmployeeScopeWhere(actor);
    const where: any = {
      ...scopeWhere,
      ...(query.departmentId ? { departmentId: query.departmentId } : {}),
      ...(query.status ? { status: query.status as EmploymentStatus } : {}),
      ...(query.search
        ? {
            OR: [
              { firstName: { contains: query.search, mode: 'insensitive' } },
              { lastName: { contains: query.search, mode: 'insensitive' } },
              { employeeCode: { contains: query.search, mode: 'insensitive' } },
              { workEmail: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.employee.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              email: true,
              status: true,
              lastLoginAt: true,
              userRoles: { include: { role: { select: { code: true, name: true } } } },
            },
          },
          department: { select: { id: true, name: true } },
          branch: { select: { id: true, name: true, city: true } },
          designation: { select: { id: true, title: true } },
          reportingManager: { select: { id: true, firstName: true, lastName: true, employeeCode: true } },
          _count: { select: { assets: true, documents: true, trainings: true } },
        },
        orderBy: { employeeCode: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.employee.count({ where }),
    ]);

    return {
      items: items.map((e) => this.sanitizeEmployee(actor, e)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(actor: AuthUser, id: string) {
    const scopeWhere = buildEmployeeScopeWhere(actor);
    const emp = await this.prisma.employee.findFirst({
      where: { AND: [{ id }, scopeWhere] },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            status: true,
            lastLoginAt: true,
            userRoles: { include: { role: { select: { code: true, name: true } } } },
          },
        },
        department: true,
        branch: true,
        designation: true,
        shift: true,
        reportingManager: { select: { id: true, firstName: true, lastName: true, employeeCode: true } },
        directReports: { select: { id: true, firstName: true, lastName: true, employeeCode: true, designation: { select: { title: true } } } },
        contacts: true,
        history: { orderBy: { effectiveDate: 'desc' } },
        documents: { orderBy: { createdAt: 'desc' } },
        assets: true,
        skills: { include: { skill: true } },
        leaveBalances: {
          where: { year: new Date().getFullYear() },
          include: { leaveType: true },
        },
        attendanceRecords: {
          orderBy: { date: 'desc' },
          take: 10,
        },
        trainings: {
          include: { course: { select: { title: true, code: true, category: true } } },
          orderBy: { updatedAt: 'desc' },
        },
        performanceReviews: {
          orderBy: { createdAt: 'desc' },
          take: 5,
        },
        resignations: {
          orderBy: { createdAt: 'desc' },
          take: 2,
        },
        salaryStructure: { include: { components: true } },
      },
    });
    if (!emp) throw new NotFoundException('Employee not found');
    const canSeePii = this.canViewSensitive(actor, emp.id);
    const sanitized = this.sanitizeEmployee(actor, emp);
    if (!canSeePii) {
      sanitized.salaryStructure = undefined;
    } else if (actor.employeeId !== emp.id) {
      // Forensic audit log whenever any insider views another employee's sensitive PII/bank/salary
      await this.audit.log({
        companyId: actor.companyId,
        userId: actor.id,
        userEmail: actor.email,
        action: 'VIEW_SENSITIVE_PII',
        entity: 'Employee',
        entityId: emp.id,
        changes: { employeeCode: emp.employeeCode, viewedByRoles: actor.roles },
      });
    }
    return sanitized;
  }

  async create(actor: AuthUser, data: any) {
    const count = await this.prisma.employee.count({ where: { companyId: actor.companyId } });
    const year = new Date().getFullYear();
    const employeeCode =
      data.employeeCode || `EMP-${year}-${String(count + 1).padStart(4, '0')}`;
    const workEmail = data.workEmail.toLowerCase().trim();
    const fullName = `${data.firstName} ${data.lastName}`.trim();

    let userId: string | null = null;
    if (data.createLogin && data.password) {
      const existingUser = await this.prisma.user.findUnique({ where: { email: workEmail } });
      if (!existingUser) {
        const targetRoleCode = String(data.roleCode || RoleCode.EMPLOYEE).toUpperCase();
        const role = await this.prisma.role.findUnique({ where: { code: targetRoleCode } });
        const passwordHash = await bcrypt.hash(String(data.password), 12);
        const createdUser = await this.prisma.user.create({
          data: {
            companyId: actor.companyId,
            email: workEmail,
            fullName,
            phone: data.phone || null,
            passwordHash,
            status: 'ACTIVE',
            ...(role ? { userRoles: { create: [{ roleId: role.id }] } } : {}),
          },
        });
        userId = createdUser.id;
      } else {
        userId = existingUser.id;
      }
    }

    const emp = await this.prisma.employee.create({
      data: {
        companyId: actor.companyId,
        userId,
        employeeCode,
        firstName: data.firstName,
        lastName: data.lastName,
        workEmail,
        personalEmail: data.personalEmail,
        phone: data.phone,
        gender: data.gender,
        departmentId: data.departmentId || null,
        branchId: data.branchId || null,
        designationId: data.designationId || null,
        reportingManagerId: data.reportingManagerId || null,
        employmentType: data.employmentType || 'FULL_TIME',
        status: data.status || 'ACTIVE',
        joinDate: new Date(data.joinDate || Date.now()),
        location: data.location,
        annualCtc: Number(data.annualCtc || 0),
        panEncrypted: this.encryption.encrypt(data.pan),
        aadhaarEncrypted: this.encryption.encrypt(data.aadhaar),
        uanEncrypted: this.encryption.encrypt(data.uan),
        bankName: data.bankName,
        bankAccountEnc: this.encryption.encrypt(data.bankAccount),
        bankIfsc: data.bankIfsc,
        history: {
          create: {
            eventType: 'JOINED',
            title: 'Employee profile created',
            toValue: employeeCode,
            effectiveDate: new Date(data.joinDate || Date.now()),
            recordedBy: actor.fullName,
          },
        },
      },
    });

    // Auto-allocate annual leave balances so the yearly attendance calendar & leave module work immediately
    const leaveTypes = await this.prisma.leaveType.findMany({
      where: { companyId: actor.companyId, isActive: true },
    });
    for (const lt of leaveTypes) {
      await this.prisma.leaveBalance.upsert({
        where: { employeeId_leaveTypeId_year: { employeeId: emp.id, leaveTypeId: lt.id, year } },
        update: {},
        create: {
          companyId: actor.companyId,
          employeeId: emp.id,
          leaveTypeId: lt.id,
          year,
          allocated: lt.annualQuota,
        },
      });
    }

    await this.audit.log({
      companyId: actor.companyId, userId: actor.id, userEmail: actor.email,
      action: 'CREATE', entity: 'Employee', entityId: emp.id,
      changes: { employeeCode, loginCreated: Boolean(userId) },
    });
    return this.sanitizeEmployee(actor, emp);
  }

  async update(actor: AuthUser, id: string, data: any) {
    const existing = await this.prisma.employee.findFirst({ where: { id, companyId: actor.companyId } });
    if (!existing) throw new NotFoundException('Employee not found');

    const isAdmin = hasPerm(actor, 'employees.profile.edit');
    if (!isAdmin && actor.employeeId !== id) {
      throw new ForbiddenException('You can only edit your own profile');
    }

    const patch: Record<string, any> = {};
    const selfAllowed = ['phone', 'personalEmail', 'location', 'bloodGroup', 'maritalStatus'];
    const adminAllowed = [
      'firstName', 'lastName', 'departmentId', 'branchId', 'designationId',
      'reportingManagerId', 'status', 'shiftId', 'annualCtc', 'bankName', 'bankIfsc',
    ];
    for (const k of selfAllowed) if (data[k] !== undefined) patch[k] = data[k];
    if (isAdmin) {
      for (const k of adminAllowed) if (data[k] !== undefined) patch[k] = data[k];
      if (data.pan) patch.panEncrypted = this.encryption.encrypt(data.pan);
      if (data.aadhaar) patch.aadhaarEncrypted = this.encryption.encrypt(data.aadhaar);
      if (data.uan) patch.uanEncrypted = this.encryption.encrypt(data.uan);
      if (data.bankAccount) patch.bankAccountEnc = this.encryption.encrypt(data.bankAccount);
    }

    const updated = await this.prisma.employee.update({ where: { id }, data: patch });
    await this.audit.log({
      companyId: actor.companyId, userId: actor.id, userEmail: actor.email,
      action: 'UPDATE', entity: 'Employee', entityId: id, changes: { fields: Object.keys(patch) },
    });
    return this.sanitizeEmployee(actor, updated);
  }

  async transferOrPromote(actor: AuthUser, id: string, data: any) {
    const existing = await this.prisma.employee.findFirst({
      where: { id, companyId: actor.companyId },
      include: { department: true, designation: true },
    });
    if (!existing) throw new NotFoundException('Employee not found');

    const eventType = data.eventType || 'PROMOTION';
    const updated = await this.prisma.employee.update({
      where: { id },
      data: {
        ...(data.departmentId ? { departmentId: data.departmentId } : {}),
        ...(data.designationId ? { designationId: data.designationId } : {}),
        ...(data.branchId ? { branchId: data.branchId } : {}),
        ...(data.reportingManagerId ? { reportingManagerId: data.reportingManagerId } : {}),
        ...(data.annualCtc ? { annualCtc: Number(data.annualCtc) } : {}),
      },
      include: { department: true, designation: true },
    });

    await this.prisma.employeeHistory.create({
      data: {
        employeeId: id,
        eventType,
        title: data.title || `${eventType}: ${updated.designation?.title || ''}`,
        fromValue: `${existing.department?.name || '-'} / ${existing.designation?.title || '-'}`,
        toValue: `${updated.department?.name || '-'} / ${updated.designation?.title || '-'}`,
        effectiveDate: new Date(data.effectiveDate || Date.now()),
        notes: data.notes,
        recordedBy: actor.fullName,
      },
    });

    await this.audit.log({
      companyId: actor.companyId, userId: actor.id, userEmail: actor.email,
      action: eventType, entity: 'Employee', entityId: id, changes: data,
    });
    return this.sanitizeEmployee(actor, updated);
  }

  // ---- IT Assets & Requests ----
  listAssets(companyId: string, status?: string) {
    return this.prisma.employeeAsset.findMany({
      where: { companyId, ...(status ? { status: status as AssetStatus } : {}) },
      include: { employee: { select: { id: true, firstName: true, lastName: true, employeeCode: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  createAsset(actor: AuthUser, data: any) {
    return this.prisma.employeeAsset.create({
      data: {
        companyId: actor.companyId,
        assetTag: data.assetTag,
        category: data.category || 'LAPTOP',
        name: data.name,
        brand: data.brand,
        serialNumber: data.serialNumber,
        purchaseCost: data.purchaseCost ? Number(data.purchaseCost) : null,
        purchaseDate: data.purchaseDate ? new Date(data.purchaseDate) : null,
        status: data.employeeId ? 'ASSIGNED' : 'AVAILABLE',
        employeeId: data.employeeId || null,
        assignedAt: data.employeeId ? new Date() : null,
        condition: data.condition || 'GOOD',
      },
    });
  }

  async assignAsset(actor: AuthUser, assetId: string, data: { employeeId?: string | null; status?: AssetStatus }) {
    const asset = await this.prisma.employeeAsset.findFirst({
      where: { id: assetId, companyId: actor.companyId },
    });
    if (!asset) throw new NotFoundException('Asset not found');

    return this.prisma.employeeAsset.update({
      where: { id: assetId },
      data: {
        employeeId: data.employeeId ?? null,
        status: data.status || (data.employeeId ? 'ASSIGNED' : 'AVAILABLE'),
        assignedAt: data.employeeId ? new Date() : asset.assignedAt,
        returnedAt: !data.employeeId ? new Date() : null,
      },
    });
  }

  listAssetRequests(companyId: string) {
    return this.prisma.assetRequest.findMany({
      where: { companyId },
      include: { employee: { select: { id: true, firstName: true, lastName: true, employeeCode: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  createAssetRequest(actor: AuthUser, data: any) {
    return this.prisma.assetRequest.create({
      data: {
        companyId: actor.companyId,
        employeeId: data.employeeId || actor.employeeId || null,
        requestedFor: data.requestedFor || actor.fullName,
        category: data.category || 'LAPTOP',
        description: data.description,
        status: 'PENDING',
      },
    });
  }

  async updateAssetRequest(actor: AuthUser, id: string, status: ApprovalStatus) {
    const req = await this.prisma.assetRequest.findFirst({ where: { id, companyId: actor.companyId } });
    if (!req) throw new NotFoundException('Asset request not found');
    return this.prisma.assetRequest.update({
      where: { id },
      data: {
        status,
        fulfilledBy: status === 'APPROVED' ? actor.fullName : null,
        fulfilledAt: status === 'APPROVED' ? new Date() : null,
      },
    });
  }
}

@ApiTags('Employees & Assets')
@ApiBearerAuth()
@Controller('employees')
export class EmployeesController {
  constructor(private readonly service: EmployeesService) {}

  @Get('assets/all')
  @RequirePermissions('assets.inventory.view')
  listAssets(@CurrentUser() user: AuthUser, @Query('status') status?: string) {
    return this.service.listAssets(user.companyId, status);
  }

  @Post('assets')
  @RequirePermissions('assets.inventory.manage')
  createAsset(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.service.createAsset(user, body);
  }

  @Patch('assets/:assetId/assign')
  @RequirePermissions('assets.inventory.manage')
  assignAsset(
    @CurrentUser() user: AuthUser,
    @Param('assetId') assetId: string,
    @Body() body: { employeeId?: string | null; status?: AssetStatus },
  ) {
    return this.service.assignAsset(user, assetId, body);
  }

  @Get('asset-requests')
  @RequireAnyPermission('assets.requests.view', 'assets.requests.create')
  listAssetRequests(@CurrentUser() user: AuthUser) {
    return this.service.listAssetRequests(user.companyId);
  }

  @Post('asset-requests')
  @RequirePermissions('assets.requests.create')
  createAssetRequest(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.service.createAssetRequest(user, body);
  }

  @Patch('asset-requests/:id')
  @RequirePermissions('assets.requests.approve')
  updateAssetRequest(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { status: ApprovalStatus },
  ) {
    return this.service.updateAssetRequest(user, id, body.status);
  }

  @Get()
  @RequireAnyPermission('employees.profile.view', 'employees.profile.self_edit')
  findAll(
    @CurrentUser() user: AuthUser,
    @Query('search') search?: string,
    @Query('departmentId') departmentId?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.findAll(user, {
      search, departmentId, status,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get(':id')
  @RequireAnyPermission('employees.profile.view', 'employees.profile.self_edit')
  findOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.findOne(user, id);
  }

  @Post()
  @RequirePermissions('employees.profile.create')
  create(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.service.create(user, body);
  }

  @Patch(':id')
  @RequireAnyPermission('employees.profile.edit', 'employees.profile.self_edit')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.service.update(user, id, body);
  }

  @Post(':id/transfer')
  @RequirePermissions('employees.transfer.manage')
  transferOrPromote(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.service.transferOrPromote(user, id, body);
  }
}

@Module({
  controllers: [EmployeesController],
  providers: [EmployeesService],
  exports: [EmployeesService],
})
export class EmployeesModule {}
