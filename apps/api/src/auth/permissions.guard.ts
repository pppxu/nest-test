import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ERROR_CODES, type Permission } from '@admin-lab/shared';
import { ApiException } from '../common/api-exception';
import type { AuthenticatedRequest } from './jwt-auth.guard';
import { PERMISSIONS_KEY } from './permissions.decorator';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Permission[]>(PERMISSIONS_KEY, [
      context.getHandler(), context.getClass(),
    ]) ?? [];
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    // 修改用户携带 role 字段时，除普通更新权限外，还必须有角色更新权限。
    const permissions = [...required];
    const changesRole = required.includes('users:update') && request.body?.role !== undefined;
    const createsPrivilegedRole = required.includes('users:create') && request.body?.role !== undefined
      && request.body.role !== 'viewer';
    if (changesRole || createsPrivilegedRole) {
      permissions.push('users:role:update');
    }
    if (!permissions.every((permission) => request.user?.permissions.includes(permission))) {
      throw new ApiException(ERROR_CODES.FORBIDDEN, '没有权限执行该操作', HttpStatus.FORBIDDEN);
    }
    return true;
  }
}
