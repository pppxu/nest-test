import { describe, expect, it } from 'vitest';
import {
  auditLogsQueryPath,
  productsQueryPath,
  stockLedgerQueryPath,
  stockOrdersQueryPath,
  stockQueryPath,
  usersQueryPath,
  warehousesQueryPath,
} from './queries';

describe('usersQueryPath', () => {
  it('默认只带分页参数', () => {
    expect(usersQueryPath({ page: 1, pageSize: 10, search: '', role: '' })).toBe(
      '/users?page=1&pageSize=10',
    );
  });

  it('附带搜索和角色筛选并正确编码', () => {
    const path = usersQueryPath({
      page: 2,
      pageSize: 20,
      search: '张 三',
      role: 'editor',
    });
    const url = new URL(`http://localhost${path}`);
    expect(url.pathname).toBe('/users');
    expect(url.searchParams.get('page')).toBe('2');
    expect(url.searchParams.get('pageSize')).toBe('20');
    expect(url.searchParams.get('search')).toBe('张 三');
    expect(url.searchParams.get('role')).toBe('editor');
  });
});

describe('auditLogsQueryPath', () => {
  it('默认只带分页参数', () => {
    expect(
      auditLogsQueryPath({ page: 1, pageSize: 10, action: '', targetType: '', actor: '' }),
    ).toBe('/audit-logs?page=1&pageSize=10');
  });

  it('附带动作、对象类型和操作者并正确编码', () => {
    const path = auditLogsQueryPath({
      page: 2,
      pageSize: 20,
      action: 'session.revoke_others',
      targetType: 'session',
      actor: '张 三',
    });
    const url = new URL(`http://localhost${path}`);
    expect(url.pathname).toBe('/audit-logs');
    expect(url.searchParams.get('page')).toBe('2');
    expect(url.searchParams.get('pageSize')).toBe('20');
    expect(url.searchParams.get('action')).toBe('session.revoke_others');
    expect(url.searchParams.get('targetType')).toBe('session');
    expect(url.searchParams.get('actor')).toBe('张 三');
  });
});

describe('库存查询路径', () => {
  it('商品与仓库默认只带分页，搜索词正确编码', () => {
    expect(productsQueryPath({ page: 1, pageSize: 10, search: '' }))
      .toBe('/inventory/products?page=1&pageSize=10');
    const warehouses = new URL(`http://localhost${warehousesQueryPath({ page: 2, pageSize: 20, search: '仓 库' })}`);
    expect(warehouses.pathname).toBe('/inventory/warehouses');
    expect(warehouses.searchParams.get('page')).toBe('2');
    expect(warehouses.searchParams.get('pageSize')).toBe('20');
    expect(warehouses.searchParams.get('search')).toBe('仓 库');
  });

  it('库存、单据与流水带筛选参数并省略空值', () => {
    expect(stockQueryPath({ page: 1, pageSize: 10 })).toBe('/inventory/stock?page=1&pageSize=10');
    const stock = new URL(`http://localhost${stockQueryPath({ page: 2, pageSize: 5, productId: 3, warehouseId: 4 })}`);
    expect(stock.pathname).toBe('/inventory/stock');
    expect(stock.searchParams.get('productId')).toBe('3');
    expect(stock.searchParams.get('warehouseId')).toBe('4');

    const orders = new URL(`http://localhost${stockOrdersQueryPath({
      page: 1, pageSize: 10, type: 'outbound', status: 'DRAFT', warehouseId: 2, productId: 9,
    })}`);
    expect(orders.pathname).toBe('/inventory/orders');
    expect(orders.searchParams.get('type')).toBe('outbound');
    expect(orders.searchParams.get('status')).toBe('DRAFT');
    expect(orders.searchParams.get('warehouseId')).toBe('2');
    expect(orders.searchParams.get('productId')).toBe('9');

    const ledger = new URL(`http://localhost${stockLedgerQueryPath({
      page: 1, pageSize: 10, type: 'inbound', productId: 5, warehouseId: 6,
    })}`);
    expect(ledger.pathname).toBe('/inventory/ledger');
    expect(ledger.searchParams.get('type')).toBe('inbound');
    expect(ledger.searchParams.get('productId')).toBe('5');
    expect(ledger.searchParams.get('warehouseId')).toBe('6');
  });
});
