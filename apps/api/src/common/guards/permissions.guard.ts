import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '../decorators/auth.decorators';
import { RoleCode } from '../constants/rbac.constants';
import { AuthUser } from '../types/auth-user.interface';

interface PermissionMeta {
  mode: 'ALL' | 'ANY';
  permissions: string[];
}

export function evaluatePermissionAccess(
  user: Pick<AuthUser, 'roles' | 'permissions'>,
  meta: PermissionMeta,
): boolean {
  if (!meta.permissions || meta.permissions.length === 0) return true;
  if (user.roles.includes(RoleCode.SUPER_ADMIN)) return true;
  if (meta.mode === 'ANY') {
    return meta.permissions.some((code) => user.permissions.includes(code));
  }
  return meta.permissions.every((code) => user.permissions.includes(code));
}

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const meta = this.reflector.getAllAndOverride<PermissionMeta>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!meta || meta.permissions.length === 0) return true;

    const req = context.switchToHttp().getRequest();
    const user: AuthUser | undefined = req.user;
    if (!user) throw new ForbiddenException('Authentication required');

    if (!evaluatePermissionAccess(user, meta)) {
      throw new ForbiddenException(
        `Access denied. Missing required permission (${meta.mode}): ${meta.permissions.join(', ')}`,
      );
    }
    return true;
  }
}
