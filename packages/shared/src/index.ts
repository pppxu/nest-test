// 前后端共享的领域常量、错误码与 API 契约类型（改这里两边同步生效）

export type UserRole = 'admin' | 'editor' | 'viewer';

// 角色合法取值，后端 DTO 校验与前端 Zod 规则共用
export const USER_ROLES: UserRole[] = ['admin', 'editor', 'viewer'];

// 接口返回的用户信息（createdAt 为 ISO 字符串，不含 passwordHash）
export interface User {
  id: number;
  username: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

export interface LoginResult {
  user: User;
}

export interface PaginatedUsers {
  items: User[];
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

export interface Health {
  status: string;
  time: string;
}

// 机器可读的业务错误码，前端可据此做分支判断；通用 HTTP 错误用状态码对应的默认码
export const ERROR_CODES = {
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  TOKEN_INVALID: 'TOKEN_INVALID',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  FORBIDDEN: 'FORBIDDEN',
  USER_NOT_FOUND: 'USER_NOT_FOUND',
  USERNAME_TAKEN: 'USERNAME_TAKEN',
  ADMIN_PROTECTED: 'ADMIN_PROTECTED',
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  BAD_REQUEST: 'BAD_REQUEST',
  NOT_FOUND: 'NOT_FOUND',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

// 统一错误响应体：{ code, message, statusCode }
export interface ApiErrorBody {
  code: string;
  message: string;
  statusCode: number;
}
