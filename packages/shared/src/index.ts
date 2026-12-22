// 前后端共享的领域常量与错误码；API 契约由后端 OpenAPI 生成。

export type UserRole = 'admin' | 'editor' | 'viewer';

// 角色合法取值，后端 DTO 校验与前端 Zod 规则共用
export const USER_ROLES: UserRole[] = ['admin', 'editor', 'viewer'];

export const AUTH_COOKIE_NAME = 'admin_lab_token';
export const REFRESH_COOKIE_NAME = 'admin_lab_refresh';

export const PERMISSIONS = [
  'users:read',
  'users:stats',
  'users:create',
  'users:update',
  'users:delete',
  'users:role:update',
  'audit:read',
  'inventory:read',
  'inventory:manage',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  admin: PERMISSIONS,
  editor: ['users:read', 'users:stats', 'inventory:read'],
  viewer: ['users:read', 'users:stats', 'inventory:read'],
};

// 操作审计动作与对象类型：后端 DTO 校验、查询筛选与前端展示共用
export const AUDIT_ACTIONS = [
  'user.create',
  'user.update',
  'user.delete',
  'profile.update',
  'password.change',
  'session.revoke_others',
  'product.create',
  'product.update',
  'product.delete',
  'warehouse.create',
  'warehouse.update',
  'warehouse.delete',
  'stock_order.create',
  'stock_order.complete',
  'stock_order.cancel',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_TARGET_TYPES = ['user', 'session', 'product', 'warehouse', 'stock_order'] as const;
export type AuditTargetType = (typeof AUDIT_TARGET_TYPES)[number];

// 库存单据类型与状态：DTO 校验与前端展示共用
export const ORDER_TYPES = ['inbound', 'outbound'] as const;
export type OrderType = (typeof ORDER_TYPES)[number];

export const ORDER_STATUSES = ['DRAFT', 'COMPLETED', 'CANCELLED'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

// 单行数量上限与库存总量上限（对齐 Prisma Int 32 位范围，避免溢出变成 500）
export const MAX_ORDER_LINE_QUANTITY = 1_000_000;
export const MAX_STOCK_QUANTITY = 2_147_483_647;

// 机器可读的业务错误码，前端可据此做分支判断；通用 HTTP 错误用状态码对应的默认码
export const ERROR_CODES = {
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  TOKEN_INVALID: 'TOKEN_INVALID',
  REFRESH_TOKEN_INVALID: 'REFRESH_TOKEN_INVALID',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  CURRENT_PASSWORD_INVALID: 'CURRENT_PASSWORD_INVALID',
  FORBIDDEN: 'FORBIDDEN',
  USER_NOT_FOUND: 'USER_NOT_FOUND',
  USERNAME_TAKEN: 'USERNAME_TAKEN',
  ADMIN_PROTECTED: 'ADMIN_PROTECTED',
  PRODUCT_NOT_FOUND: 'PRODUCT_NOT_FOUND',
  PRODUCT_IN_USE: 'PRODUCT_IN_USE',
  SKU_TAKEN: 'SKU_TAKEN',
  WAREHOUSE_NOT_FOUND: 'WAREHOUSE_NOT_FOUND',
  WAREHOUSE_IN_USE: 'WAREHOUSE_IN_USE',
  WAREHOUSE_CODE_TAKEN: 'WAREHOUSE_CODE_TAKEN',
  MASTER_DATA_INACTIVE: 'MASTER_DATA_INACTIVE',
  STOCK_ORDER_NOT_FOUND: 'STOCK_ORDER_NOT_FOUND',
  ORDER_STATUS_INVALID: 'ORDER_STATUS_INVALID',
  INSUFFICIENT_STOCK: 'INSUFFICIENT_STOCK',
  STOCK_LIMIT_EXCEEDED: 'STOCK_LIMIT_EXCEEDED',
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  BAD_REQUEST: 'BAD_REQUEST',
  NOT_FOUND: 'NOT_FOUND',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];
