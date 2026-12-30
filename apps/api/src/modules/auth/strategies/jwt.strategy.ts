import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../../prisma/prisma.service';
import { DATA_SCOPE_RANK, DataScope, RoleCode } from '../../../common/constants/rbac.constants';
import { AuthUser } from '../../../common/types/auth-user.interface';

export interface JwtPayload {
  sub: string;
  companyId: string;
  email: string;
}

export function resolveEffectiveScope(
  roleScopes: DataScope[],
  roles: string[],
): DataScope {
  if (roles.includes(RoleCode.SUPER_ADMIN)) return DataScope.ALL;
  if (roleScopes.length === 0) return DataScope.SELF;
  return roleScopes.reduce((best, cur) =>
    DATA_SCOPE_RANK[cur] > DATA_SCOPE_RANK[best] ? cur : best,
  );
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_ACCESS_SECRET') || 'dev_access_secret_change_in_prod',
    });
  }

  async validate(payload: JwtPayload): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        userRoles: {
          include: {
            role: {
              include: {
                rolePermissions: { include: { permission: true } },
              },
            },
          },
        },
        employee: { select: { id: true, departmentId: true, branchId: true, status: true } },
      },
    });

    if (
      !user ||
      user.status !== 'ACTIVE' ||
      user.companyId !== payload.companyId ||
      (user.employee && ['TERMINATED', 'ARCHIVED', 'RESIGNED'].includes(user.employee.status))
    ) {
      throw new UnauthorizedException('User account is inactive, revoked, or employment ended');
    }

    const roles = user.userRoles.map((ur) => ur.role.code);
    const permissions = Array.from(
      new Set(
        user.userRoles.flatMap((ur) =>
          ur.role.rolePermissions.map((rp) => rp.permission.code),
        ),
      ),
    );
    const dataScope = resolveEffectiveScope(
      user.userRoles.map((ur) => ur.role.dataScope),
      roles,
    );
    const approvalLevel = user.userRoles.reduce(
      (max, ur) => Math.max(max, ur.role.approvalLevel || 0),
      roles.includes(RoleCode.SUPER_ADMIN) ? 4 : 0,
    );
    const allowedBranchIds = Array.from(new Set(user.userRoles.flatMap((ur) => ur.branchIds || [])));
    const allowedDepartmentIds = Array.from(new Set(user.userRoles.flatMap((ur) => ur.departmentIds || [])));

    return {
      id: user.id,
      companyId: user.companyId,
      email: user.email,
      fullName: user.fullName,
      roles,
      permissions,
      dataScope,
      approvalLevel,
      allowedBranchIds,
      allowedDepartmentIds,
      employeeId: user.employee?.id ?? null,
      departmentId: user.employee?.departmentId ?? null,
      branchId: user.employee?.branchId ?? null,
    };
  }
}
