import type { UserRole } from '@admin-lab/shared';
import type { components, operations } from './generated/api';

export type { ErrorCode, Permission, UserRole } from '@admin-lab/shared';
export type User = components['schemas']['PublicUserDto'];
export type CurrentUser = components['schemas']['CurrentUserDto'];
export type LoginResult = operations['authLogin']['responses'][200]['content']['application/json'];
export type PaginatedUsers = operations['usersList']['responses'][200]['content']['application/json'];
export type UserStats = operations['usersStats']['responses'][200]['content']['application/json'];
export type Health = operations['healthCheck']['responses'][200]['content']['application/json'];
export type LoginSession = components['schemas']['LoginSessionDto'];

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: '管理员',
  editor: '编辑',
  viewer: '访客',
};
