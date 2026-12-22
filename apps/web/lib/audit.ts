import { ORDER_STATUS_LABELS, ORDER_TYPE_LABELS } from './inventory';
import { ROLE_LABELS } from './types';
import type {
  AuditAction,
  AuditChange,
  AuditTargetType,
  OrderStatus,
  OrderType,
  UserRole,
} from './types';

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  'user.create': '新增用户',
  'user.update': '修改用户',
  'user.delete': '删除用户',
  'profile.update': '修改本人资料',
  'password.change': '修改密码',
  'session.revoke_others': '退出其他会话',
  'product.create': '新增商品',
  'product.update': '修改商品',
  'product.delete': '删除商品',
  'warehouse.create': '新增仓库',
  'warehouse.update': '修改仓库',
  'warehouse.delete': '删除仓库',
  'stock_order.create': '创建库存单据',
  'stock_order.complete': '完成库存单据',
  'stock_order.cancel': '取消库存单据',
};

export const AUDIT_TARGET_TYPE_LABELS: Record<AuditTargetType, string> = {
  user: '用户',
  session: '会话',
  product: '商品',
  warehouse: '仓库',
  stock_order: '库存单据',
};

// 审计字段标识到中文列名的映射；未登记字段原样展示，兼容后续新增动作
const AUDIT_FIELD_LABELS: Record<string, string> = {
  username: '用户名',
  name: '姓名',
  role: '角色',
  password: '密码',
  revokedOtherSessions: '退出其他会话数',
  sku: 'SKU',
  unit: '单位',
  active: '启用状态',
  code: '仓库编码',
  orderNo: '单号',
  type: '单据类型',
  warehouse: '仓库',
  lines: '明细',
  status: '状态',
  remark: '备注',
};

function displayValue(field: string, value: string): string {
  if (field === 'role') return ROLE_LABELS[value as UserRole] ?? value;
  if (field === 'revokedOtherSessions') return `${value} 个`;
  if (field === 'active') {
    if (value === 'true') return '启用';
    if (value === 'false') return '停用';
    return value;
  }
  if (field === 'type') return ORDER_TYPE_LABELS[value as OrderType] ?? value;
  if (field === 'status') return ORDER_STATUS_LABELS[value as OrderStatus] ?? value;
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
