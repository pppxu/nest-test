'use client';

import { ReloadOutlined } from '@ant-design/icons';
import { Alert, Button, Select, Space, Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import { useProducts, useStock, useWarehouses, type StockQuery } from '@/lib/queries';
import type { StockItem } from '@/lib/types';

export default function StockTab() {
  const [filter, setFilter] = useState<StockQuery>({ page: 1, pageSize: 10 });
  const productsQuery = useProducts({ page: 1, pageSize: 100, search: '' });
  const warehousesQuery = useWarehouses({ page: 1, pageSize: 100, search: '' });
  const stockQuery = useStock(filter);

  const productOptions = (productsQuery.data?.items ?? []).map((product) => ({
    value: product.id,
    label: `${product.sku} ${product.name}`,
  }));
  const warehouseOptions = (warehousesQuery.data?.items ?? []).map((warehouse) => ({
    value: warehouse.id,
    label: `${warehouse.code} ${warehouse.name}`,
  }));

  const columns: ColumnsType<StockItem> = [
    {
      title: '商品',
      key: 'product',
      render: (_, item) => `${item.productSku} · ${item.productName}`,
    },
    {
      title: '仓库',
      key: 'warehouse',
      render: (_, item) => `${item.warehouseCode} · ${item.warehouseName}`,
    },
    {
      title: '数量',
      dataIndex: 'quantity',
      key: 'quantity',
      width: 130,
      render: (quantity: number, item) => (
        <span style={{ fontWeight: 600, color: quantity === 0 ? 'var(--c-muted)' : undefined }}>
          {quantity} {item.productUnit}
        </span>
      ),
    },
    {
      title: '更新时间',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      width: 180,
      render: (value: string) => new Date(value).toLocaleString('zh-CN'),
    },
  ];

  return (
    <>
      <Alert
        type="info"
        showIcon
        title="库存由已完成的入库/出库单自动计算，不能在此直接修改"
        style={{ marginBottom: 16 }}
      />
      <Space wrap style={{ marginBottom: 16 }}>
        <Select
          allowClear
          placeholder="全部商品"
          aria-label="按商品筛选"
          value={filter.productId}
          options={productOptions}
          onChange={(value) =>
            setFilter((prev) => ({ ...prev, productId: value as number | undefined, page: 1 }))
          }
          style={{ width: 220 }}
        />
        <Select
          allowClear
          placeholder="全部仓库"
          aria-label="按仓库筛选"
          value={filter.warehouseId}
          options={warehouseOptions}
          onChange={(value) =>
            setFilter((prev) => ({ ...prev, warehouseId: value as number | undefined, page: 1 }))
          }
          style={{ width: 200 }}
        />
        <Button
          icon={<ReloadOutlined />}
          loading={stockQuery.isFetching}
          onClick={() => void stockQuery.refetch()}
        >
          刷新
        </Button>
      </Space>

      {stockQuery.isError && (
        <Alert
          type="error"
          showIcon
          title={stockQuery.error instanceof Error ? stockQuery.error.message : '加载失败'}
          style={{ marginBottom: 12 }}
        />
      )}

      <Table<StockItem>
        rowKey="id"
        size="middle"
        columns={columns}
        dataSource={stockQuery.data?.items ?? []}
        loading={stockQuery.isFetching}
        scroll={{ x: 760 }}
        locale={{ emptyText: '暂无库存记录' }}
        pagination={{
          current: filter.page,
          pageSize: filter.pageSize,
          total: stockQuery.data?.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [5, 10, 20],
          showTotal: (total) => `共 ${total} 条`,
          onChange: (page, pageSize) => setFilter((prev) => ({ ...prev, page, pageSize })),
        }}
      />
    </>
  );
}
