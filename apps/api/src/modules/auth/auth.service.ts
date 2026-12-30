import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { DATA_SCOPE_RANK, DataScope, RoleCode } from '../../common/constants/rbac.constants';
import { clearFailedLogins, recordFailedLogin } from '../../common/guards/auth-rate-limit.guard';
import { CreateUserDto, LoginDto, RegisterDto } from './dto/auth.dto';
import { AuthUser } from '../../common/types/auth-user.interface';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  private async issueTokens(userId: string, companyId: string, email: string, userAgent?: string) {
    const accessSecret = this.config.get<string>('JWT_ACCESS_SECRET') || 'dev_access_secret_change_in_prod';
    const refreshSecret = this.config.get<string>('JWT_REFRESH_SECRET') || 'dev_refresh_secret_change_in_prod';
    const accessExpiresIn = this.config.get<string>('JWT_ACCESS_EXPIRES_IN') || '15m';
    const refreshExpiresIn = this.config.get<string>('JWT_REFRESH_EXPIRES_IN') || '7d';

    const accessToken = await this.jwt.signAsync(
      { sub: userId, companyId, email },
      { secret: accessSecret, expiresIn: accessExpiresIn },
    );

    const refreshToken = await this.jwt.signAsync(
      { sub: userId, companyId, email, jti: crypto.randomUUID() },
      { secret: refreshSecret, expiresIn: refreshExpiresIn },
    );

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: this.hashToken(refreshToken),
        expiresAt,
        userAgent,
      },
    });

    return { accessToken, refreshToken, expiresIn: accessExpiresIn };
  }

  async login(dto: LoginDto, userAgent?: string, ipAddress?: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase().trim() },
      include: {
        company: { select: { id: true, name: true, code: true, currency: true } },
        userRoles: {
          include: {
            role: {
              include: { rolePermissions: { include: { permission: true } } },
            },
          },
        },
        employee: {
          select: {
            id: true,
            employeeCode: true,
            departmentId: true,
            designation: { select: { title: true } },
            department: { select: { name: true } },
          },
        },
      },
    });

    if (!user) {
      recordFailedLogin(ipAddress || 'unknown', dto.email);
      throw new UnauthorizedException('Invalid email or password');
    }
    if (user.status === 'INVITED') {
      throw new UnauthorizedException(
        'Your account is pending approval by Super Admin or HR Admin. Please wait for approval before signing in.',
      );
    }
    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Account is inactive or deactivated');
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      recordFailedLogin(ipAddress || 'unknown', dto.email);
      await this.audit.log({
        companyId: user.companyId,
        userId: user.id,
        userEmail: user.email,
        action: 'LOGIN_FAILED',
        entity: 'User',
        entityId: user.id,
        ipAddress,
      });
      throw new UnauthorizedException('Invalid email or password');
    }
    clearFailedLogins(ipAddress || 'unknown', dto.email);

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const tokens = await this.issueTokens(user.id, user.companyId, user.email, userAgent);
    await this.audit.log({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      action: 'LOGIN',
      entity: 'User',
      entityId: user.id,
      ipAddress,
    });

    return {
      ...tokens,
      user: {
        id: user.id,
        companyId: user.companyId,
        company: user.company,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        avatarUrl: user.avatarUrl,
        roles: user.userRoles.map((ur) => ur.role.code),
        dataScope: user.userRoles.reduce<DataScope>(
          (best, ur) => {
            const cur = ur.role.dataScope || DataScope.SELF;
            return (DATA_SCOPE_RANK[cur] ?? 1) > (DATA_SCOPE_RANK[best] ?? 1) ? cur : best;
          },
          DataScope.SELF,
        ),
        approvalLevel: user.userRoles.reduce((m, ur) => Math.max(m, ur.role.approvalLevel || 0), 0),
        permissions: Array.from(
          new Set(
            user.userRoles.flatMap((ur) =>
              ur.role.rolePermissions.map((rp) => rp.permission.code),
            ),
          ),
        ),
        employeeId: user.employee?.id ?? null,
        employeeCode: user.employee?.employeeCode ?? null,
        departmentId: user.employee?.departmentId ?? null,
        departmentName: user.employee?.department?.name ?? null,
        designationTitle: user.employee?.designation?.title ?? null,
      },
    };
  }

  async register(dto: RegisterDto, userAgent?: string, ipAddress?: string) {
    const email = dto.email.toLowerCase().trim();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('An account with this email already exists. Please sign in.');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const fullName = dto.fullName.trim();
    const nameParts = fullName.split(/\s+/);
    const firstName = nameParts[0] || 'User';
    const lastName = nameParts.slice(1).join(' ') || '-';
    const year = new Date().getFullYear();

    let company: any;
    let roleCode: string = RoleCode.EMPLOYEE;
    let branchId: string | null = null;
    let shiftId: string | null = null;

    if (dto.createNewCompany) {
      if (!dto.companyName || dto.companyName.trim().length < 2) {
        throw new BadRequestException('Company name is required to create a new organization');
      }
      const cleanName = dto.companyName.trim();
      const baseCode = cleanName.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8) || 'COMPANY';
      const uniqueSuffix = crypto.randomBytes(2).toString('hex').toUpperCase();
      const companyCode = `${baseCode}${uniqueSuffix}`;

      company = await this.prisma.company.create({
        data: {
          code: companyCode,
          name: cleanName,
          legalName: cleanName,
          industry: dto.industry?.trim() || 'General',
          email,
          phone: dto.phone || null,
          country: 'India',
          currency: 'INR',
          timezone: 'Asia/Kolkata',
        },
        select: { id: true, name: true, code: true, currency: true },
      });

      // Provision baseline org setup for the new isolated tenant
      const hq = await this.prisma.branch.create({
        data: {
          companyId: company.id,
          name: 'Head Office',
          code: 'HQ',
          country: 'India',
          isHeadOffice: true,
        },
      });
      branchId = hq.id;

      await this.prisma.department.create({
        data: {
          companyId: company.id,
          branchId: hq.id,
          name: 'General',
          code: 'GEN',
          description: 'Default company department',
        },
      });

      const shift = await this.prisma.shift.create({
        data: {
          companyId: company.id,
          name: 'General Shift',
          code: 'GEN',
          startTime: '09:30',
          endTime: '18:30',
          graceMinutes: 15,
          fullDayHours: 8,
          isDefault: true,
        },
      });
      shiftId = shift.id;

      await this.prisma.leaveType.createMany({
        data: [
          { companyId: company.id, name: 'Casual Leave', code: 'CL', annualQuota: 12, isPaid: true },
          { companyId: company.id, name: 'Sick Leave', code: 'SL', annualQuota: 10, isPaid: true },
          { companyId: company.id, name: 'Earned Leave', code: 'EL', annualQuota: 18, isPaid: true, carryForwardMax: 15, isEncashable: true },
          { companyId: company.id, name: 'Loss of Pay (Unpaid)', code: 'LOP', annualQuota: 0, isPaid: false },
        ],
      });

      await this.prisma.statutoryConfig.create({
        data: {
          companyId: company.id,
          financialYear: '2026-27',
          tdsSlabsJson: [
            { upTo: 400000, rate: 0 },
            { upTo: 800000, rate: 5 },
            { upTo: 1200000, rate: 10 },
            { upTo: 1600000, rate: 15 },
            { upTo: 2000000, rate: 20 },
            { upTo: 2400000, rate: 25 },
            { upTo: null, rate: 30 },
          ],
        },
      });

      roleCode = RoleCode.SUPER_ADMIN;
    } else {
      const code = (dto.companyCode || 'APEXNOVA').trim().toUpperCase();
      company = await this.prisma.company.findUnique({
        where: { code },
        select: { id: true, name: true, code: true, currency: true },
      });
      if (!company) {
        throw new NotFoundException(`Organization with code "${code}" was not found. Leave blank to join default or create a new company.`);
      }
      const hq = await this.prisma.branch.findFirst({ where: { companyId: company.id, isHeadOffice: true } });
      branchId = hq?.id || null;
      const shift = await this.prisma.shift.findFirst({ where: { companyId: company.id, isDefault: true } });
      shiftId = shift?.id || null;
      // Use the selected role from dropdown (defaults to EMPLOYEE)
      // Note: For strict production deployments, restrict public self-signup to EMPLOYEE only.
      roleCode = dto.roleCode ? dto.roleCode.trim().toUpperCase() : RoleCode.EMPLOYEE;
    }

    const role = await this.prisma.role.findUnique({ where: { code: roleCode } });
    if (!role) throw new BadRequestException(`System role ${roleCode} is not configured. Run db:seed first.`);

    const requiresApproval = !dto.createNewCompany;
    const user = await this.prisma.user.create({
      data: {
        companyId: company.id,
        email,
        fullName,
        phone: dto.phone?.trim() || null,
        passwordHash,
        status: requiresApproval ? 'INVITED' : 'ACTIVE',
        lastLoginAt: requiresApproval ? null : new Date(),
        userRoles: { create: [{ roleId: role.id }] },
      },
      include: {
        userRoles: {
          include: {
            role: { include: { rolePermissions: { include: { permission: true } } } },
          },
        },
      },
    });

    const empCount = await this.prisma.employee.count({ where: { companyId: company.id } });
    const employeeCode = `EMP-${year}-${String(empCount + 1).padStart(4, '0')}`;
    const defaultDept = await this.prisma.department.findFirst({ where: { companyId: company.id } });

    const employee = await this.prisma.employee.create({
      data: {
        companyId: company.id,
        userId: user.id,
        employeeCode,
        firstName,
        lastName,
        workEmail: email,
        phone: dto.phone?.trim() || null,
        branchId,
        departmentId: defaultDept?.id || null,
        shiftId,
        status: 'ACTIVE',
        joinDate: new Date(),
        annualCtc: 0,
        history: {
          create: {
            eventType: 'JOINED',
            title: dto.createNewCompany ? 'Organization created & joined as Super Admin' : 'Registered via self-service signup',
            toValue: employeeCode,
            effectiveDate: new Date(),
            recordedBy: fullName,
          },
        },
      },
      include: {
        department: { select: { name: true } },
        designation: { select: { title: true } },
      },
    });

    // Provision leave balances for the new user
    const leaveTypes = await this.prisma.leaveType.findMany({
      where: { companyId: company.id, isActive: true },
    });
    for (const lt of leaveTypes) {
      await this.prisma.leaveBalance.upsert({
        where: { employeeId_leaveTypeId_year: { employeeId: employee.id, leaveTypeId: lt.id, year } },
        update: {},
        create: {
          companyId: company.id,
          employeeId: employee.id,
          leaveTypeId: lt.id,
          year,
          allocated: lt.annualQuota,
        },
      });
    }

    // If joining an existing company, hold account until Super Admin or HR Admin approves
    if (requiresApproval) {
      const approvers = await this.prisma.user.findMany({
        where: {
          companyId: company.id,
          status: 'ACTIVE',
          userRoles: {
            some: {
              role: { code: { in: [RoleCode.SUPER_ADMIN, RoleCode.HR_ADMIN] } },
            },
          },
        },
        select: { id: true },
      });

      if (approvers.length > 0) {
        await this.prisma.notification.createMany({
          data: approvers.map((a) => ({
            companyId: company.id,
            userId: a.id,
            type: 'APPROVAL',
            title: `New Account Approval: ${fullName}`,
            message: `${fullName} (${email}) requested access as ${role.name}. Approve or reject in RBAC & Audit.`,
            link: '/settings',
          })),
        });
      }

      await this.audit.log({
        companyId: company.id,
        userId: user.id,
        userEmail: user.email,
        action: 'REGISTER_PENDING_APPROVAL',
        entity: 'User',
        entityId: user.id,
        changes: { employeeCode, requestedRole: roleCode, companyCode: company.code },
        ipAddress,
      });

      return {
        pendingApproval: true,
        message:
          'Account request submitted successfully! You will be able to sign in once Super Admin or HR Admin approves your request.',
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          status: user.status,
          employeeCode: employee.employeeCode,
          requestedRole: role.name,
          company: company.name,
        },
      };
    }

    const tokens = await this.issueTokens(user.id, company.id, user.email, userAgent);
    await this.audit.log({
      companyId: company.id,
      userId: user.id,
      userEmail: user.email,
      action: 'REGISTER',
      entity: 'User',
      entityId: user.id,
      changes: { employeeCode, role: roleCode, createdCompany: Boolean(dto.createNewCompany), companyCode: company.code },
      ipAddress,
    });

    return {
      ...tokens,
      user: {
        id: user.id,
        companyId: company.id,
        company,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        avatarUrl: user.avatarUrl,
        roles: user.userRoles.map((ur) => ur.role.code),
        dataScope: user.userRoles.reduce<DataScope>(
          (best, ur) => {
            const cur = ur.role.dataScope || DataScope.SELF;
            return (DATA_SCOPE_RANK[cur] ?? 1) > (DATA_SCOPE_RANK[best] ?? 1) ? cur : best;
          },
          DataScope.SELF,
        ),
        approvalLevel: user.userRoles.reduce((m, ur) => Math.max(m, ur.role.approvalLevel || 0), 0),
        permissions: Array.from(
          new Set(
            user.userRoles.flatMap((ur) =>
              ur.role.rolePermissions.map((rp) => rp.permission.code),
            ),
          ),
        ),
        employeeId: employee.id,
        employeeCode: employee.employeeCode,
        departmentId: employee.departmentId,
        departmentName: employee.department?.name ?? null,
        designationTitle: employee.designation?.title ?? null,
      },
    };
  }

  async refresh(refreshToken: string, userAgent?: string) {
    const refreshSecret = this.config.get<string>('JWT_REFRESH_SECRET') || 'dev_refresh_secret_change_in_prod';
    let payload: { sub: string; companyId: string; email: string };
    try {
      payload = await this.jwt.verifyAsync(refreshToken, { secret: refreshSecret });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const tokenHash = this.hashToken(refreshToken);
    const stored = await this.prisma.refreshToken.findFirst({
      where: { userId: payload.sub, tokenHash, revokedAt: null },
    });

    if (!stored || stored.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token has been revoked or expired');
    }

    // Rotate refresh token
    await this.prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });

    return this.issueTokens(payload.sub, payload.companyId, payload.email, userAgent);
  }

  async logout(userId: string, refreshToken?: string) {
    if (refreshToken) {
      await this.prisma.refreshToken.updateMany({
        where: { userId, tokenHash: this.hashToken(refreshToken) },
        data: { revokedAt: new Date() },
      });
    } else {
      await this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return { message: 'Logged out successfully' };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        company: { select: { id: true, name: true, code: true, currency: true, industry: true } },
        userRoles: {
          include: {
            role: { include: { rolePermissions: { include: { permission: true } } } },
          },
        },
        employee: {
          select: {
            id: true,
            employeeCode: true,
            departmentId: true,
            designation: { select: { title: true } },
            department: { select: { name: true } },
          },
        },
      },
    });
    if (!user) throw new NotFoundException('User not found');

    return {
      id: user.id,
      companyId: user.companyId,
      company: user.company,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      status: user.status,
      lastLoginAt: user.lastLoginAt,
      roles: user.userRoles.map((ur) => ur.role.code),
      dataScope: user.userRoles.reduce<DataScope>(
        (best, ur) => {
          const cur = ur.role.dataScope || DataScope.SELF;
          return (DATA_SCOPE_RANK[cur] ?? 1) > (DATA_SCOPE_RANK[best] ?? 1) ? cur : best;
        },
        DataScope.SELF,
      ),
      approvalLevel: user.userRoles.reduce((m, ur) => Math.max(m, ur.role.approvalLevel || 0), 0),
      allowedBranchIds: Array.from(new Set(user.userRoles.flatMap((ur) => ur.branchIds || []))),
      allowedDepartmentIds: Array.from(new Set(user.userRoles.flatMap((ur) => ur.departmentIds || []))),
      permissions: Array.from(
        new Set(
          user.userRoles.flatMap((ur) =>
            ur.role.rolePermissions.map((rp) => rp.permission.code),
          ),
        ),
      ),
      employeeId: user.employee?.id ?? null,
      employeeCode: user.employee?.employeeCode ?? null,
      departmentId: user.employee?.departmentId ?? null,
      departmentName: user.employee?.department?.name ?? null,
      designationTitle: user.employee?.designation?.title ?? null,
    };
  }

  async listUsers(companyId: string) {
    const users = await this.prisma.user.findMany({
      where: { companyId },
      include: {
        userRoles: { include: { role: true } },
        employee: { select: { id: true, employeeCode: true, department: { select: { name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return users.map((u) => ({
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      phone: u.phone,
      status: u.status,
      lastLoginAt: u.lastLoginAt,
      roles: u.userRoles.map((ur) => ur.role.code),
      branchIds: Array.from(new Set(u.userRoles.flatMap((ur) => ur.branchIds || []))),
      departmentIds: Array.from(new Set(u.userRoles.flatMap((ur) => ur.departmentIds || []))),
      employee: u.employee,
      createdAt: u.createdAt,
    }));
  }

  async getSignupRoles() {
    return this.prisma.role.findMany({
      select: { code: true, name: true, description: true, dataScope: true },
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    });
  }

  async listRoles() {
    return this.prisma.role.findMany({
      include: { rolePermissions: { include: { permission: true } } },
      orderBy: { name: 'asc' },
    });
  }

  async createUser(actor: AuthUser, dto: CreateUserDto) {
    if (dto.roles.includes(RoleCode.SUPER_ADMIN) && !actor.roles.includes(RoleCode.SUPER_ADMIN)) {
      throw new ForbiddenException('Only Super Admin can assign the SUPER_ADMIN role');
    }
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase().trim() },
    });
    if (existing) throw new ConflictException('Email is already registered');

    const roles = await this.prisma.role.findMany({ where: { code: { in: dto.roles } } });
    if (roles.length === 0) throw new BadRequestException('At least one valid role is required');

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const user = await this.prisma.user.create({
      data: {
        companyId: actor.companyId,
        email: dto.email.toLowerCase().trim(),
        fullName: dto.fullName,
        phone: dto.phone,
        passwordHash,
        userRoles: {
          create: roles.map((r) => ({ roleId: r.id })),
        },
      },
      include: { userRoles: { include: { role: true } } },
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      userEmail: actor.email,
      action: 'CREATE',
      entity: 'User',
      entityId: user.id,
      changes: { email: user.email, roles: dto.roles },
    });

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      status: user.status,
      roles: user.userRoles.map((ur) => ur.role.code),
    };
  }

  async updateUserRoles(actor: AuthUser, targetUserId: string, roleCodes: string[]) {
    const target = await this.prisma.user.findFirst({
      where: { id: targetUserId, companyId: actor.companyId },
    });
    if (!target) throw new NotFoundException('User not found');

    const roles = await this.prisma.role.findMany({ where: { code: { in: roleCodes } } });
    if (roles.length === 0) throw new BadRequestException('At least one valid role is required');

    await this.prisma.$transaction([
      this.prisma.userRole.deleteMany({ where: { userId: target.id } }),
      this.prisma.userRole.createMany({
        data: roles.map((r) => ({ userId: target.id, roleId: r.id })),
      }),
    ]);

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      userEmail: actor.email,
      action: 'UPDATE_ROLES',
      entity: 'User',
      entityId: target.id,
      changes: { roles: roleCodes },
    });

    return { id: target.id, roles: roleCodes };
  }

  async approveOrRejectUser(
    actor: AuthUser,
    targetUserId: string,
    action: 'APPROVE' | 'REJECT',
  ) {
    const target = await this.prisma.user.findFirst({
      where: { id: targetUserId, companyId: actor.companyId },
      include: { employee: true, userRoles: { include: { role: true } } },
    });
    if (!target) throw new NotFoundException('User not found');

    if (actor.id === target.id) {
      throw new ForbiddenException('You cannot approve or reject your own account');
    }

    // Prevent privilege escalation: only SUPER_ADMIN can approve/reject privileged roles
    const targetRoles = target.userRoles.map((ur) => ur.role.code);
    const privileged = [RoleCode.SUPER_ADMIN, RoleCode.HR_ADMIN, RoleCode.FINANCE_TEAM];
    if (
      targetRoles.some((r) => privileged.includes(r as any)) &&
      !actor.roles.includes(RoleCode.SUPER_ADMIN)
    ) {
      throw new ForbiddenException(
        'Only Super Admin can approve or reject Super Admin, HR Admin, or Finance accounts.',
      );
    }

    const nextStatus = action === 'APPROVE' ? 'ACTIVE' : 'DEACTIVATED';
    const updated = await this.prisma.user.update({
      where: { id: target.id },
      data: { status: nextStatus },
      select: { id: true, email: true, fullName: true, status: true },
    });

    // Immediately revoke all active sessions when rejected/deactivated
    if (action === 'REJECT') {
      await this.prisma.refreshToken.updateMany({
        where: { userId: target.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    if (target.employee) {
      await this.prisma.employee.update({
        where: { id: target.employee.id },
        data: { status: action === 'APPROVE' ? 'ACTIVE' : 'ARCHIVED' },
      });
    }

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      userEmail: actor.email,
      action: action === 'APPROVE' ? 'APPROVE_USER' : 'REJECT_USER',
      entity: 'User',
      entityId: target.id,
      changes: { from: target.status, to: nextStatus },
    });

    return updated;
  }
}
