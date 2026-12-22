import { SetMetadata } from '@nestjs/common';
import type { Permission } from '@admin-lab/shared';

export const PERMISSIONS_KEY = 'permissions';

// 所列权限必须全部满足，依赖 JwtAuthGuard 提供数据库的实时权限。
export const Permissions = (...permissions: Permission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
