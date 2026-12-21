import {
  USER_ROLES as SHARED_USER_ROLES,
  type UserRole,
} from '@admin-lab/shared';

// 角色合法取值与类型来自共享包，DTO 校验共用这一份
export const USER_ROLES: UserRole[] = SHARED_USER_ROLES;
export type { UserRole };

// 对应数据库 user 表的一行；createdAt 由 Prisma 返回 Date，JSON 序列化后仍为 ISO 字符串
export interface User {
  id: number;
  username: string;
  name: string;
  role: UserRole;
  passwordHash: string;
  createdAt: Date;
}

export type PublicUser = Omit<User, 'passwordHash'>;

export interface PaginatedUsers {
  items: PublicUser[];
  total: number;
  page: number;
  pageSize: number;
}

export interface UserStats {
  total: number;
  admin: number;
  editor: number;
  viewer: number;
}
