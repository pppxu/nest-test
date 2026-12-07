'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import type { Health, User } from '@/lib/types';

export default function DashboardPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([apiFetch<User[]>('/users'), apiFetch<Health>('/health')])
      .then(([userList, healthInfo]) => {
        setUsers(userList);
        setHealth(healthInfo);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : '加载失败');
      });
  }, []);

  const adminCount = users.filter((user) => user.role === 'admin').length;
  const editorCount = users.filter((user) => user.role === 'editor').length;
  const viewerCount = users.filter((user) => user.role === 'viewer').length;

  return (
    <div className="stack">
      <section className="stat-grid">
        <article className="stat-card">
          <span className="stat-label">用户总数</span>
          <strong className="stat-value">{users.length}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">管理员</span>
          <strong className="stat-value">{adminCount}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">编辑</span>
          <strong className="stat-value">{editorCount}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">访客</span>
          <strong className="stat-value">{viewerCount}</strong>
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
          <li>把内存数据换成 SQLite / PostgreSQL（TypeORM 或 Prisma）</li>
          <li>给用户列表加分页、搜索和角色筛选</li>
          <li>增加 PATCH 接口，支持修改用户信息和角色</li>
          <li>用 React Hook Form + Zod 重构表单校验</li>
          <li>把 token 换成 HttpOnly Cookie，并加 Next.js middleware 守卫</li>
        </ul>
      </section>
    </div>
  );
}
