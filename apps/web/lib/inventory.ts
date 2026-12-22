import type { OrderStatus, OrderType } from './types';

export const ORDER_TYPE_LABELS: Record<OrderType, string> = {
  inbound: '入库',
  outbound: '出库',
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  DRAFT: '草稿',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
};

export function formatOrderLines(lines: { productSku: string; quantity: number }[]): string {
  return lines.map((line) => `${line.productSku} × ${line.quantity}`).join('，');
}

// 流水数量带符号展示：入库 +N、出库 -N
export function formatStockDelta(quantity: number): string {
  return quantity > 0 ? `+${quantity}` : String(quantity);
}
