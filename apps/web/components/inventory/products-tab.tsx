'use client';

import {
  DeleteOutlined,
  EditOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Alert,
  App as AntdApp,
  Button,
  Form,
  Input,
  Modal,
  Popconfirm,
  Space,
  Switch,
  Table,
  Tag,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  useCreateProduct,
  useDeleteProduct,
  useProducts,
  useUpdateProduct,
  type ProductsQuery,
} from '@/lib/queries';
import { productSchema, type ProductFormValues } from '@/lib/schemas';
import type { Product } from '@/lib/types';

const EMPTY_PRODUCT: ProductFormValues = { sku: '', name: '', unit: '', active: true };

export default function ProductsTab({ canManage }: { canManage: boolean }) {
  const { message } = AntdApp.useApp();
  const [filter, setFilter] = useState<ProductsQuery>({ page: 1, pageSize: 10, search: '' });
  const [searchInput, setSearchInput] = useState('');
  const [modal, setModal] = useState<{ product: Product | null } | null>(null);
  const [formError, setFormError] = useState('');
  const productsQuery = useProducts(filter);
  const createMutation = useCreateProduct();
  const updateMutation = useUpdateProduct();
  const deleteMutation = useDeleteProduct();
  const { handleSubmit, formState, reset, control } = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: EMPTY_PRODUCT,
  });

  // 搜索输入防抖 300ms，写入筛选条件并回到第一页
  useEffect(() => {
    const timer = setTimeout(() => {
      const nextSearch = searchInput.trim();
      setFilter((prev) =>
        prev.search === nextSearch ? prev : { ...prev, search: nextSearch, page: 1 },
      );
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  function openCreate() {
    setFormError('');
    reset(EMPTY_PRODUCT);
    setModal({ product: null });
  }

  function openEdit(product: Product) {
    setFormError('');
    reset({ sku: product.sku, name: product.name, unit: product.unit, active: product.active });
    setModal({ product });
  }

  function closeModal() {
    if (!formState.isSubmitting) {
      setModal(null);
    }
  }

  async function onSubmit(values: ProductFormValues) {
    if (!modal) {
      return;
    }
    setFormError('');
    try {
      if (modal.product) {
        await updateMutation.mutateAsync({
          id: modal.product.id,
          payload: { name: values.name, unit: values.unit, active: values.active },
        });
        message.success('保存成功');
      } else {
        await createMutation.mutateAsync({
          sku: values.sku,
          name: values.name,
          unit: values.unit,
          active: values.active,
        });
        setFilter((prev) => (prev.page === 1 ? prev : { ...prev, page: 1 }));
        message.success('新增商品成功');
      }
      setModal(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '保存失败');
    }
  }

  async function handleDelete(product: Product) {
    try {
      await deleteMutation.mutateAsync(product.id);
      if (productsQuery.data && productsQuery.data.items.length === 1 && filter.page > 1) {
        setFilter((prev) => ({ ...prev, page: prev.page - 1 }));
      }
      message.success('删除成功');
    } catch (err) {
      message.error(err instanceof Error ? err.message : '删除失败');
    }
  }

  const columns: ColumnsType<Product> = [
    { title: 'SKU', dataIndex: 'sku', key: 'sku' },
    { title: '名称', dataIndex: 'name', key: 'name' },
    { title: '单位', dataIndex: 'unit', key: 'unit', width: 90 },
    {
      title: '状态',
      dataIndex: 'active',
      key: 'active',
      width: 90,
      render: (active: boolean) => (
        <Tag color={active ? 'green' : 'default'}>{active ? '启用' : '停用'}</Tag>
      ),
    },
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 180,
      render: (value: string) => new Date(value).toLocaleString('zh-CN'),
    },
  ];

  if (canManage) {
    columns.push({
      title: '操作',
      key: 'actions',
      width: 170,
      render: (_, product) => (
        <Space size="small">
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(product)}>
            编辑
          </Button>
          <Popconfirm
            title={`确定删除商品「${product.sku}」吗？`}
            okText="删除"
            cancelText="取消"
            okButtonProps={{ danger: true }}
            onConfirm={() => handleDelete(product)}
          >
            <Button size="small" danger icon={<DeleteOutlined />}>
              删除
            </Button>
          </Popconfirm>
        </Space>
      ),
    });
  }

  return (
    <>
      <Space wrap style={{ marginBottom: 16 }}>
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="搜索 SKU 或名称"
          aria-label="搜索商品"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          style={{ width: 240 }}
        />
        {canManage && (
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            新增商品
          </Button>
        )}
        <Button
          icon={<ReloadOutlined />}
          loading={productsQuery.isFetching}
          onClick={() => void productsQuery.refetch()}
        >
          刷新
        </Button>
      </Space>

      {productsQuery.isError && (
        <Alert
          type="error"
          showIcon
          title={productsQuery.error instanceof Error ? productsQuery.error.message : '加载失败'}
          style={{ marginBottom: 12 }}
        />
      )}

      <Table<Product>
        rowKey="id"
        size="middle"
        columns={columns}
        dataSource={productsQuery.data?.items ?? []}
        loading={productsQuery.isFetching}
        scroll={{ x: 760 }}
        locale={{ emptyText: '暂无商品' }}
        pagination={{
          current: filter.page,
          pageSize: filter.pageSize,
          total: productsQuery.data?.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [5, 10, 20],
          showTotal: (total) => `共 ${total} 条`,
          onChange: (page, pageSize) => setFilter((prev) => ({ ...prev, page, pageSize })),
        }}
      />

      <Modal
        open={modal !== null}
        title={modal?.product ? `编辑商品：${modal.product.sku}` : '新增商品'}
        onCancel={closeModal}
        footer={null}
      >
        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <Form layout="vertical" component={false}>
            <Controller
              control={control}
              name="sku"
              render={({ field, fieldState }) => (
                <Form.Item
                  label="SKU"
                  htmlFor="product-sku"
                  validateStatus={fieldState.error ? 'error' : undefined}
                  help={fieldState.error?.message}
                >
                  <Input
                    {...field}
                    id="product-sku"
                    placeholder="如 SKU-001"
                    disabled={!!modal?.product}
                  />
                </Form.Item>
              )}
            />
            <Controller
              control={control}
              name="name"
              render={({ field, fieldState }) => (
                <Form.Item
                  label="名称"
                  htmlFor="product-name"
                  validateStatus={fieldState.error ? 'error' : undefined}
                  help={fieldState.error?.message}
                >
                  <Input {...field} id="product-name" placeholder="商品名称" />
                </Form.Item>
              )}
            />
            <Controller
              control={control}
              name="unit"
              render={({ field, fieldState }) => (
                <Form.Item
                  label="单位"
                  htmlFor="product-unit"
                  validateStatus={fieldState.error ? 'error' : undefined}
                  help={fieldState.error?.message}
                >
                  <Input {...field} id="product-unit" placeholder="如 件、箱" />
                </Form.Item>
              )}
            />
            <Controller
              control={control}
              name="active"
              render={({ field }) => (
                <Form.Item label="启用" htmlFor="product-active">
                  <Switch
                    id="product-active"
                    checked={field.value}
                    onChange={(checked) => field.onChange(checked)}
                  />
                </Form.Item>
              )}
            />
            {formError && (
              <Alert type="error" showIcon title={formError} style={{ marginBottom: 16 }} />
            )}
            <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button onClick={closeModal} disabled={formState.isSubmitting}>
                取消
              </Button>
              <Button type="primary" htmlType="submit" loading={formState.isSubmitting}>
                保存
              </Button>
            </Space>
          </Form>
        </form>
      </Modal>
    </>
  );
}
