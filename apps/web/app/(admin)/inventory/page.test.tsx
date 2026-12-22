import { App as AntdApp } from 'antd';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import InventoryPage from './page';

type MockItem = Record<string, unknown>;

const mocks = vi.hoisted(() => ({
  permissions: ['inventory:read', 'inventory:manage'] as string[],
  products: [] as MockItem[],
  warehouses: [] as MockItem[],
  stock: [] as MockItem[],
  orders: [] as MockItem[],
  ledger: [] as MockItem[],
  createProduct: vi.fn(),
  updateProduct: vi.fn(),
  deleteProduct: vi.fn(),
  createWarehouse: vi.fn(),
  updateWarehouse: vi.fn(),
  deleteWarehouse: vi.fn(),
  createOrder: vi.fn(),
  completeOrder: vi.fn(),
  cancelOrder: vi.fn(),
}));

vi.mock('@/lib/queries', () => {
  const list = (items: unknown[]) => ({
    data: { items, total: items.length, page: 1, pageSize: 10 },
    isFetching: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  });
  return {
    useProfile: () => ({
      data: { id: 1, username: 'admin', name: '管理员', role: 'admin', permissions: mocks.permissions },
    }),
    useProducts: () => list(mocks.products),
    useWarehouses: () => list(mocks.warehouses),
    useStock: () => list(mocks.stock),
    useStockOrders: () => list(mocks.orders),
    useStockLedger: () => list(mocks.ledger),
    useCreateProduct: () => ({ mutateAsync: mocks.createProduct }),
    useUpdateProduct: () => ({ mutateAsync: mocks.updateProduct }),
    useDeleteProduct: () => ({ mutateAsync: mocks.deleteProduct }),
    useCreateWarehouse: () => ({ mutateAsync: mocks.createWarehouse }),
    useUpdateWarehouse: () => ({ mutateAsync: mocks.updateWarehouse }),
    useDeleteWarehouse: () => ({ mutateAsync: mocks.deleteWarehouse }),
    useCreateStockOrder: () => ({ mutateAsync: mocks.createOrder }),
    useCompleteStockOrder: () => ({ mutateAsync: mocks.completeOrder }),
    useCancelStockOrder: () => ({ mutateAsync: mocks.cancelOrder }),
  };
});

function renderPage() {
  return render(
    <AntdApp>
      <InventoryPage />
    </AntdApp>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.permissions = ['inventory:read', 'inventory:manage'];
  mocks.products = [{
    id: 1,
    sku: 'SKU-01',
    name: '测试商品',
    unit: '件',
    active: true,
    createdAt: '2026-12-22T08:00:00.000Z',
  }];
  mocks.warehouses = [];
  mocks.stock = [];
  mocks.orders = [];
  mocks.ledger = [];
});

describe('库存管理页', () => {
  it('无 inventory:read 权限显示无权提示', () => {
    mocks.permissions = [];
    renderPage();
    expect(screen.getByText('无权查看库存管理')).toBeVisible();
    expect(screen.queryByText('库存与单据')).not.toBeInTheDocument();
  });

  it('管理员看到商品列表与管理入口', () => {
    renderPage();
    expect(screen.getByText('SKU-01')).toBeVisible();
    expect(screen.getByRole('button', { name: /新增商品/ })).toBeVisible();
    expect(screen.queryByText(/缺少库存管理权限/)).not.toBeInTheDocument();
  });

  it('只读角色看到提示且各标签页写入口隐藏', async () => {
    mocks.permissions = ['inventory:read'];
    renderPage();
    const user = userEvent.setup();
    expect(screen.getByText(/缺少库存管理权限/)).toBeVisible();
    expect(screen.getByText('SKU-01')).toBeVisible();
    expect(screen.queryByRole('button', { name: /新增商品/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /编\s*辑/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /删\s*除/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: '仓库' }));
    expect(await screen.findByText('暂无仓库')).toBeVisible();
    expect(screen.queryByRole('button', { name: /新增仓库/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: '库存单据' }));
    expect(await screen.findByText('暂无库存单据')).toBeVisible();
    expect(screen.queryByRole('button', { name: /新增单据/ })).not.toBeInTheDocument();
  });

  it('库存单据标签页展示格式化明细与状态', async () => {
    mocks.orders = [{
      id: 1,
      orderNo: 'IN-000001',
      type: 'inbound',
      status: 'COMPLETED',
      warehouseId: 1,
      warehouseCode: 'WH-01',
      warehouseName: '主仓',
      remark: null,
      createdByUsername: 'admin',
      createdAt: '2026-12-22T08:00:00.000Z',
      completedAt: '2026-12-22T08:01:00.000Z',
      completedByUsername: 'admin',
      cancelledAt: null,
      cancelledByUsername: null,
      lines: [{
        id: 1, productId: 1, productSku: 'SKU-01', productName: '测试商品', productUnit: '件', quantity: 10,
      }],
    }];
    renderPage();
    await userEvent.setup().click(screen.getByRole('tab', { name: '库存单据' }));
    expect(await screen.findByText('IN-000001')).toBeVisible();
    expect(screen.getByText('SKU-01 × 10')).toBeVisible();
    expect(screen.getByText('已完成')).toBeVisible();
  });
});
