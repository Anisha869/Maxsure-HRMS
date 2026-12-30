import {
  BadRequestException,
  Body,
  Controller,
  Delete,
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
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  DATA_SCOPE_RANK,
  DataScope,
  PERMISSION_CATALOG,
  RoleCode,
} from '../../common/constants/rbac.constants';
import { CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { AuthUser } from '../../common/types/auth-user.interface';

@Injectable()
export class RbacService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async getCatalog() {
    const dbPerms = await this.prisma.permission.findMany({
      orderBy: [{ module: 'asc' }, { feature: 'asc' }, { action: 'asc' }],
    });
    const grouped: Record<string, any[]> = {};
    for (const p of dbPerms) {
      if (!grouped[p.module]) grouped[p.module] = [];
      grouped[p.module].push(p);
    }
    return {
      total: dbPerms.length,
      permissions: dbPerms,
      byModule: grouped,
      dataScopes: ['ALL', 'BRANCH', 'DEPARTMENT', 'TEAM', 'SELF'],
      approvalLevels: [
        { level: 0, label: 'None (Self only)' },
        { level: 1, label: 'Level 1 — Team / Department Manager' },
        { level: 2, label: 'Level 2 — HR Admin' },
        { level: 3, label: 'Level 3 — Finance Approver' },
        { level: 4, label: 'Level 4 — Super Admin' },
      ],
    };
  }

  async listRoles() {
    const roles = await this.prisma.role.findMany({
      include: {
        rolePermissions: { include: { permission: true } },
        _count: { select: { userRoles: true } },
      },
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    });
    return roles.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      description: r.description,
      dataScope: r.dataScope,
      approvalLevel: r.approvalLevel,
      isSystem: r.isSystem,
      userCount: r._count.userRoles,
      permissions: r.rolePermissions.map((rp) => rp.permission.code),
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
  }

  async createRole(actor: AuthUser, data: any) {
    if (!actor.roles.includes(RoleCode.SUPER_ADMIN)) {
      throw new ForbiddenException('Only Super Admin can create custom roles');
    }
    const rawCode = String(data.code || data.name || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_');
    if (!rawCode) throw new BadRequestException('Valid role name/code is required');

    const permCodes: string[] = Array.isArray(data.permissions) ? data.permissions : [];
    const perms = await this.prisma.permission.findMany({ where: { code: { in: permCodes } } });

    const role = await this.prisma.role.create({
      data: {
        code: rawCode,
        name: String(data.name).trim(),
        description: data.description || null,
        dataScope: (data.dataScope as DataScope) || DataScope.SELF,
        approvalLevel: Number(data.approvalLevel || 0),
        isSystem: false,
        rolePermissions: {
          create: perms.map((p) => ({ permissionId: p.id })),
        },
      },
      include: { rolePermissions: { include: { permission: true } } },
    });

    await this.prisma.permissionChangeLog.create({
      data: {
        companyId: actor.companyId,
        actorId: actor.id,
        actorEmail: actor.email,
        targetType: 'ROLE',
        targetId: role.id,
        targetName: role.name,
        action: 'CREATE_ROLE',
        afterJson: {
          code: role.code,
          dataScope: role.dataScope,
          approvalLevel: role.approvalLevel,
          permissions: role.rolePermissions.map((rp) => rp.permission.code),
        },
        reason: data.reason || 'Custom role created',
      },
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      userEmail: actor.email,
      action: 'CREATE_ROLE',
      entity: 'Role',
      entityId: role.id,
      changes: { code: role.code, permissionCount: perms.length },
    });

    return {
      ...role,
      permissions: role.rolePermissions.map((rp) => rp.permission.code),
    };
  }

  async updateRole(actor: AuthUser, roleId: string, data: any) {
    if (!actor.roles.includes(RoleCode.SUPER_ADMIN)) {
      throw new ForbiddenException('Only Super Admin can modify roles and permissions');
    }
    const existing = await this.prisma.role.findUnique({
      where: { id: roleId },
      include: { rolePermissions: { include: { permission: true } } },
    });
    if (!existing) throw new NotFoundException('Role not found');

    // Protect SUPER_ADMIN from accidentally locking out rbac.roles.manage
    let permCodes: string[] = Array.isArray(data.permissions)
      ? data.permissions
      : existing.rolePermissions.map((rp) => rp.permission.code);
    if (existing.code === RoleCode.SUPER_ADMIN) {
      permCodes = Array.from(new Set([...permCodes, 'rbac.roles.manage', 'rbac.roles.view', 'rbac.users.manage']));
    }

    const perms = await this.prisma.permission.findMany({ where: { code: { in: permCodes } } });
    const beforeSnapshot = {
      name: existing.name,
      dataScope: existing.dataScope,
      approvalLevel: existing.approvalLevel,
      permissions: existing.rolePermissions.map((rp) => rp.permission.code),
    };

    const updated = await this.prisma.$transaction(async (tx) => {
      if (Array.isArray(data.permissions)) {
        await tx.rolePermission.deleteMany({ where: { roleId } });
        if (perms.length > 0) {
          await tx.rolePermission.createMany({
            data: perms.map((p) => ({ roleId, permissionId: p.id })),
          });
        }
      }
      return tx.role.update({
        where: { id: roleId },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.description !== undefined ? { description: data.description } : {}),
          ...(data.dataScope !== undefined ? { dataScope: data.dataScope as DataScope } : {}),
          ...(data.approvalLevel !== undefined ? { approvalLevel: Number(data.approvalLevel) } : {}),
        },
        include: { rolePermissions: { include: { permission: true } } },
      });
    });

    const afterSnapshot = {
      name: updated.name,
      dataScope: updated.dataScope,
      approvalLevel: updated.approvalLevel,
      permissions: updated.rolePermissions.map((rp) => rp.permission.code),
    };

    await this.prisma.permissionChangeLog.create({
      data: {
        companyId: actor.companyId,
        actorId: actor.id,
        actorEmail: actor.email,
        targetType: 'ROLE',
        targetId: updated.id,
        targetName: updated.name,
        action: 'UPDATE_ROLE',
        beforeJson: beforeSnapshot,
        afterJson: afterSnapshot,
        reason: data.reason || 'Permissions/scope updated',
      },
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      userEmail: actor.email,
      action: 'UPDATE_ROLE',
      entity: 'Role',
      entityId: updated.id,
      changes: {
        role: updated.code,
        added: afterSnapshot.permissions.filter((p) => !beforeSnapshot.permissions.includes(p)),
        removed: beforeSnapshot.permissions.filter((p) => !afterSnapshot.permissions.includes(p)),
      },
    });

    return {
      ...updated,
      permissions: afterSnapshot.permissions,
    };
  }

  async deleteRole(actor: AuthUser, roleId: string) {
    if (!actor.roles.includes(RoleCode.SUPER_ADMIN)) {
      throw new ForbiddenException('Only Super Admin can delete custom roles');
    }
    const existing = await this.prisma.role.findUnique({ where: { id: roleId } });
    if (!existing) throw new NotFoundException('Role not found');
    if (existing.isSystem) {
      throw new BadRequestException('Built-in system roles cannot be deleted; edit their permissions instead.');
    }
    await this.prisma.role.delete({ where: { id: roleId } });
    await this.prisma.permissionChangeLog.create({
      data: {
        companyId: actor.companyId,
        actorId: actor.id,
        actorEmail: actor.email,
        targetType: 'ROLE',
        targetId: roleId,
        targetName: existing.name,
        action: 'DELETE_ROLE',
        beforeJson: { code: existing.code, name: existing.name },
      },
    });
    return { deleted: true, id: roleId };
  }

  async assignUserRoles(
    actor: AuthUser,
    targetUserId: string,
    body: { roles: string[]; branchIds?: string[]; departmentIds?: string[]; reason?: string },
  ) {
    if (!actor.roles.includes(RoleCode.SUPER_ADMIN)) {
      throw new ForbiddenException('Only Super Admin can assign or revoke user roles');
    }
    const target = await this.prisma.user.findFirst({
      where: { id: targetUserId, companyId: actor.companyId },
      include: { userRoles: { include: { role: true } } },
    });
    if (!target) throw new NotFoundException('User not found');

    const roles = await this.prisma.role.findMany({ where: { code: { in: body.roles } } });
    if (roles.length === 0) throw new BadRequestException('At least one valid role is required');

    const beforeRoles = target.userRoles.map((ur) => ur.role.code);
    await this.prisma.$transaction([
      this.prisma.userRole.deleteMany({ where: { userId: target.id } }),
      this.prisma.userRole.createMany({
        data: roles.map((r) => ({
          userId: target.id,
          roleId: r.id,
          branchIds: Array.isArray(body.branchIds) ? body.branchIds : [],
          departmentIds: Array.isArray(body.departmentIds) ? body.departmentIds : [],
        })),
      }),
    ]);

    await this.prisma.permissionChangeLog.create({
      data: {
        companyId: actor.companyId,
        actorId: actor.id,
        actorEmail: actor.email,
        targetType: 'USER_ROLE',
        targetId: target.id,
        targetName: target.email,
        action: 'ASSIGN_USER_ROLES',
        beforeJson: { roles: beforeRoles },
        afterJson: {
          roles: roles.map((r) => r.code),
          branchIds: body.branchIds || [],
          departmentIds: body.departmentIds || [],
        },
        reason: body.reason || 'Role assignments updated',
      },
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      userEmail: actor.email,
      action: 'ASSIGN_USER_ROLES',
      entity: 'User',
      entityId: target.id,
      changes: { beforeRoles, afterRoles: roles.map((r) => r.code) },
    });

    return this.getEffectivePermissions(actor.companyId, target.id);
  }

  async getEffectivePermissions(companyId: string, userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, companyId },
      include: {
        userRoles: {
          include: {
            role: { include: { rolePermissions: { include: { permission: true } } } },
          },
        },
      },
    });
    if (!user) throw new NotFoundException('User not found');

    const roles = user.userRoles.map((ur) => ({
      code: ur.role.code,
      name: ur.role.name,
      dataScope: ur.role.dataScope,
      approvalLevel: ur.role.approvalLevel,
      branchIds: ur.branchIds,
      departmentIds: ur.departmentIds,
    }));
    const permissions = Array.from(
      new Set(user.userRoles.flatMap((ur) => ur.role.rolePermissions.map((rp) => rp.permission.code))),
    ).sort();
    const effectiveScope = roles.reduce<DataScope>(
      (best, r) => (DATA_SCOPE_RANK[r.dataScope] > DATA_SCOPE_RANK[best] ? r.dataScope : best),
      DataScope.SELF,
    );
    const modules = Array.from(
      new Set(
        PERMISSION_CATALOG.filter((p) => permissions.includes(p.code)).map((p) => p.module),
      ),
    );

    return {
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      roles,
      effectiveScope,
      approvalLevel: roles.reduce((m, r) => Math.max(m, r.approvalLevel), 0),
      modules,
      permissions,
    };
  }

  listHistory(companyId: string) {
    return this.prisma.permissionChangeLog.findMany({
      where: { companyId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
}

@ApiTags('Dynamic RBAC & Permissions')
@ApiBearerAuth()
@Controller('rbac')
export class RbacController {
  constructor(private readonly service: RbacService) {}

  @Get('catalog')
  @RequirePermissions('rbac.roles.view')
  getCatalog() {
    return this.service.getCatalog();
  }

  @Get('roles')
  @RequirePermissions('rbac.roles.view')
  listRoles() {
    return this.service.listRoles();
  }

  @Post('roles')
  @RequirePermissions('rbac.roles.manage')
  createRole(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.service.createRole(user, body);
  }

  @Patch('roles/:id')
  @RequirePermissions('rbac.roles.manage')
  updateRole(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.service.updateRole(user, id, body);
  }

  @Delete('roles/:id')
  @RequirePermissions('rbac.roles.manage')
  deleteRole(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.deleteRole(user, id);
  }

  @Patch('users/:userId/assignments')
  @RequirePermissions('rbac.users.manage')
  assignUserRoles(
    @CurrentUser() user: AuthUser,
    @Param('userId') userId: string,
    @Body() body: any,
  ) {
    return this.service.assignUserRoles(user, userId, body);
  }

  @Get('users/:userId/effective-permissions')
  @RequirePermissions('rbac.users.view')
  getEffective(@CurrentUser() user: AuthUser, @Param('userId') userId: string) {
    return this.service.getEffectivePermissions(user.companyId, userId);
  }

  @Get('history')
  @RequirePermissions('rbac.roles.view')
  listHistory(@CurrentUser() user: AuthUser) {
    return this.service.listHistory(user.companyId);
  }
}

@Module({
  controllers: [RbacController],
  providers: [RbacService],
  exports: [RbacService],
})
export class RbacModule {}
