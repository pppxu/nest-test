import { HttpStatus, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  ERROR_CODES,
  MAX_STOCK_QUANTITY,
  type OrderStatus,
  type OrderType,
} from '@admin-lab/shared';
import type { Prisma } from '../generated/prisma/client';
import { ApiException } from '../common/api-exception';
import { AuditService } from '../audit/audit.service';
import type { AuditActor } from '../audit/audit.model';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateStockOrderDto,
  ListStockOrdersQueryDto,
} from './dto/stock-order.dto';
import {
  PaginatedStockOrders,
  StockOrderRecord,
  StockOrderWithRelations,
} from './inventory.model';

const ORDER_INCLUDE = {
  warehouse: true,
  lines: { include: { product: true }, orderBy: { id: 'asc' } },
} satisfies Prisma.StockOrderInclude;

function describeLines(lines: { product: { sku: string }; quantity: number }[]): string {
  return lines.map((line) => `${line.product.sku} × ${line.quantity}`).join('；');
}

@Injectable()
export class StockOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private toOrder(row: StockOrderWithRelations): StockOrderRecord {
    return {
      id: row.id,
      orderNo: row.orderNo,
      type: row.type as OrderType,
      status: row.status as OrderStatus,
      warehouseId: row.warehouseId,
      warehouseCode: row.warehouse.code,
      warehouseName: row.warehouse.name,
      remark: row.remark,
      createdByUsername: row.createdByUsername,
      createdAt: row.createdAt,
      completedAt: row.completedAt,
      completedByUsername: row.completedByUsername,
      cancelledAt: row.cancelledAt,
      cancelledByUsername: row.cancelledByUsername,
      lines: row.lines.map((line) => ({
        id: line.id,
        productId: line.productId,
        productSku: line.product.sku,
        productName: line.product.name,
        productUnit: line.product.unit,
        quantity: line.quantity,
      })),
    };
  }

  async findAll(query: ListStockOrdersQueryDto): Promise<PaginatedStockOrders> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;
    const where: Prisma.StockOrderWhereInput = {
      ...(query.type ? { type: query.type } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.warehouseId ? { warehouseId: query.warehouseId } : {}),
      ...(query.productId ? { lines: { some: { productId: query.productId } } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.stockOrder.findMany({
        where,
        include: ORDER_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.stockOrder.count({ where }),
    ]);
    return { items: rows.map((row) => this.toOrder(row)), total, page, pageSize };
  }

  async findOne(id: number): Promise<StockOrderRecord> {
    const row = await this.prisma.stockOrder.findUnique({ where: { id }, include: ORDER_INCLUDE });
    if (!row) {
      throw new ApiException(ERROR_CODES.STOCK_ORDER_NOT_FOUND, '库存单据不存在', HttpStatus.NOT_FOUND);
    }
    return this.toOrder(row);
  }

  async create(actor: AuditActor, dto: CreateStockOrderDto): Promise<StockOrderRecord> {
    const productIds = dto.lines.map((line) => line.productId);
    if (new Set(productIds).size !== productIds.length) {
      throw new ApiException(
        ERROR_CODES.VALIDATION_FAILED,
        '同一单据不能重复选择相同商品',
        HttpStatus.BAD_REQUEST,
      );
    }
    const remark = dto.remark?.trim() || null;
    return this.prisma.$transaction(async (tx) => {
      const warehouse = await tx.warehouse.findUnique({ where: { id: dto.warehouseId } });
      if (!warehouse) {
        throw new ApiException(ERROR_CODES.WAREHOUSE_NOT_FOUND, '仓库不存在', HttpStatus.NOT_FOUND);
      }
      if (!warehouse.active) {
        throw new ApiException(
          ERROR_CODES.MASTER_DATA_INACTIVE,
          `仓库 ${warehouse.code} 已停用`,
          HttpStatus.BAD_REQUEST,
        );
      }
      const products = await tx.product.findMany({ where: { id: { in: productIds } } });
      const productById = new Map(products.map((product) => [product.id, product]));
      const linesSummary = dto.lines.map((line) => {
        const product = productById.get(line.productId);
        if (!product) {
          throw new ApiException(ERROR_CODES.PRODUCT_NOT_FOUND, '商品不存在', HttpStatus.NOT_FOUND);
        }
        if (!product.active) {
          throw new ApiException(
            ERROR_CODES.MASTER_DATA_INACTIVE,
            `商品 ${product.sku} 已停用`,
            HttpStatus.BAD_REQUEST,
          );
        }
        return `${product.sku} × ${line.quantity}`;
      }).join('；');

      // 先占位创建拿到自增 id，再在同一事务内生成可读单号，避免并发重号
      const created = await tx.stockOrder.create({
        data: {
          orderNo: `tmp-${randomUUID()}`,
          type: dto.type,
          warehouseId: dto.warehouseId,
          remark,
          createdById: actor.id,
          createdByUsername: actor.username,
          lines: {
            create: dto.lines.map((line) => ({
              productId: line.productId,
              quantity: line.quantity,
            })),
          },
        },
      });
      const prefix = dto.type === 'inbound' ? 'IN' : 'OUT';
      const orderNo = `${prefix}-${String(created.id).padStart(6, '0')}`;
      const updated = await tx.stockOrder.update({
        where: { id: created.id },
        data: { orderNo },
        include: ORDER_INCLUDE,
      });
      await this.audit.record(tx, {
        actor,
        action: 'stock_order.create',
        targetType: 'stock_order',
        targetId: String(created.id),
        targetLabel: orderNo,
        changes: [
          { field: 'orderNo', after: orderNo },
          { field: 'type', after: dto.type },
          { field: 'warehouse', after: `${warehouse.code} ${warehouse.name}` },
          { field: 'lines', after: linesSummary },
          ...(remark ? [{ field: 'remark' as const, after: remark }] : []),
        ],
      });
      return this.toOrder(updated);
    });
  }

  async complete(actor: AuditActor, id: number): Promise<StockOrderRecord> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.stockOrder.findUnique({ where: { id }, include: ORDER_INCLUDE });
      if (!existing) {
        throw new ApiException(ERROR_CODES.STOCK_ORDER_NOT_FOUND, '库存单据不存在', HttpStatus.NOT_FOUND);
      }
      // 条件更新先取得写锁并确认仍为草稿，并发完成/取消只有一个能成功
      const claimed = await tx.stockOrder.updateMany({
        where: { id, status: 'DRAFT' },
        data: {
          status: 'COMPLETED',
          completedAt: new Date(),
          completedById: actor.id,
          completedByUsername: actor.username,
        },
      });
      if (claimed.count !== 1) {
        throw new ApiException(
          ERROR_CODES.ORDER_STATUS_INVALID,
          '仅草稿单据可以完成',
          HttpStatus.CONFLICT,
        );
      }
      for (const line of existing.lines) {
        let balanceAfter: number;
        if (existing.type === 'inbound') {
          // 拦截累加后超出 Prisma Int 上限的数量，避免数据库溢出变成 500
          const currentStock = await tx.stock.findUnique({
            where: {
              productId_warehouseId: { productId: line.productId, warehouseId: existing.warehouseId },
            },
          });
          if ((currentStock?.quantity ?? 0) + line.quantity > MAX_STOCK_QUANTITY) {
            throw new ApiException(
              ERROR_CODES.STOCK_LIMIT_EXCEEDED,
              `库存数量超过上限：${line.product.sku}`,
              HttpStatus.BAD_REQUEST,
            );
          }
          const stock = await tx.stock.upsert({
            where: {
              productId_warehouseId: { productId: line.productId, warehouseId: existing.warehouseId },
            },
            create: {
              productId: line.productId,
              warehouseId: existing.warehouseId,
              quantity: line.quantity,
            },
            update: { quantity: { increment: line.quantity } },
          });
          balanceAfter = stock.quantity;
        } else {
          // 条件扣减保证并发出库不会把库存扣成负数；不足时抛错让整张单据回滚
          const decremented = await tx.stock.updateMany({
            where: {
              productId: line.productId,
              warehouseId: existing.warehouseId,
              quantity: { gte: line.quantity },
            },
            data: { quantity: { decrement: line.quantity } },
          });
          if (decremented.count !== 1) {
            const current = await tx.stock.findUnique({
              where: {
                productId_warehouseId: { productId: line.productId, warehouseId: existing.warehouseId },
              },
            });
            throw new ApiException(
              ERROR_CODES.INSUFFICIENT_STOCK,
              `库存不足：${line.product.sku} 当前 ${current?.quantity ?? 0}，需要 ${line.quantity}`,
              HttpStatus.CONFLICT,
            );
          }
          const stock = await tx.stock.findUniqueOrThrow({
            where: {
              productId_warehouseId: { productId: line.productId, warehouseId: existing.warehouseId },
            },
          });
          balanceAfter = stock.quantity;
        }
        await tx.stockLedger.create({
          data: {
            orderId: existing.id,
            orderNo: existing.orderNo,
            type: existing.type,
            productId: line.productId,
            warehouseId: existing.warehouseId,
            quantity: existing.type === 'inbound' ? line.quantity : -line.quantity,
            balanceAfter,
            operatorId: actor.id,
            operatorUsername: actor.username,
          },
        });
      }
      await this.audit.record(tx, {
        actor,
        action: 'stock_order.complete',
        targetType: 'stock_order',
        targetId: String(existing.id),
        targetLabel: existing.orderNo,
        changes: [
          { field: 'status', before: 'DRAFT', after: 'COMPLETED' },
          { field: 'lines', after: describeLines(existing.lines) },
        ],
      });
      const fresh = await tx.stockOrder.findUniqueOrThrow({ where: { id }, include: ORDER_INCLUDE });
      return this.toOrder(fresh);
    });
  }

  async cancel(actor: AuditActor, id: number): Promise<StockOrderRecord> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.stockOrder.findUnique({ where: { id }, include: ORDER_INCLUDE });
      if (!existing) {
        throw new ApiException(ERROR_CODES.STOCK_ORDER_NOT_FOUND, '库存单据不存在', HttpStatus.NOT_FOUND);
      }
      const claimed = await tx.stockOrder.updateMany({
        where: { id, status: 'DRAFT' },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancelledById: actor.id,
          cancelledByUsername: actor.username,
        },
      });
      if (claimed.count !== 1) {
        throw new ApiException(
          ERROR_CODES.ORDER_STATUS_INVALID,
          '仅草稿单据可以取消',
          HttpStatus.CONFLICT,
        );
      }
      await this.audit.record(tx, {
        actor,
        action: 'stock_order.cancel',
        targetType: 'stock_order',
        targetId: String(existing.id),
        targetLabel: existing.orderNo,
        changes: [{ field: 'status', before: 'DRAFT', after: 'CANCELLED' }],
      });
      const fresh = await tx.stockOrder.findUniqueOrThrow({ where: { id }, include: ORDER_INCLUDE });
      return this.toOrder(fresh);
    });
  }
}
