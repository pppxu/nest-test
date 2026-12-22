import { HttpStatus, Injectable } from '@nestjs/common';
import { ERROR_CODES } from '@admin-lab/shared';
import { Prisma, type Product as ProductRow } from '../generated/prisma/client';
import { ApiException } from '../common/api-exception';
import { AuditService } from '../audit/audit.service';
import type { AuditActor, AuditChange } from '../audit/audit.model';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateProductDto,
  ListProductsQueryDto,
  UpdateProductDto,
} from './dto/master-data.dto';
import { PaginatedProducts, ProductRecord } from './inventory.model';

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private toProduct(row: ProductRow): ProductRecord {
    return {
      id: row.id,
      sku: row.sku,
      name: row.name,
      unit: row.unit,
      active: row.active,
      createdAt: row.createdAt,
    };
  }

  async findAll(query: ListProductsQueryDto): Promise<PaginatedProducts> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;
    const keyword = query.search?.trim();
    const where: Prisma.ProductWhereInput = keyword
      ? { OR: [{ sku: { contains: keyword } }, { name: { contains: keyword } }] }
      : {};

    const [rows, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        orderBy: { id: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.product.count({ where }),
    ]);

    return { items: rows.map((row) => this.toProduct(row)), total, page, pageSize };
  }

  async create(actor: AuditActor, dto: CreateProductDto): Promise<ProductRecord> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.product.findUnique({ where: { sku: dto.sku } });
        if (existing) {
          throw new ApiException(ERROR_CODES.SKU_TAKEN, 'SKU 已存在', HttpStatus.CONFLICT);
        }
        const created = await tx.product.create({
          data: {
            sku: dto.sku,
            name: dto.name,
            unit: dto.unit,
            active: dto.active ?? true,
          },
        });
        await this.audit.record(tx, {
          actor,
          action: 'product.create',
          targetType: 'product',
          targetId: String(created.id),
          targetLabel: created.sku,
          changes: [
            { field: 'sku', after: created.sku },
            { field: 'name', after: created.name },
            { field: 'unit', after: created.unit },
            { field: 'active', after: String(created.active) },
          ],
        });
        return this.toProduct(created);
      });
    } catch (error) {
      // 并发创建同一 SKU 时由唯一索引兜底，统一映射为 409 而不是 500
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ApiException(ERROR_CODES.SKU_TAKEN, 'SKU 已存在', HttpStatus.CONFLICT);
      }
      throw error;
    }
  }

  async update(actor: AuditActor, id: number, dto: UpdateProductDto): Promise<ProductRecord> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.product.findUnique({ where: { id } });
      if (!current) {
        throw new ApiException(ERROR_CODES.PRODUCT_NOT_FOUND, '商品不存在', HttpStatus.NOT_FOUND);
      }
      const changes: AuditChange[] = [];
      const data: Prisma.ProductUpdateInput = {};
      if (dto.name !== undefined && dto.name !== current.name) {
        changes.push({ field: 'name', before: current.name, after: dto.name });
        data.name = dto.name;
      }
      if (dto.unit !== undefined && dto.unit !== current.unit) {
        changes.push({ field: 'unit', before: current.unit, after: dto.unit });
        data.unit = dto.unit;
      }
      if (dto.active !== undefined && dto.active !== current.active) {
        changes.push({ field: 'active', before: String(current.active), after: String(dto.active) });
        data.active = dto.active;
      }
      if (changes.length === 0) {
        return this.toProduct(current);
      }
      const updated = await tx.product.update({ where: { id }, data });
      await this.audit.record(tx, {
        actor,
        action: 'product.update',
        targetType: 'product',
        targetId: String(id),
        targetLabel: current.sku,
        changes,
      });
      return this.toProduct(updated);
    });
  }

  async remove(actor: AuditActor, id: number): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.product.findUnique({ where: { id } });
      if (!current) {
        throw new ApiException(ERROR_CODES.PRODUCT_NOT_FOUND, '商品不存在', HttpStatus.NOT_FOUND);
      }
      // 库存、单据明细或流水任一处引用都不允许删除，避免破坏历史记录
      const stockCount = await tx.stock.count({ where: { productId: id } });
      const lineCount = stockCount === 0 ? await tx.stockOrderLine.count({ where: { productId: id } }) : 0;
      const ledgerCount = stockCount === 0 && lineCount === 0
        ? await tx.stockLedger.count({ where: { productId: id } })
        : 0;
      if (stockCount > 0 || lineCount > 0 || ledgerCount > 0) {
        throw new ApiException(
          ERROR_CODES.PRODUCT_IN_USE,
          '商品已被库存或单据引用，无法删除',
          HttpStatus.CONFLICT,
        );
      }
      await tx.product.delete({ where: { id } });
      await this.audit.record(tx, {
        actor,
        action: 'product.delete',
        targetType: 'product',
        targetId: String(id),
        targetLabel: current.sku,
        changes: [
          { field: 'sku', before: current.sku },
          { field: 'name', before: current.name },
          { field: 'unit', before: current.unit },
          { field: 'active', before: String(current.active) },
        ],
      });
    });
  }
}
