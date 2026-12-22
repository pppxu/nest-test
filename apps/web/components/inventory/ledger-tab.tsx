'use client';

import { ReloadOutlined } from '@ant-design/icons';
import { Alert, Button, Select, Space, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import { ORDER_TYPE_LABELS, formatStockDelta } from '@/lib/inventory';
import {
  useProducts,
  useStockLedger,
  useWarehouses,
  type StockLedgerQuery,
} from '@/lib/queries';
import type { OrderType, StockLedger } from '@/lib/types';

const TYPE_OPTIONS = (Object.entries(ORDER_TYPE_LABELS) as [OrderType, string][]).map(
  ([value, label]) => ({ value, label }),
);

export default function LedgerTab() {
  const [filter, setFilter] = useState<StockLedgerQuery>({ page: 1, pageSize: 10 });
  const productsQuery = useProducts({ page: 1, pageSize: 100, search: '' });
  const warehousesQuery = useWarehouses({ page: 1, pageSize: 100, search: '' });
  const ledgerQuery = useStockLedger(filter);

  const productOptions = (productsQuery.data?.items ?? []).map((product) => ({
    value: product.id,
    label: `${product.sku} ${product.name}`,
  }));
  const warehouseOptions = (warehousesQuery.data?.items ?? []).map((warehouse) => ({
    value: warehouse.id,
    label: `${warehouse.code} ${warehouse.name}`,
  }));

  const columns: ColumnsType<StockLedger> = [
    {
      title: '时间',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 180,
      render: (value: string) => new Date(value).toLocaleString('zh-CN'),
    },
    { title: '单号', dataIndex: 'orderNo', key: 'orderNo', width: 110 },
    {
      title: '类型',
      dataIndex: 'type',
      key: 'type',
      width: 80,
      render: (type: OrderType) => (
        <Tag color={type === 'inbound' ? 'green' : 'orange'}>{ORDER_TYPE_LABELS[type]}</Tag>
      ),
    },
    {
      title: '商品',
      key: 'product',
      render: (_, row) => `${row.productSku} · ${row.productName}`,
    },
    {
      title: '仓库',
      key: 'warehouse',
      render: (_, row) => `${row.warehouseCode} · ${row.warehouseName}`,
    },
    {
      title: '变动数量',
      dataIndex: 'quantity',
      key: 'quantity',
      width: 100,
      render: (quantity: number) => (
        <span
          style={{
            fontWeight: 600,
            color: quantity > 0 ? 'var(--c-success)' : 'var(--c-danger)',
          }}
        >
          {formatStockDelta(quantity)}
        </span>
      ),
    },
    { title: '变动后余额', dataIndex: 'balanceAfter', key: 'balanceAfter', width: 110 },
    { title: '操作者', dataIndex: 'operatorUsername', key: 'operatorUsername', width: 110 },
  ];

  return (
    <>
      <Space wrap style={{ marginBottom: 16 }}>
        <Select
          allowClear
          placeholder="全部类型"
          aria-label="按类型筛选"
          value={filter.type}
          options={TYPE_OPTIONS}
          onChange={(value) =>
            setFilter((prev) => ({ ...prev, type: value as OrderType | undefined, page: 1 }))
          }
          style={{ width: 130 }}
        />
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
          loading={ledgerQuery.isFetching}
          onClick={() => void ledgerQuery.refetch()}
        >
          刷新
        </Button>
      </Space>

      {ledgerQuery.isError && (
        <Alert
          type="error"
          showIcon
          title={ledgerQuery.error instanceof Error ? ledgerQuery.error.message : '加载失败'}
          style={{ marginBottom: 12 }}
        />
      )}

      <Table<StockLedger>
        rowKey="id"
        size="middle"
        columns={columns}
        dataSource={ledgerQuery.data?.items ?? []}
        loading={ledgerQuery.isFetching}
        scroll={{ x: 1080 }}
        locale={{ emptyText: '暂无库存流水' }}
        pagination={{
          current: filter.page,
          pageSize: filter.pageSize,
          total: ledgerQuery.data?.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [5, 10, 20],
          showTotal: (total) => `共 ${total} 条`,
          onChange: (page, pageSize) => setFilter((prev) => ({ ...prev, page, pageSize })),
        }}
      />
    </>
  );
}
