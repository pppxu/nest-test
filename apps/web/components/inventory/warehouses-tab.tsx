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
  useCreateWarehouse,
  useDeleteWarehouse,
  useUpdateWarehouse,
  useWarehouses,
  type WarehousesQuery,
} from '@/lib/queries';
import { warehouseSchema, type WarehouseFormValues } from '@/lib/schemas';
import type { Warehouse } from '@/lib/types';

const EMPTY_WAREHOUSE: WarehouseFormValues = { code: '', name: '', active: true };

export default function WarehousesTab({ canManage }: { canManage: boolean }) {
  const { message } = AntdApp.useApp();
  const [filter, setFilter] = useState<WarehousesQuery>({ page: 1, pageSize: 10, search: '' });
  const [searchInput, setSearchInput] = useState('');
  const [modal, setModal] = useState<{ warehouse: Warehouse | null } | null>(null);
  const [formError, setFormError] = useState('');
  const warehousesQuery = useWarehouses(filter);
  const createMutation = useCreateWarehouse();
  const updateMutation = useUpdateWarehouse();
  const deleteMutation = useDeleteWarehouse();
  const { handleSubmit, formState, reset, control } = useForm<WarehouseFormValues>({
    resolver: zodResolver(warehouseSchema),
    defaultValues: EMPTY_WAREHOUSE,
  });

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
    reset(EMPTY_WAREHOUSE);
    setModal({ warehouse: null });
  }

  function openEdit(warehouse: Warehouse) {
    setFormError('');
    reset({ code: warehouse.code, name: warehouse.name, active: warehouse.active });
    setModal({ warehouse });
  }

  function closeModal() {
    if (!formState.isSubmitting) {
      setModal(null);
    }
  }

  async function onSubmit(values: WarehouseFormValues) {
    if (!modal) {
      return;
    }
    setFormError('');
    try {
      if (modal.warehouse) {
        await updateMutation.mutateAsync({
          id: modal.warehouse.id,
          payload: { name: values.name, active: values.active },
        });
        message.success('保存成功');
      } else {
        await createMutation.mutateAsync({
          code: values.code,
          name: values.name,
          active: values.active,
        });
        setFilter((prev) => (prev.page === 1 ? prev : { ...prev, page: 1 }));
        message.success('新增仓库成功');
      }
      setModal(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '保存失败');
    }
  }

  async function handleDelete(warehouse: Warehouse) {
    try {
      await deleteMutation.mutateAsync(warehouse.id);
      if (warehousesQuery.data && warehousesQuery.data.items.length === 1 && filter.page > 1) {
        setFilter((prev) => ({ ...prev, page: prev.page - 1 }));
      }
      message.success('删除成功');
    } catch (err) {
      message.error(err instanceof Error ? err.message : '删除失败');
    }
  }

  const columns: ColumnsType<Warehouse> = [
    { title: '仓库编码', dataIndex: 'code', key: 'code' },
    { title: '仓库名称', dataIndex: 'name', key: 'name' },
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
      render: (_, warehouse) => (
        <Space size="small">
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(warehouse)}>
            编辑
          </Button>
          <Popconfirm
            title={`确定删除仓库「${warehouse.code}」吗？`}
            okText="删除"
            cancelText="取消"
            okButtonProps={{ danger: true }}
            onConfirm={() => handleDelete(warehouse)}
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
          placeholder="搜索仓库编码或名称"
          aria-label="搜索仓库"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          style={{ width: 240 }}
        />
        {canManage && (
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            新增仓库
          </Button>
        )}
        <Button
          icon={<ReloadOutlined />}
          loading={warehousesQuery.isFetching}
          onClick={() => void warehousesQuery.refetch()}
        >
          刷新
        </Button>
      </Space>

      {warehousesQuery.isError && (
        <Alert
          type="error"
          showIcon
          title={warehousesQuery.error instanceof Error ? warehousesQuery.error.message : '加载失败'}
          style={{ marginBottom: 12 }}
        />
      )}

      <Table<Warehouse>
        rowKey="id"
        size="middle"
        columns={columns}
        dataSource={warehousesQuery.data?.items ?? []}
        loading={warehousesQuery.isFetching}
        scroll={{ x: 760 }}
        locale={{ emptyText: '暂无仓库' }}
        pagination={{
          current: filter.page,
          pageSize: filter.pageSize,
          total: warehousesQuery.data?.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [5, 10, 20],
          showTotal: (total) => `共 ${total} 条`,
          onChange: (page, pageSize) => setFilter((prev) => ({ ...prev, page, pageSize })),
        }}
      />

      <Modal
        open={modal !== null}
        title={modal?.warehouse ? `编辑仓库：${modal.warehouse.code}` : '新增仓库'}
        onCancel={closeModal}
        footer={null}
      >
        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <Form layout="vertical" component={false}>
            <Controller
              control={control}
              name="code"
              render={({ field, fieldState }) => (
                <Form.Item
                  label="仓库编码"
                  htmlFor="warehouse-code"
                  validateStatus={fieldState.error ? 'error' : undefined}
                  help={fieldState.error?.message}
                >
                  <Input
                    {...field}
                    id="warehouse-code"
                    placeholder="如 WH-EAST"
                    disabled={!!modal?.warehouse}
                  />
                </Form.Item>
              )}
            />
            <Controller
              control={control}
              name="name"
              render={({ field, fieldState }) => (
                <Form.Item
                  label="仓库名称"
                  htmlFor="warehouse-name"
                  validateStatus={fieldState.error ? 'error' : undefined}
                  help={fieldState.error?.message}
                >
                  <Input {...field} id="warehouse-name" placeholder="仓库名称" />
                </Form.Item>
              )}
            />
            <Controller
              control={control}
              name="active"
              render={({ field }) => (
                <Form.Item label="启用" htmlFor="warehouse-active">
                  <Switch
                    id="warehouse-active"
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
