import { HttpStatus, Injectable } from '@nestjs/common';
import { ERROR_CODES } from '@admin-lab/shared';
import { Prisma, type Warehouse as WarehouseRow } from '../generated/prisma/client';
import { ApiException } from '../common/api-exception';
import { AuditService } from '../audit/audit.service';
import type { AuditActor, AuditChange } from '../audit/audit.model';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateWarehouseDto,
  ListWarehousesQueryDto,
  UpdateWarehouseDto,
} from './dto/master-data.dto';
import { PaginatedWarehouses, WarehouseRecord } from './inventory.model';

@Injectable()
export class WarehousesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private toWarehouse(row: WarehouseRow): WarehouseRecord {
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      active: row.active,
      createdAt: row.createdAt,
    };
  }

  async findAll(query: ListWarehousesQueryDto): Promise<PaginatedWarehouses> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;
    const keyword = query.search?.trim();
    const where: Prisma.WarehouseWhereInput = keyword
      ? { OR: [{ code: { contains: keyword } }, { name: { contains: keyword } }] }
      : {};

    const [rows, total] = await Promise.all([
      this.prisma.warehouse.findMany({
        where,
        orderBy: { id: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.warehouse.count({ where }),
    ]);

    return { items: rows.map((row) => this.toWarehouse(row)), total, page, pageSize };
  }

  async create(actor: AuditActor, dto: CreateWarehouseDto): Promise<WarehouseRecord> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.warehouse.findUnique({ where: { code: dto.code } });
        if (existing) {
          throw new ApiException(ERROR_CODES.WAREHOUSE_CODE_TAKEN, '仓库编码已存在', HttpStatus.CONFLICT);
        }
        const created = await tx.warehouse.create({
          data: {
            code: dto.code,
            name: dto.name,
            active: dto.active ?? true,
          },
        });
        await this.audit.record(tx, {
          actor,
          action: 'warehouse.create',
          targetType: 'warehouse',
          targetId: String(created.id),
          targetLabel: created.code,
          changes: [
            { field: 'code', after: created.code },
            { field: 'name', after: created.name },
            { field: 'active', after: String(created.active) },
          ],
        });
        return this.toWarehouse(created);
      });
    } catch (error) {
      // 并发创建同一仓库编码时由唯一索引兜底，统一映射为 409 而不是 500
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ApiException(ERROR_CODES.WAREHOUSE_CODE_TAKEN, '仓库编码已存在', HttpStatus.CONFLICT);
      }
      throw error;
    }
  }

  async update(actor: AuditActor, id: number, dto: UpdateWarehouseDto): Promise<WarehouseRecord> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.warehouse.findUnique({ where: { id } });
      if (!current) {
        throw new ApiException(ERROR_CODES.WAREHOUSE_NOT_FOUND, '仓库不存在', HttpStatus.NOT_FOUND);
      }
      const changes: AuditChange[] = [];
      const data: Prisma.WarehouseUpdateInput = {};
      if (dto.name !== undefined && dto.name !== current.name) {
        changes.push({ field: 'name', before: current.name, after: dto.name });
        data.name = dto.name;
      }
      if (dto.active !== undefined && dto.active !== current.active) {
        changes.push({ field: 'active', before: String(current.active), after: String(dto.active) });
        data.active = dto.active;
      }
      if (changes.length === 0) {
        return this.toWarehouse(current);
      }
      const updated = await tx.warehouse.update({ where: { id }, data });
      await this.audit.record(tx, {
        actor,
        action: 'warehouse.update',
        targetType: 'warehouse',
        targetId: String(id),
        targetLabel: current.code,
        changes,
      });
      return this.toWarehouse(updated);
    });
  }

  async remove(actor: AuditActor, id: number): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.warehouse.findUnique({ where: { id } });
      if (!current) {
        throw new ApiException(ERROR_CODES.WAREHOUSE_NOT_FOUND, '仓库不存在', HttpStatus.NOT_FOUND);
      }
      // 库存、单据或流水任一处引用都不允许删除，避免破坏历史记录
      const stockCount = await tx.stock.count({ where: { warehouseId: id } });
      const orderCount = stockCount === 0 ? await tx.stockOrder.count({ where: { warehouseId: id } }) : 0;
      const ledgerCount = stockCount === 0 && orderCount === 0
        ? await tx.stockLedger.count({ where: { warehouseId: id } })
        : 0;
      if (stockCount > 0 || orderCount > 0 || ledgerCount > 0) {
        throw new ApiException(
          ERROR_CODES.WAREHOUSE_IN_USE,
          '仓库已被库存或单据引用，无法删除',
          HttpStatus.CONFLICT,
        );
      }
      await tx.warehouse.delete({ where: { id } });
      await this.audit.record(tx, {
        actor,
        action: 'warehouse.delete',
        targetType: 'warehouse',
        targetId: String(id),
        targetLabel: current.code,
        changes: [
          { field: 'code', before: current.code },
          { field: 'name', before: current.name },
          { field: 'active', before: String(current.active) },
        ],
      });
    });
  }
}
