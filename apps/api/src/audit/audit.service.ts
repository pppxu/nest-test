import { Injectable } from '@nestjs/common';
import type { AuditAction, AuditTargetType } from '@admin-lab/shared';
import type { AuditLog as AuditLogRow, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ListAuditLogsQueryDto } from './dto/list-audit-logs-query.dto';
import type {
  AuditChange,
  AuditLogEntry,
  AuditRecordInput,
  PaginatedAuditLogs,
} from './audit.model';

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  // 写入必须复用业务事务的 tx：业务失败回滚时不得留下审计记录，反之亦然
  async record(tx: Prisma.TransactionClient, entry: AuditRecordInput): Promise<void> {
    await tx.auditLog.create({
      data: {
        actorId: entry.actor.id,
        actorUsername: entry.actor.username,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId ?? null,
        targetLabel: entry.targetLabel,
        changes: JSON.stringify(entry.changes),
      },
    });
  }

  async findAll(query: ListAuditLogsQueryDto): Promise<PaginatedAuditLogs> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;
    const actor = query.actor?.trim();

    const where: Prisma.AuditLogWhereInput = {
      ...(query.action ? { action: query.action } : {}),
      ...(query.targetType ? { targetType: query.targetType } : {}),
      ...(actor ? { actorUsername: { contains: actor } } : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        // 同一毫秒内按 id 倒序兜底，保证分页顺序稳定
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.toEntry(row)),
      total,
      page,
      pageSize,
    };
  }

  private toEntry(row: AuditLogRow): AuditLogEntry {
    return {
      id: row.id,
      actorId: row.actorId,
      actorUsername: row.actorUsername,
      action: row.action as AuditAction,
      targetType: row.targetType as AuditTargetType,
      targetId: row.targetId,
      targetLabel: row.targetLabel,
      changes: JSON.parse(row.changes) as AuditChange[],
      createdAt: row.createdAt,
    };
  }
}
