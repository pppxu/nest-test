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
  Avatar,
  Button,
  Card,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import CardTitle from '@/components/card-title';
import {
  useCreateUser,
  useDeleteUser,
  useProfile,
  useUpdateUser,
  useUsers,
  type UsersQuery,
  type UpdateUserPayload,
} from '@/lib/queries';
import {
  createUserSchema,
  updateUserSchema,
  type CreateUserFormValues,
  type UpdateUserFormValues,
} from '@/lib/schemas';
import { ROLE_LABELS, type User, type UserRole } from '@/lib/types';

const EMPTY_CREATE: CreateUserFormValues = {
  username: '',
  name: '',
  password: '',
  role: 'viewer',
};

const ROLE_OPTIONS = (
  Object.entries(ROLE_LABELS) as [UserRole, string][]
).map(([value, label]) => ({ value, label }));

// 与仪表盘「用户角色分布」的占比条使用同一套颜色
const ROLE_TAG_COLORS: Record<UserRole, string> = {
  admin: '#1E40AF',
  editor: '#3B82F6',
  viewer: 'default',
};

export default function UsersPage() {
  const { message } = AntdApp.useApp();

  const [filter, setFilter] = useState<UsersQuery>({
    page: 1,
    pageSize: 10,
    search: '',
    role: '',
  });
  const [searchInput, setSearchInput] = useState('');
  const [editing, setEditing] = useState<User | null>(null);

  // 搜索输入防抖 300ms，写入筛选条件并回到第一页
  useEffect(() => {
    const timer = setTimeout(() => {
      const nextSearch = searchInput.trim();
      setFilter((prev) =>
        prev.search === nextSearch
          ? prev
          : { ...prev, search: nextSearch, page: 1 },
      );
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const profileQuery = useProfile();
  const permissions = profileQuery.data?.permissions ?? [];
  const canCreate = permissions.includes('users:create');
  const canUpdate = permissions.includes('users:update');
  const canDelete = permissions.includes('users:delete');
  const canChangeRole = permissions.includes('users:role:update');
  const canWrite = canCreate || canUpdate || canDelete;
  const usersQuery = useUsers(filter);
  const createMutation = useCreateUser();
  const updateMutation = useUpdateUser();
  const deleteMutation = useDeleteUser();

  // ---------- 新增用户 ----------
  const {
    handleSubmit: handleCreateSubmit,
    formState: createState,
    reset: resetCreate,
    control: createControl,
  } = useForm<CreateUserFormValues>({
    resolver: zodResolver(createUserSchema),
    defaultValues: EMPTY_CREATE,
  });
  const [createError, setCreateError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);

  function openCreate() {
    setCreateError('');
    resetCreate(EMPTY_CREATE);
    setCreateOpen(true);
  }

  function closeCreate() {
    if (!createState.isSubmitting) {
      setCreateOpen(false);
    }
  }

  async function onCreate(values: CreateUserFormValues) {
    setCreateError('');
    try {
      await createMutation.mutateAsync(values);
      resetCreate(EMPTY_CREATE);
      setCreateOpen(false);
      setFilter((prev) => (prev.page === 1 ? prev : { ...prev, page: 1 }));
      message.success('新增用户成功');
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : '创建失败');
    }
  }

  // ---------- 编辑用户（弹窗） ----------
  const {
    handleSubmit: handleEditSubmit,
    formState: editState,
    reset: resetEdit,
    control: editControl,
  } = useForm<UpdateUserFormValues>({
    resolver: zodResolver(updateUserSchema),
    defaultValues: { name: '', role: 'viewer', password: '' },
  });
  const [editError, setEditError] = useState('');

  function openEdit(user: User) {
    setEditError('');
    resetEdit({ name: user.name, role: user.role, password: '' });
    setEditing(user);
  }

  function closeEdit() {
    if (!editState.isSubmitting) {
      setEditing(null);
    }
  }

  async function onEdit(values: UpdateUserFormValues) {
    if (!editing) {
      return;
    }
    setEditError('');
    const payload: UpdateUserPayload = { name: values.name };
    if (canChangeRole) {
      payload.role = values.role;
    }
    if (values.password) {
      payload.password = values.password;
    }
    try {
      await updateMutation.mutateAsync({ id: editing.id, payload });
      setEditing(null);
      message.success('保存成功');
    } catch (err) {
      setEditError(err instanceof Error ? err.message : '保存失败');
    }
  }

  // ---------- 删除用户 ----------
  async function handleDelete(user: User) {
    try {
      await deleteMutation.mutateAsync(user.id);
      // 删的是当前页最后一条且不是第一页时，回退一页
      if (
        usersQuery.data &&
        usersQuery.data.items.length === 1 &&
        filter.page > 1
      ) {
        setFilter((prev) => ({ ...prev, page: prev.page - 1 }));
      }
      message.success('删除成功');
    } catch (err) {
      message.error(err instanceof Error ? err.message : '删除失败');
    }
  }

  const columns: ColumnsType<User> = [
    {
      title: '用户名',
      dataIndex: 'username',
      key: 'username',
      render: (_, user) => (
        <Space size={8}>
          <Avatar size={22} className="table-avatar">
            {(user.name || user.username).trim().charAt(0)}
          </Avatar>
          {user.username}
        </Space>
      ),
    },
    { title: '姓名', dataIndex: 'name', key: 'name' },
    {
      title: '角色',
      dataIndex: 'role',
      key: 'role',
      render: (role: UserRole) => (
        <Tag color={ROLE_TAG_COLORS[role]}>{ROLE_LABELS[role]}</Tag>
      ),
    },
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (value: string) => new Date(value).toLocaleString('zh-CN'),
    },
  ];

  if (canUpdate || canDelete) {
    columns.push({
      title: '操作',
      key: 'actions',
      render: (_, user) => (
        <Space size="small">
          {canUpdate && (
            <Button
              size="small"
              icon={<EditOutlined />}
              onClick={() => openEdit(user)}
            >
              编辑
            </Button>
          )}
          {canDelete && <Popconfirm
            title={`确定删除用户「${user.username}」吗？`}
            okText="删除"
            cancelText="取消"
            okButtonProps={{ danger: true }}
            disabled={user.username === 'admin'}
            onConfirm={() => handleDelete(user)}
          >
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              disabled={user.username === 'admin'}
            >
              删除
            </Button>
          </Popconfirm>}
        </Space>
      ),
    });
  }

  return (
    <>
      {!canWrite && !profileQuery.isPending && (
        <Alert
          type="info"
          showIcon
          title={`当前角色为「${ROLE_LABELS[profileQuery.data?.role ?? 'viewer']}」，仅可查看用户列表；缺少新增、编辑、删除权限`}
        />
      )}

      <Card
        title={
          <CardTitle
            title="用户列表"
            subtitle="支持按用户名或姓名搜索，并按角色筛选"
          />
        }
        extra={
          <Space>
            {canCreate && (
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={openCreate}
              >
                新增用户
              </Button>
            )}
            <Button
              icon={<ReloadOutlined />}
              loading={usersQuery.isFetching}
              onClick={() => void usersQuery.refetch()}
            >
              刷新
            </Button>
          </Space>
        }
      >
        <Space wrap style={{ marginBottom: 16 }}>
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="搜索用户名或姓名"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            style={{ width: 260 }}
          />
          <Select
            allowClear
            placeholder="全部角色"
            value={filter.role || undefined}
            options={ROLE_OPTIONS}
            onChange={(value) =>
              setFilter((prev) => ({
                ...prev,
                role: (value ?? '') as UsersQuery['role'],
                page: 1,
              }))
            }
            style={{ width: 140 }}
          />
        </Space>

        {usersQuery.isError && (
          <Alert
            type="error"
            showIcon
            title={
              usersQuery.error instanceof Error
                ? usersQuery.error.message
                : '加载失败'
            }
            style={{ marginBottom: 12 }}
          />
        )}

        <Table<User>
          rowKey="id"
          size="middle"
          columns={columns}
          dataSource={usersQuery.data?.items ?? []}
          loading={usersQuery.isFetching}
          pagination={{
            current: filter.page,
            pageSize: filter.pageSize,
            total: usersQuery.data?.total ?? 0,
            showSizeChanger: true,
            pageSizeOptions: [5, 10, 20],
            showTotal: (total) => `共 ${total} 条`,
            onChange: (page, pageSize) =>
              setFilter((prev) => ({ ...prev, page, pageSize })),
          }}
        />
      </Card>

      <Modal
        open={editing !== null}
        title={`编辑用户：${editing?.username ?? ''}`}
        onCancel={closeEdit}
        footer={null}
      >
        <form onSubmit={handleEditSubmit(onEdit)} noValidate>
          <Form layout="vertical" component={false}>
          <Controller
            control={editControl}
            name="name"
            render={({ field, fieldState }) => (
              <Form.Item
                label="姓名"
                validateStatus={fieldState.error ? 'error' : undefined}
                help={fieldState.error?.message}
              >
                <Input {...field} />
              </Form.Item>
            )}
          />
          <Controller
            control={editControl}
            name="role"
            render={({ field, fieldState }) => (
              <Form.Item
                label="角色"
                validateStatus={fieldState.error ? 'error' : undefined}
                help={fieldState.error?.message}
              >
                <Select
                  {...field}
                  options={ROLE_OPTIONS}
                  disabled={!canChangeRole || editing?.username === 'admin'}
                />
              </Form.Item>
            )}
          />
          <Controller
            control={editControl}
            name="password"
            render={({ field, fieldState }) => (
              <Form.Item
                label="新密码（留空则不修改）"
                validateStatus={fieldState.error ? 'error' : undefined}
                help={fieldState.error?.message}
              >
                <Input.Password
                  {...field}
                  placeholder="至少 6 个字符"
                  autoComplete="new-password"
                />
              </Form.Item>
            )}
          />
          {editError && (
            <Alert
              type="error"
              showIcon
              title={editError}
              style={{ marginBottom: 16 }}
            />
          )}
          <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button onClick={closeEdit} disabled={editState.isSubmitting}>
              取消
            </Button>
            <Button
              type="primary"
              htmlType="submit"
              loading={editState.isSubmitting}
            >
              保存
            </Button>
          </Space>
          </Form>
        </form>
      </Modal>

      <Modal open={createOpen} title="新增用户" onCancel={closeCreate} footer={null}>
        <form onSubmit={handleCreateSubmit(onCreate)} noValidate>
          <Form layout="vertical" component={false}>
            <Controller
              control={createControl}
              name="username"
              render={({ field, fieldState }) => (
                <Form.Item
                  label="用户名"
                  validateStatus={fieldState.error ? 'error' : undefined}
                  help={fieldState.error?.message}
                >
                  <Input {...field} placeholder="登录账号，至少 3 个字符" />
                </Form.Item>
              )}
            />
            <Controller
              control={createControl}
              name="name"
              render={({ field, fieldState }) => (
                <Form.Item
                  label="姓名"
                  validateStatus={fieldState.error ? 'error' : undefined}
                  help={fieldState.error?.message}
                >
                  <Input {...field} placeholder="显示名称" />
                </Form.Item>
              )}
            />
            <Controller
              control={createControl}
              name="password"
              render={({ field, fieldState }) => (
                <Form.Item
                  label="密码"
                  validateStatus={fieldState.error ? 'error' : undefined}
                  help={fieldState.error?.message}
                >
                  <Input.Password
                    {...field}
                    placeholder="至少 6 个字符"
                    autoComplete="new-password"
                  />
                </Form.Item>
              )}
            />
            <Controller
              control={createControl}
              name="role"
              render={({ field, fieldState }) => (
                <Form.Item
                  label="角色"
                  validateStatus={fieldState.error ? 'error' : undefined}
                  help={fieldState.error?.message}
                >
                  <Select {...field} options={ROLE_OPTIONS} disabled={!canChangeRole} />
                </Form.Item>
              )}
            />
            {createError && (
              <Alert
                type="error"
                showIcon
                title={createError}
                style={{ marginBottom: 16 }}
              />
            )}
            <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button onClick={closeCreate} disabled={createState.isSubmitting}>
                取消
              </Button>
              <Button
                type="primary"
                htmlType="submit"
                icon={<PlusOutlined />}
                loading={createState.isSubmitting}
              >
                新增用户
              </Button>
            </Space>
          </Form>
        </form>
      </Modal>
    </>
  );
}
