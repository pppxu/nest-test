import { SetMetadata } from '@nestjs/common';
import type { UserRole } from '@admin-lab/shared';

export const ROLES_KEY = 'roles';

// 标记接口允许访问的角色，配合 RolesGuard 使用；不标记则任何已登录用户都可访问
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
