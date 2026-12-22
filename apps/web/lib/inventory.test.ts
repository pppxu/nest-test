import { describe, expect, it } from 'vitest';
import {
  ORDER_STATUS_LABELS,
  ORDER_TYPE_LABELS,
  formatOrderLines,
  formatStockDelta,
} from './inventory';

describe('库存展示格式化', () => {
  it('单据类型与状态使用中文标签', () => {
    expect(ORDER_TYPE_LABELS).toEqual({ inbound: '入库', outbound: '出库' });
    expect(ORDER_STATUS_LABELS).toEqual({ DRAFT: '草稿', COMPLETED: '已完成', CANCELLED: '已取消' });
  });

  it('明细按 SKU × 数量拼接', () => {
    expect(formatOrderLines([
      { productSku: 'SKU-A', quantity: 10 },
      { productSku: 'SKU-B', quantity: 3 },
    ])).toBe('SKU-A × 10，SKU-B × 3');
  });

  it('流水数量入库带加号、出库保留负号', () => {
    expect(formatStockDelta(10)).toBe('+10');
    expect(formatStockDelta(-3)).toBe('-3');
    expect(formatStockDelta(0)).toBe('0');
  });
});
