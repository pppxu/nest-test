import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  AUDIT_ACTIONS,
  AUDIT_TARGET_TYPES,
  ERROR_CODES,
  ORDER_STATUSES,
  ORDER_TYPES,
  PERMISSIONS,
  USER_ROLES,
  type AuditAction,
  type AuditTargetType,
  type ErrorCode,
  type OrderStatus,
  type OrderType,
  type Permission,
  type UserRole,
} from '@admin-lab/shared';

// 只描述可公开的响应字段；密码哈希与访问/刷新 token 均不进入契约。
export class PublicUserDto {
  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  id: number;

  @ApiProperty({ type: String })
  username: string;

  @ApiProperty({ type: String })
  name: string;

  @ApiProperty({ enum: USER_ROLES, enumName: 'UserRole' })
  role: UserRole;

  // 服务层返回 Date，HTTP JSON 序列化后是 ISO 字符串。
  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

export class CurrentUserDto extends PublicUserDto {
  @ApiProperty({ enum: [...PERMISSIONS], enumName: 'Permission', isArray: true })
  permissions: Permission[];
}

export class LoginSessionDto {
  @ApiProperty({ type: String })
  id: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  expiresAt: Date;

  @ApiProperty({ type: Boolean })
  current: boolean;
}

export class LoginResultDto {
  @ApiProperty({ type: () => CurrentUserDto })
  user: CurrentUserDto;
}

export class PaginatedUsersDto {
  @ApiProperty({ type: () => PublicUserDto, isArray: true })
  items: PublicUserDto[];

  @ApiProperty({ type: Number, format: 'int32', minimum: 0 })
  total: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  page: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1, maximum: 100 })
  pageSize: number;
}

export class UserStatsDto {
  @ApiProperty({ type: Number, format: 'int32', minimum: 0 })
  total: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 0 })
  admin: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 0 })
  editor: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 0 })
  viewer: number;
}

export class HealthDto {
  @ApiProperty({ type: String, example: 'ok' })
  status: string;

  @ApiProperty({ type: String, format: 'date-time' })
  time: string;
}

export class AuditChangeDto {
  @ApiProperty({ type: String, description: '变更字段名' })
  field: string;

  @ApiPropertyOptional({ type: String, description: '变更前的值（敏感字段不返回）' })
  before?: string;

  @ApiPropertyOptional({ type: String, description: '变更后的值（敏感字段不返回）' })
  after?: string;

  @ApiPropertyOptional({ type: Boolean, description: '敏感字段仅标记已变更，不记录内容' })
  changed?: boolean;
}

export class AuditLogDto {
  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  id: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1, description: '操作者用户 id 快照' })
  actorId: number;

  @ApiProperty({ type: String, description: '操作者用户名快照' })
  actorUsername: string;

  @ApiProperty({ enum: [...AUDIT_ACTIONS], enumName: 'AuditAction' })
  action: AuditAction;

  @ApiProperty({ enum: [...AUDIT_TARGET_TYPES], enumName: 'AuditTargetType' })
  targetType: AuditTargetType;

  @ApiProperty({ type: String, nullable: true, description: '操作对象标识（用户 id 等），会话类操作可为空' })
  targetId: string | null;

  @ApiProperty({ type: String, description: '操作对象可读名称快照' })
  targetLabel: string;

  @ApiProperty({ type: () => AuditChangeDto, isArray: true })
  changes: AuditChangeDto[];

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

export class PaginatedAuditLogsDto {
  @ApiProperty({ type: () => AuditLogDto, isArray: true })
  items: AuditLogDto[];

  @ApiProperty({ type: Number, format: 'int32', minimum: 0 })
  total: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  page: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1, maximum: 100 })
  pageSize: number;
}

export class ProductDto {
  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  id: number;

  @ApiProperty({ type: String })
  sku: string;

  @ApiProperty({ type: String })
  name: string;

  @ApiProperty({ type: String })
  unit: string;

  @ApiProperty({ type: Boolean })
  active: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

export class PaginatedProductsDto {
  @ApiProperty({ type: () => ProductDto, isArray: true })
  items: ProductDto[];

  @ApiProperty({ type: Number, format: 'int32', minimum: 0 })
  total: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  page: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1, maximum: 100 })
  pageSize: number;
}

export class WarehouseDto {
  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  id: number;

  @ApiProperty({ type: String })
  code: string;

  @ApiProperty({ type: String })
  name: string;

  @ApiProperty({ type: Boolean })
  active: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

export class PaginatedWarehousesDto {
  @ApiProperty({ type: () => WarehouseDto, isArray: true })
  items: WarehouseDto[];

  @ApiProperty({ type: Number, format: 'int32', minimum: 0 })
  total: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  page: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1, maximum: 100 })
  pageSize: number;
}

export class StockItemDto {
  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  id: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  productId: number;

  @ApiProperty({ type: String })
  productSku: string;

  @ApiProperty({ type: String })
  productName: string;

  @ApiProperty({ type: String })
  productUnit: string;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  warehouseId: number;

  @ApiProperty({ type: String })
  warehouseCode: string;

  @ApiProperty({ type: String })
  warehouseName: string;

  @ApiProperty({ type: Number, format: 'int32', minimum: 0 })
  quantity: number;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;
}

export class PaginatedStockDto {
  @ApiProperty({ type: () => StockItemDto, isArray: true })
  items: StockItemDto[];

  @ApiProperty({ type: Number, format: 'int32', minimum: 0 })
  total: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  page: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1, maximum: 100 })
  pageSize: number;
}

export class StockOrderLineDto {
  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  id: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  productId: number;

  @ApiProperty({ type: String })
  productSku: string;

  @ApiProperty({ type: String })
  productName: string;

  @ApiProperty({ type: String })
  productUnit: string;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  quantity: number;
}

export class StockOrderDto {
  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  id: number;

  @ApiProperty({ type: String })
  orderNo: string;

  @ApiProperty({ enum: [...ORDER_TYPES], enumName: 'OrderType' })
  type: OrderType;

  @ApiProperty({ enum: [...ORDER_STATUSES], enumName: 'OrderStatus' })
  status: OrderStatus;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  warehouseId: number;

  @ApiProperty({ type: String })
  warehouseCode: string;

  @ApiProperty({ type: String })
  warehouseName: string;

  @ApiProperty({ type: String, nullable: true })
  remark: string | null;

  @ApiProperty({ type: String })
  createdByUsername: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  completedAt: Date | null;

  @ApiProperty({ type: String, nullable: true })
  completedByUsername: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  cancelledAt: Date | null;

  @ApiProperty({ type: String, nullable: true })
  cancelledByUsername: string | null;

  @ApiProperty({ type: () => StockOrderLineDto, isArray: true })
  lines: StockOrderLineDto[];
}

export class PaginatedStockOrdersDto {
  @ApiProperty({ type: () => StockOrderDto, isArray: true })
  items: StockOrderDto[];

  @ApiProperty({ type: Number, format: 'int32', minimum: 0 })
  total: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  page: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1, maximum: 100 })
  pageSize: number;
}

export class StockLedgerDto {
  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  id: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  orderId: number;

  @ApiProperty({ type: String })
  orderNo: string;

  @ApiProperty({ enum: [...ORDER_TYPES], enumName: 'OrderType' })
  type: OrderType;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  productId: number;

  @ApiProperty({ type: String })
  productSku: string;

  @ApiProperty({ type: String })
  productName: string;

  @ApiProperty({ type: String })
  productUnit: string;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  warehouseId: number;

  @ApiProperty({ type: String })
  warehouseCode: string;

  @ApiProperty({ type: String })
  warehouseName: string;

  @ApiProperty({ type: Number, format: 'int32', description: '带符号变动数量：入库为正、出库为负' })
  quantity: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 0, description: '本次变动后的库存余额' })
  balanceAfter: number;

  @ApiProperty({ type: String })
  operatorUsername: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

export class PaginatedStockLedgerDto {
  @ApiProperty({ type: () => StockLedgerDto, isArray: true })
  items: StockLedgerDto[];

  @ApiProperty({ type: Number, format: 'int32', minimum: 0 })
  total: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  page: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1, maximum: 100 })
  pageSize: number;
}

export class ApiErrorDto {
  @ApiProperty({ enum: Object.values(ERROR_CODES), enumName: 'ErrorCode' })
  code: ErrorCode;

  @ApiProperty({ type: String })
  message: string;

  @ApiProperty({ type: Number, format: 'int32' })
  statusCode: number;
}
