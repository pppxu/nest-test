import { ROLE_LABELS } from './types';
import type { AuditAction, AuditChange, AuditTargetType, UserRole } from './types';

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  'user.create': '新增用户',
  'user.update': '修改用户',
  'user.delete': '删除用户',
  'profile.update': '修改本人资料',
  'password.change': '修改密码',
  'session.revoke_others': '退出其他会话',
};

export const AUDIT_TARGET_TYPE_LABELS: Record<AuditTargetType, string> = {
  user: '用户',
  session: '会话',
};

// 审计字段标识到中文列名的映射；未登记字段原样展示，兼容后续新增动作
const AUDIT_FIELD_LABELS: Record<string, string> = {
  username: '用户名',
  name: '姓名',
  role: '角色',
  password: '密码',
  revokedOtherSessions: '退出其他会话数',
};

function displayValue(field: string, value: string): string {
  if (field === 'role') return ROLE_LABELS[value as UserRole] ?? value;
  if (field === 'revokedOtherSessions') return `${value} 个`;
  return value;
}

// 将单条变更格式化为一行文本；敏感字段只有 changed 标记，不展示任何具体值
export function formatAuditChange(change: AuditChange): string {
  const label = AUDIT_FIELD_LABELS[change.field] ?? change.field;
  if (change.changed) return `${label}：已变更`;
  if (change.before !== undefined && change.after !== undefined) {
    return `${label}：${displayValue(change.field, change.before)} → ${displayValue(change.field, change.after)}`;
  }
  if (change.after !== undefined) {
    return `${label}：${displayValue(change.field, change.after)}`;
  }
  if (change.before !== undefined) {
    return `${label}：${displayValue(change.field, change.before)}`;
  }
  return label;
}
