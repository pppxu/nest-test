// 接口契约类型统一来自共享包 @admin-lab/shared，前端这里只补充展示层常量
import type { UserRole } from '@admin-lab/shared';

export type {
  ErrorCode,
  Health,
  LoginResult,
  PaginatedUsers,
  User,
  UserRole,
  UserStats,
} from '@admin-lab/shared';

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: '管理员',
  editor: '编辑',
  viewer: '访客',
};
