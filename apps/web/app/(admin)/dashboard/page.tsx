'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import type { Health, PaginatedUsers, UserRole } from '@/lib/types';

// 列表接口已分页，统计只取 total 即可（pageSize=1 减少传输）
async function fetchUserCount(role?: UserRole): Promise<number> {
  const params = new URLSearchParams({ page: '1', pageSize: '1' });
  if (role) {
    params.set('role', role);
  }
  const result = await apiFetch<PaginatedUsers>(`/users?${params.toString()}`);
  return result.total;
}

export default function DashboardPage() {
  const [stats, setStats] = useState({ total: 0, admin: 0, editor: 0, viewer: 0 });
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      fetchUserCount(),
      fetchUserCount('admin'),
      fetchUserCount('editor'),
      fetchUserCount('viewer'),
      apiFetch<Health>('/health'),
    ])
      .then(([total, admin, editor, viewer, healthInfo]) => {
        setStats({ total, admin, editor, viewer });
        setHealth(healthInfo);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : '加载失败');
      });
  }, []);

  return (
    <div className="stack">
      <section className="stat-grid">
        <article className="stat-card">
          <span className="stat-label">用户总数</span>
          <strong className="stat-value">{stats.total}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">管理员</span>
          <strong className="stat-value">{stats.admin}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">编辑</span>
          <strong className="stat-value">{stats.editor}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">访客</span>
          <strong className="stat-value">{stats.viewer}</strong>
        </article>
      </section>

      <section className="panel">
        <h2 className="panel-title">接口状态</h2>
        {error ? (
          <p className="error">{error}</p>
        ) : health ? (
          <p className="status-ok">
            API 正常 · 最近检查 {new Date(health.time).toLocaleString('zh-CN')}
          </p>
        ) : (
          <p className="muted">检查中…</p>
        )}
      </section>

      <section className="panel">
        <h2 className="panel-title">练习路线</h2>
        <ul className="tips">
          <li>用 Docker 跑 PostgreSQL，把数据库从 SQLite 迁过去</li>
          <li>加基于角色的权限守卫（RolesGuard），限制 editor/viewer 的写操作</li>
          <li>补测试：Nest 用 Jest + Supertest，前端用 Vitest + Testing Library</li>
          <li>服务端数据交给 React Query / SWR，统一加载与刷新状态</li>
          <li>把前后端共享类型抽成独立包，或由 OpenAPI 生成</li>
        </ul>
      </section>
    </div>
  );
}
