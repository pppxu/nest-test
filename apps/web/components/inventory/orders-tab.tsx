'use client';

import { PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import { MAX_ORDER_LINE_QUANTITY } from '@admin-lab/shared';
import {
  Alert,
  App as AntdApp,
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import { ORDER_STATUS_LABELS, ORDER_TYPE_LABELS, formatOrderLines } from '@/lib/inventory';
import {
  useCancelStockOrder,
  useCompleteStockOrder,
  useCreateStockOrder,
  useProducts,
  useStockOrders,
  useWarehouses,
  type StockOrdersQuery,
} from '@/lib/queries';
import { stockOrderSchema } from '@/lib/schemas';
import type { OrderStatus, OrderType, StockOrder } from '@/lib/types';

const STATUS_TAG_COLORS: Record<OrderStatus, string> = {
  DRAFT: 'blue',
  COMPLETED: 'green',
  CANCELLED: 'default',
};

const TYPE_TAG_COLORS: Record<OrderType, string> = {
  inbound: 'green',
  outbound: 'orange',
};

const TYPE_OPTIONS = (Object.entries(ORDER_TYPE_LABELS) as [OrderType, string][]).map(
  ([value, label]) => ({ value, label }),
);
const STATUS_OPTIONS = (Object.entries(ORDER_STATUS_LABELS) as [OrderStatus, string][]).map(
  ([value, label]) => ({ value, label }),
);

interface OrderLineDraft {
  productId?: number;
  quantity?: number;
}

interface OrderDraft {
  type: OrderType;
  warehouseId?: number;
  remark: string;
  lines: OrderLineDraft[];
}

function emptyOrder(): OrderDraft {
  return { type: 'inbound', warehouseId: undefined, remark: '', lines: [{ productId: undefined, quantity: 1 }] };
}

export default function OrdersTab({ canManage }: { canManage: boolean }) {
  const { message } = AntdApp.useApp();
  const [filter, setFilter] = useState<StockOrdersQuery>({ page: 1, pageSize: 10 });
  const [modalOpen, setModalOpen] = useState(false);
  const [draft, setDraft] = useState<OrderDraft>(emptyOrder);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const ordersQuery = useStockOrders(filter);
  const productsQuery = useProducts({ page: 1, pageSize: 100, search: '' });
  const warehousesQuery = useWarehouses({ page: 1, pageSize: 100, search: '' });
  const createMutation = useCreateStockOrder();
  const completeMutation = useCompleteStockOrder();
  const cancelMutation = useCancelStockOrder();

  const productOptions = (productsQuery.data?.items ?? [])
    .filter((product) => product.active)
    .map((product) => ({ value: product.id, label: `${product.sku} ${product.name}` }));
  const warehouseOptions = (warehousesQuery.data?.items ?? [])
    .filter((warehouse) => warehouse.active)
    .map((warehouse) => ({ value: warehouse.id, label: `${warehouse.code} ${warehouse.name}` }));
  const filterWarehouseOptions = (warehousesQuery.data?.items ?? []).map((warehouse) => ({
    value: warehouse.id,
    label: `${warehouse.code} ${warehouse.name}`,
  }));
  const filterProductOptions = (productsQuery.data?.items ?? []).map((product) => ({
    value: product.id,
    label: `${product.sku} ${product.name}`,
  }));

  function openCreate() {
    setDraft(emptyOrder());
    setFormError('');
    setModalOpen(true);
  }

  function closeModal() {
    if (!submitting) {
      setModalOpen(false);
    }
  }

  function updateLine(index: number, patch: Partial<OrderLineDraft>) {
    setDraft((prev) => ({
      ...prev,
      lines: prev.lines.map((line, i) => (i === index ? { ...line, ...patch } : line)),
    }));
  }

  function addLine() {
    setDraft((prev) => ({
      ...prev,
      lines: [...prev.lines, { productId: undefined, quantity: 1 }],
    }));
  }

  function removeLine(index: number) {
    setDraft((prev) => ({ ...prev, lines: prev.lines.filter((_, i) => i !== index) }));
  }

  async function submitOrder() {
    setFormError('');
    const parsed = stockOrderSchema.safeParse(draft);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? '请检查单据内容');
      return;
    }
    setSubmitting(true);
    try {
      await createMutation.mutateAsync({
        type: parsed.data.type,
        warehouseId: parsed.data.warehouseId,
        lines: parsed.data.lines,
        ...(parsed.data.remark ? { remark: parsed.data.remark } : {}),
      });
      setModalOpen(false);
      setFilter((prev) => (prev.page === 1 ? prev : { ...prev, page: 1 }));
      message.success('已创建草稿单据');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '创建失败');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleComplete(order: StockOrder) {
    try {
      await completeMutation.mutateAsync(order.id);
      message.success('单据已完成，库存与流水已更新');
    } catch (err) {
      message.error(err instanceof Error ? err.message : '完成失败');
    }
  }

  async function handleCancel(order: StockOrder) {
    try {
      await cancelMutation.mutateAsync(order.id);
      message.success('单据已取消');
    } catch (err) {
      message.error(err instanceof Error ? err.message : '取消失败');
    }
  }

  const columns: ColumnsType<StockOrder> = [
    { title: '单号', dataIndex: 'orderNo', key: 'orderNo', width: 110 },
    {
      title: '类型',
      dataIndex: 'type',
      key: 'type',
      width: 80,
      render: (type: OrderType) => (
        <Tag color={TYPE_TAG_COLORS[type]}>{ORDER_TYPE_LABELS[type]}</Tag>
      ),
    },
    {
      title: '仓库',
      key: 'warehouse',
      width: 150,
      render: (_, order) => `${order.warehouseCode} ${order.warehouseName}`,
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 90,
      render: (status: OrderStatus) => (
        <Tag color={STATUS_TAG_COLORS[status]}>{ORDER_STATUS_LABELS[status]}</Tag>
      ),
    },
    { title: '明细', key: 'lines', render: (_, order) => formatOrderLines(order.lines) },
    { title: '备注', dataIndex: 'remark', key: 'remark', width: 140, render: (remark: string | null) => remark || '—' },
    {
      title: '创建',
      key: 'created',
      width: 200,
      render: (_, order) => `${order.createdByUsername} · ${new Date(order.createdAt).toLocaleString('zh-CN')}`,
    },
    {
      title: '完成时间',
      dataIndex: 'completedAt',
      key: 'completedAt',
      width: 200,
      render: (value: string | null, order) =>
        value ? `${order.completedByUsername ?? ''} · ${new Date(value).toLocaleString('zh-CN')}` : '—',
    },
  ];

  if (canManage) {
    columns.push({
      title: '操作',
      key: 'actions',
      width: 150,
      render: (_, order) =>
        order.status === 'DRAFT' ? (
          <Space size="small">
            <Popconfirm
              title={`确定完成该${ORDER_TYPE_LABELS[order.type]}单吗？`}
              description="完成后将按明细更新库存并写入流水，不可撤销。"
              okText="确认完成"
              cancelText="再想想"
              onConfirm={() => handleComplete(order)}
            >
              <Button size="small" type="primary">
                完成
              </Button>
            </Popconfirm>
            <Popconfirm
              title="确定取消该草稿单吗？"
              description="取消后不会影响库存。"
              okText="确认取消"
              cancelText="再想想"
              onConfirm={() => handleCancel(order)}
            >
              <Button size="small" danger>
                取消
              </Button>
            </Popconfirm>
          </Space>
        ) : (
          '—'
        ),
    });
  }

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
          placeholder="全部状态"
          aria-label="按状态筛选"
          value={filter.status}
          options={STATUS_OPTIONS}
          onChange={(value) =>
            setFilter((prev) => ({ ...prev, status: value as OrderStatus | undefined, page: 1 }))
          }
          style={{ width: 140 }}
        />
        <Select
          allowClear
          placeholder="全部仓库"
          aria-label="按仓库筛选"
          value={filter.warehouseId}
          options={filterWarehouseOptions}
          onChange={(value) =>
            setFilter((prev) => ({ ...prev, warehouseId: value as number | undefined, page: 1 }))
          }
          style={{ width: 180 }}
        />
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder="全部商品"
          aria-label="按商品筛选"
          value={filter.productId}
          options={filterProductOptions}
          onChange={(value) =>
            setFilter((prev) => ({ ...prev, productId: value as number | undefined, page: 1 }))
          }
          style={{ width: 200 }}
        />
        {canManage && (
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            新增单据
          </Button>
        )}
        <Button
          icon={<ReloadOutlined />}
          loading={ordersQuery.isFetching}
          onClick={() => void ordersQuery.refetch()}
        >
          刷新
        </Button>
      </Space>

      {ordersQuery.isError && (
        <Alert
          type="error"
          showIcon
          title={ordersQuery.error instanceof Error ? ordersQuery.error.message : '加载失败'}
          style={{ marginBottom: 12 }}
        />
      )}

      <Table<StockOrder>
        rowKey="id"
        size="middle"
        columns={columns}
        dataSource={ordersQuery.data?.items ?? []}
        loading={ordersQuery.isFetching}
        scroll={{ x: 1200 }}
        locale={{ emptyText: '暂无库存单据' }}
        pagination={{
          current: filter.page,
          pageSize: filter.pageSize,
          total: ordersQuery.data?.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [5, 10, 20],
          showTotal: (total) => `共 ${total} 条`,
          onChange: (page, pageSize) => setFilter((prev) => ({ ...prev, page, pageSize })),
        }}
      />

      <Modal open={modalOpen} title="新增库存单据" onCancel={closeModal} footer={null} width={680}>
        <Form layout="vertical" component={false}>
          <Form.Item label="单据类型" required>
            <Select
              aria-label="单据类型"
              value={draft.type}
              options={TYPE_OPTIONS}
              onChange={(value) => setDraft((prev) => ({ ...prev, type: value as OrderType }))}
              style={{ width: 160 }}
            />
          </Form.Item>
          <Form.Item label="仓库" required>
            <Select
              aria-label="单据仓库"
              allowClear
              placeholder="请选择仓库"
              value={draft.warehouseId}
              options={warehouseOptions}
              onChange={(value) =>
                setDraft((prev) => ({ ...prev, warehouseId: value as number | undefined }))
              }
              style={{ width: 280 }}
            />
          </Form.Item>
          <Form.Item label="备注">
            <Input
              aria-label="单据备注"
              value={draft.remark}
              maxLength={200}
              placeholder="可选，最多 200 个字符"
              onChange={(event) => setDraft((prev) => ({ ...prev, remark: event.target.value }))}
            />
          </Form.Item>
          <Form.Item label="明细" required>
            <Space orientation="vertical" size={8} style={{ width: '100%' }}>
              {draft.lines.map((line, index) => (
                <Space key={index} wrap>
                  <Select
                    aria-label={`明细商品 ${index + 1}`}
                    placeholder="选择商品"
                    showSearch
                    optionFilterProp="label"
                    value={line.productId}
                    options={productOptions}
                    onChange={(value) => updateLine(index, { productId: value as number })}
                    style={{ width: 280 }}
                  />
                  <InputNumber
                    aria-label={`明细数量 ${index + 1}`}
                    min={1}
                    max={MAX_ORDER_LINE_QUANTITY}
                    precision={0}
                    value={line.quantity}
                    onChange={(value) =>
                      updateLine(index, { quantity: typeof value === 'number' ? value : undefined })
                    }
                    style={{ width: 110 }}
                  />
                  <Button
                    size="small"
                    danger
                    onClick={() => removeLine(index)}
                    disabled={draft.lines.length === 1}
                  >
                    删除
                  </Button>
                </Space>
              ))}
              <Button size="small" icon={<PlusOutlined />} onClick={addLine}>
                添加明细
              </Button>
            </Space>
          </Form.Item>
          {formError && (
            <Alert type="error" showIcon title={formError} style={{ marginBottom: 16 }} />
          )}
          <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button onClick={closeModal} disabled={submitting}>
              取消
            </Button>
            <Button type="primary" onClick={() => void submitOrder()} loading={submitting}>
              创建草稿
            </Button>
          </Space>
        </Form>
      </Modal>
    </>
  );
}
