import type { UserRole } from '@admin-lab/shared';
import type { components, operations } from './generated/api';

export type {
  AuditAction,
  AuditTargetType,
  ErrorCode,
  OrderStatus,
  OrderType,
  Permission,
  UserRole,
} from '@admin-lab/shared';
export type User = components['schemas']['PublicUserDto'];
export type CurrentUser = components['schemas']['CurrentUserDto'];
export type LoginResult = operations['authLogin']['responses'][200]['content']['application/json'];
export type PaginatedUsers = operations['usersList']['responses'][200]['content']['application/json'];
export type UserStats = operations['usersStats']['responses'][200]['content']['application/json'];
export type Health = operations['healthCheck']['responses'][200]['content']['application/json'];
export type LoginSession = components['schemas']['LoginSessionDto'];
export type AuditLog = components['schemas']['AuditLogDto'];
export type AuditChange = components['schemas']['AuditChangeDto'];
export type PaginatedAuditLogs = operations['auditLogsList']['responses'][200]['content']['application/json'];
export type Product = components['schemas']['ProductDto'];
export type PaginatedProducts = operations['inventoryProductsList']['responses'][200]['content']['application/json'];
export type Warehouse = components['schemas']['WarehouseDto'];
export type PaginatedWarehouses = operations['inventoryWarehousesList']['responses'][200]['content']['application/json'];
export type StockItem = components['schemas']['StockItemDto'];
export type PaginatedStock = operations['inventoryStockList']['responses'][200]['content']['application/json'];
export type StockOrderLine = components['schemas']['StockOrderLineDto'];
export type StockOrder = components['schemas']['StockOrderDto'];
export type PaginatedStockOrders = operations['inventoryOrdersList']['responses'][200]['content']['application/json'];
export type StockLedger = components['schemas']['StockLedgerDto'];
export type PaginatedStockLedger = operations['inventoryLedgerList']['responses'][200]['content']['application/json'];

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: '管理员',
  editor: '编辑',
  viewer: '访客',
};
