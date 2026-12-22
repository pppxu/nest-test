'use client';

import { Alert, Card, Result, Tabs } from 'antd';
import CardTitle from '@/components/card-title';
import LedgerTab from '@/components/inventory/ledger-tab';
import OrdersTab from '@/components/inventory/orders-tab';
import ProductsTab from '@/components/inventory/products-tab';
import StockTab from '@/components/inventory/stock-tab';
import WarehousesTab from '@/components/inventory/warehouses-tab';
import { useProfile } from '@/lib/queries';

export default function InventoryPage() {
  const profileQuery = useProfile();
  const permissions = profileQuery.data?.permissions ?? [];
  const canRead = permissions.includes('inventory:read');
  const canManage = permissions.includes('inventory:manage');

  if (!canRead) {
    return (
      <Card>
        <Result
          status="403"
          title="无权查看库存管理"
          subTitle="当前角色缺少库存查看权限"
        />
      </Card>
    );
  }

  return (
    <Card
      title={
        <CardTitle
          title="库存与单据"
          subtitle="库存只由已完成单据变动，写入会记审计"
        />
      }
    >
      {!canManage && (
        <Alert
          type="info"
          showIcon
          title="当前角色仅可查看库存、单据与流水；缺少库存管理权限"
          style={{ marginBottom: 16 }}
        />
      )}
      <Tabs
        items={[
          { key: 'products', label: '商品', children: <ProductsTab canManage={canManage} /> },
          { key: 'warehouses', label: '仓库', children: <WarehousesTab canManage={canManage} /> },
          { key: 'stock', label: '库存', children: <StockTab /> },
          { key: 'orders', label: '库存单据', children: <OrdersTab canManage={canManage} /> },
          { key: 'ledger', label: '库存流水', children: <LedgerTab /> },
        ]}
      />
    </Card>
  );
}
