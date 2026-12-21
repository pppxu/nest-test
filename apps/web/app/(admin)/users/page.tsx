'use client';

import { useCallback, useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { apiFetch } from '@/lib/api';
import {
  createUserSchema,
  updateUserSchema,
  type CreateUserFormValues,
  type UpdateUserFormValues,
} from '@/lib/schemas';
import {
  ROLE_LABELS,
  type PaginatedUsers,
  type User,
  type UserRole,
} from '@/lib/types';

const PAGE_SIZE_OPTIONS = [5, 10, 20];
const EMPTY_CREATE: CreateUserFormValues = {
  username: '',
  name: '',
  password: '',
  role: 'viewer',
};

type RoleFilter = '' | UserRole;

interface ListFilter {
  page: number;
  pageSize: number;
  search: string;
  role: RoleFilter;
}

const ROLE_ENTRIES = Object.entries(ROLE_LABELS) as [UserRole, string][];

export default function UsersPage() {
  const [filter, setFilter] = useState<ListFilter>({
    page: 1,
    pageSize: 10,
    search: '',
    role: '',
  });
  const [searchInput, setSearchInput] = useState('');
  const [data, setData] = useState<PaginatedUsers | null>(null);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [editing, setEditing] = useState<User | null>(null);

  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);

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

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams({
      page: String(filter.page),
      pageSize: String(filter.pageSize),
    });
    if (filter.search) {
      params.set('search', filter.search);
    }
    if (filter.role) {
      params.set('role', filter.role);
    }
    apiFetch<PaginatedUsers>(`/users?${params.toString()}`)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setListError('');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setListError(err instanceof Error ? err.message : '加载失败');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [filter, reloadKey]);

  // ---------- 新增用户 ----------
  const {
    register: registerCreate,
    handleSubmit: handleCreateSubmit,
    formState: createState,
    reset: resetCreate,
  } = useForm<CreateUserFormValues>({
    resolver: zodResolver(createUserSchema),
    defaultValues: EMPTY_CREATE,
  });
  const [createError, setCreateError] = useState('');

  async function onCreate(values: CreateUserFormValues) {
    setCreateError('');
    try {
      await apiFetch<User>('/users', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      resetCreate(EMPTY_CREATE);
      // 新用户 id 最大，回到第一页按当前筛选重新加载
      setFilter((prev) => (prev.page === 1 ? prev : { ...prev, page: 1 }));
      refresh();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : '创建失败');
    }
  }

  // ---------- 编辑用户（弹窗） ----------
  const {
    register: registerEdit,
    handleSubmit: handleEditSubmit,
    formState: editState,
    reset: resetEdit,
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
    const payload: { name: string; role: UserRole; password?: string } = {
      name: values.name,
      role: values.role,
    };
    if (values.password) {
      payload.password = values.password;
    }
    try {
      await apiFetch<User>(`/users/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setEditing(null);
      refresh();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : '保存失败');
    }
  }

  // ---------- 删除用户 ----------
  async function handleDelete(user: User) {
    if (!window.confirm(`确定删除用户「${user.username}」吗？`)) {
      return;
    }
    setListError('');
    try {
      await apiFetch(`/users/${user.id}`, { method: 'DELETE' });
      // 删的是当前页最后一条且不是第一页时，回退一页
      if (data && data.items.length === 1 && filter.page > 1) {
        setFilter((prev) => ({ ...prev, page: prev.page - 1 }));
      } else {
        refresh();
      }
    } catch (err) {
      setListError(err instanceof Error ? err.message : '删除失败');
    }
  }

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / filter.pageSize));

  return (
    <div className="stack">
      <section className="panel">
        <h2 className="panel-title">新增用户</h2>
        <form
          className="form-grid"
          onSubmit={handleCreateSubmit(onCreate)}
          noValidate
        >
          <label className="field">
            <span>用户名</span>
            <input
              {...registerCreate('username')}
              placeholder="至少 3 个字符"
              aria-invalid={createState.errors.username ? 'true' : undefined}
            />
            {createState.errors.username && (
              <p className="field-error">
                {createState.errors.username.message}
              </p>
            )}
          </label>
          <label className="field">
            <span>姓名</span>
            <input
              {...registerCreate('name')}
              placeholder="显示名称"
              aria-invalid={createState.errors.name ? 'true' : undefined}
            />
            {createState.errors.name && (
              <p className="field-error">{createState.errors.name.message}</p>
            )}
          </label>
          <label className="field">
            <span>密码</span>
            <input
              type="password"
              {...registerCreate('password')}
              placeholder="至少 6 个字符"
              aria-invalid={createState.errors.password ? 'true' : undefined}
            />
            {createState.errors.password && (
              <p className="field-error">
                {createState.errors.password.message}
              </p>
            )}
          </label>
          <label className="field">
            <span>角色</span>
            <select {...registerCreate('role')}>
              {ROLE_ENTRIES.map(([role, label]) => (
                <option key={role} value={role}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <div className="form-actions">
            <button
              className="btn btn-primary"
              disabled={createState.isSubmitting}
            >
              {createState.isSubmitting ? '提交中…' : '新增用户'}
            </button>
          </div>
        </form>
        {createError && <p className="error">{createError}</p>}
      </section>

      <section className="panel">
        <h2 className="panel-title">用户列表</h2>

        <div className="toolbar">
          <input
            className="input"
            type="search"
            placeholder="搜索用户名或姓名"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
          />
          <select
            className="input"
            value={filter.role}
            onChange={(event) =>
              setFilter((prev) => ({
                ...prev,
                role: event.target.value as RoleFilter,
                page: 1,
              }))
            }
            aria-label="角色筛选"
          >
            <option value="">全部角色</option>
            {ROLE_ENTRIES.map(([role, label]) => (
              <option key={role} value={role}>
                {label}
              </option>
            ))}
          </select>
          <select
            className="input"
            value={filter.pageSize}
            onChange={(event) =>
              setFilter((prev) => ({
                ...prev,
                pageSize: Number(event.target.value),
                page: 1,
              }))
            }
            aria-label="每页条数"
          >
            {PAGE_SIZE_OPTIONS.map((size) => (
              <option key={size} value={size}>
                每页 {size} 条
              </option>
            ))}
          </select>
        </div>

        {listError && <p className="error">{listError}</p>}

        {loading && !data ? (
          <p className="muted">加载中…</p>
        ) : data && data.items.length === 0 ? (
          <p className="muted">没有符合条件的用户</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>用户名</th>
                <th>姓名</th>
                <th>角色</th>
                <th>创建时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {data?.items.map((user) => (
                <tr key={user.id}>
                  <td>{user.username}</td>
                  <td>{user.name}</td>
                  <td>
                    <span className={`badge badge-${user.role}`}>
                      {ROLE_LABELS[user.role]}
                    </span>
                  </td>
                  <td>{new Date(user.createdAt).toLocaleString('zh-CN')}</td>
                  <td>
                    <div className="row-actions">
                      <button
                        className="btn btn-default btn-sm"
                        onClick={() => openEdit(user)}
                      >
                        编辑
                      </button>
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={() => handleDelete(user)}
                        disabled={user.username === 'admin'}
                        title={
                          user.username === 'admin'
                            ? '内置管理员不可删除'
                            : '删除用户'
                        }
                      >
                        删除
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div className="pagination">
          <span className="muted">
            共 {total} 条 · 第 {data?.page ?? filter.page} / {totalPages} 页
          </span>
          <div className="pagination-actions">
            <button
              className="btn btn-default btn-sm"
              disabled={filter.page <= 1 || loading}
              onClick={() =>
                setFilter((prev) => ({ ...prev, page: prev.page - 1 }))
              }
            >
              上一页
            </button>
            <button
              className="btn btn-default btn-sm"
              disabled={filter.page >= totalPages || loading}
              onClick={() =>
                setFilter((prev) => ({ ...prev, page: prev.page + 1 }))
              }
            >
              下一页
            </button>
          </div>
        </div>
      </section>

      {editing && (
        <div className="modal-backdrop" role="presentation" onClick={closeEdit}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-user-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <h2 className="modal-title" id="edit-user-title">
                编辑用户：{editing.username}
              </h2>
              <button
                type="button"
                className="btn btn-default btn-sm"
                onClick={closeEdit}
                disabled={editState.isSubmitting}
              >
                关闭
              </button>
            </div>
            <form onSubmit={handleEditSubmit(onEdit)} noValidate>
              <label className="field">
                <span>姓名</span>
                <input
                  {...registerEdit('name')}
                  aria-invalid={editState.errors.name ? 'true' : undefined}
                />
                {editState.errors.name && (
                  <p className="field-error">
                    {editState.errors.name.message}
                  </p>
                )}
              </label>
              <label className="field">
                <span>角色</span>
                <select
                  {...registerEdit('role')}
                  disabled={editing.username === 'admin'}
                  title={
                    editing.username === 'admin'
                      ? '内置管理员不可修改角色'
                      : undefined
                  }
                >
                  {ROLE_ENTRIES.map(([role, label]) => (
                    <option key={role} value={role}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>新密码（留空则不修改）</span>
                <input
                  type="password"
                  {...registerEdit('password')}
                  placeholder="至少 6 个字符"
                  autoComplete="new-password"
                  aria-invalid={editState.errors.password ? 'true' : undefined}
                />
                {editState.errors.password && (
                  <p className="field-error">
                    {editState.errors.password.message}
                  </p>
                )}
              </label>
              {editError && <p className="error">{editError}</p>}
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-default"
                  onClick={closeEdit}
                  disabled={editState.isSubmitting}
                >
                  取消
                </button>
                <button
                  className="btn btn-primary"
                  disabled={editState.isSubmitting}
                >
                  {editState.isSubmitting ? '保存中…' : '保存'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
