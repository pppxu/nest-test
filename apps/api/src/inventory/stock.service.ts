import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ListLedgerQueryDto, ListStockQueryDto } from './dto/stock.dto';
import {
  PaginatedStock,
  PaginatedStockLedger,
  StockItemRecord,
  StockLedgerRecord,
} from './inventory.model';

@Injectable()
export class StockService {
  constructor(private readonly prisma: PrismaService) {}

  async listStock(query: ListStockQueryDto): Promise<PaginatedStock> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;
    const where: Prisma.StockWhereInput = {
      ...(query.productId ? { productId: query.productId } : {}),
      ...(query.warehouseId ? { warehouseId: query.warehouseId } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.stock.findMany({
        where,
        include: { product: true, warehouse: true },
        orderBy: [{ productId: 'asc' }, { warehouseId: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.stock.count({ where }),
    ]);
    const items: StockItemRecord[] = rows.map((row) => ({
      id: row.id,
      productId: row.productId,
      productSku: row.product.sku,
      productName: row.product.name,
      productUnit: row.product.unit,
      warehouseId: row.warehouseId,
      warehouseCode: row.warehouse.code,
      warehouseName: row.warehouse.name,
      quantity: row.quantity,
      updatedAt: row.updatedAt,
    }));
    return { items, total, page, pageSize };
  }

  async listLedger(query: ListLedgerQueryDto): Promise<PaginatedStockLedger> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;
    const where: Prisma.StockLedgerWhereInput = {
      ...(query.type ? { type: query.type } : {}),
      ...(query.productId ? { productId: query.productId } : {}),
      ...(query.warehouseId ? { warehouseId: query.warehouseId } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.stockLedger.findMany({
        where,
        include: { product: true, warehouse: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.stockLedger.count({ where }),
    ]);
    const items: StockLedgerRecord[] = rows.map((row) => ({
      id: row.id,
      orderId: row.orderId,
      orderNo: row.orderNo,
      type: row.type as StockLedgerRecord['type'],
      productId: row.productId,
      productSku: row.product.sku,
      productName: row.product.name,
      productUnit: row.product.unit,
      warehouseId: row.warehouseId,
      warehouseCode: row.warehouse.code,
      warehouseName: row.warehouse.name,
      quantity: row.quantity,
      balanceAfter: row.balanceAfter,
      operatorUsername: row.operatorUsername,
      createdAt: row.createdAt,
    }));
    return { items, total, page, pageSize };
  }
}
