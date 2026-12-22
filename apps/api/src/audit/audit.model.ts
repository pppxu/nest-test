import type { AuditAction, AuditTargetType } from '@admin-lab/shared';

// 审计变更项：before/after 记录普通字段的前后值；密码等敏感字段只给 changed 标记，不存值
export interface AuditChange {
  field: string;
  before?: string;
  after?: string;
  changed?: boolean;
}

// 操作者快照：来自已校验的登录会话，用户后续改名或删除不影响历史记录
export interface AuditActor {
  id: number;
  username: string;
}

export interface AuditRecordInput {
  actor: AuditActor;
  action: AuditAction;
  targetType: AuditTargetType;
  targetId?: string | null;
  targetLabel: string;
  changes: AuditChange[];
}

export interface AuditLogEntry {
  id: number;
  actorId: number;
  actorUsername: string;
  action: AuditAction;
  targetType: AuditTargetType;
  targetId: string | null;
  targetLabel: string;
  changes: AuditChange[];
  createdAt: Date;
}

export interface PaginatedAuditLogs {
  items: AuditLogEntry[];
  total: number;
  page: number;
  pageSize: number;
}
