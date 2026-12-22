import type { OrderStatus, OrderType } from '@admin-lab/shared';
import type { Prisma } from '../generated/prisma/client';

export interface ProductRecord {
  id: number;
  sku: string;
  name: string;
  unit: string;
  active: boolean;
  createdAt: Date;
}

export interface PaginatedProducts {
  items: ProductRecord[];
  total: number;
  page: number;
  pageSize: number;
}

export interface WarehouseRecord {
  id: number;
  code: string;
  name: string;
  active: boolean;
  createdAt: Date;
}

export interface PaginatedWarehouses {
  items: WarehouseRecord[];
  total: number;
  page: number;
  pageSize: number;
}

export interface StockItemRecord {
  id: number;
  productId: number;
  productSku: string;
  productName: string;
  productUnit: string;
  warehouseId: number;
  warehouseCode: string;
  warehouseName: string;
  quantity: number;
  updatedAt: Date;
}

export interface PaginatedStock {
  items: StockItemRecord[];
  total: number;
  page: number;
  pageSize: number;
}

export interface StockOrderLineRecord {
  id: number;
  productId: number;
  productSku: string;
  productName: string;
  productUnit: string;
  quantity: number;
}

export interface StockOrderRecord {
  id: number;
  orderNo: string;
  type: OrderType;
  status: OrderStatus;
  warehouseId: number;
  warehouseCode: string;
  warehouseName: string;
  remark: string | null;
  createdByUsername: string;
  createdAt: Date;
  completedAt: Date | null;
  completedByUsername: string | null;
  cancelledAt: Date | null;
  cancelledByUsername: string | null;
  lines: StockOrderLineRecord[];
}

export interface PaginatedStockOrders {
  items: StockOrderRecord[];
  total: number;
  page: number;
  pageSize: number;
}

export interface StockLedgerRecord {
  id: number;
  orderId: number;
  orderNo: string;
  type: OrderType;
  productId: number;
  productSku: string;
  productName: string;
  productUnit: string;
  warehouseId: number;
  warehouseCode: string;
  warehouseName: string;
  quantity: number;
  balanceAfter: number;
  operatorUsername: string;
  createdAt: Date;
}

export interface PaginatedStockLedger {
  items: StockLedgerRecord[];
  total: number;
  page: number;
  pageSize: number;
}

export type StockOrderWithRelations = Prisma.StockOrderGetPayload<{
  include: { warehouse: true; lines: { include: { product: true } } };
}>;

export type StockLedgerWithRelations = Prisma.StockLedgerGetPayload<{
  include: { product: true; warehouse: true };
}>;
