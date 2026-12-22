import { describe, expect, it } from 'vitest';
import { AUDIT_ACTION_LABELS, formatAuditChange } from './audit';

describe('formatAuditChange', () => {
  it('展示普通字段的前后值并翻译角色', () => {
    expect(formatAuditChange({ field: 'name', before: '旧名', after: '新名' })).toBe(
      '姓名：旧名 → 新名',
    );
    expect(formatAuditChange({ field: 'role', before: 'viewer', after: 'editor' })).toBe(
      '角色：访客 → 编辑',
    );
  });

  it('新增与删除快照只展示单侧值', () => {
    expect(formatAuditChange({ field: 'username', after: 'alice' })).toBe('用户名：alice');
    expect(formatAuditChange({ field: 'role', before: 'editor' })).toBe('角色：编辑');
    expect(formatAuditChange({ field: 'revokedOtherSessions', after: '2' })).toBe(
      '退出其他会话数：2 个',
    );
  });

  it('敏感字段只显示已变更，不展示具体值', () => {
    expect(formatAuditChange({ field: 'password', changed: true })).toBe('密码：已变更');
  });

  it('未登记字段原样展示，未知角色值不翻译', () => {
    expect(formatAuditChange({ field: 'nickname', after: '昵称' })).toBe('nickname：昵称');
    expect(formatAuditChange({ field: 'role', before: 'custom', after: 'viewer' })).toBe(
      '角色：custom → 访客',
    );
  });

  it('库存相关字段翻译启用状态、单据类型与状态', () => {
    expect(formatAuditChange({ field: 'active', before: 'true', after: 'false' })).toBe(
      '启用状态：启用 → 停用',
    );
    expect(formatAuditChange({ field: 'type', after: 'inbound' })).toBe('单据类型：入库');
    expect(formatAuditChange({ field: 'status', before: 'DRAFT', after: 'COMPLETED' })).toBe(
      '状态：草稿 → 已完成',
    );
    expect(formatAuditChange({ field: 'orderNo', after: 'IN-000001' })).toBe('单号：IN-000001');
    expect(formatAuditChange({ field: 'warehouse', after: 'WH-EAST 华东仓' })).toBe(
      '仓库：WH-EAST 华东仓',
    );
    expect(AUDIT_ACTION_LABELS['stock_order.complete']).toBe('完成库存单据');
  });
});
