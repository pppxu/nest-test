'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { clearToken, getToken } from '@/lib/auth';
import type { User } from '@/lib/types';

const NAV_ITEMS = [
  { href: '/dashboard', label: '仪表盘' },
  { href: '/users', label: '用户管理' },
];

export default function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<User | null>(null);

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    setReady(true);
    apiFetch<User>('/auth/profile')
      .then(setMe)
      .catch(() => {
        clearToken();
        router.replace('/login');
      });
  }, [router]);

  function logout() {
    clearToken();
    router.replace('/login');
  }

  if (!ready) {
    return <div className="page-loading">加载中…</div>;
  }

  const title = pathname.startsWith('/users') ? '用户管理' : '仪表盘';

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">Admin Lab</div>
        <nav className="nav">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={
                pathname.startsWith(item.href) ? 'nav-item active' : 'nav-item'
              }
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="sidebar-footer">
          <span className="sidebar-user">
            {me ? `${me.name}（${me.username}）` : '已登录'}
          </span>
          <button className="btn btn-ghost btn-sm" onClick={logout}>
            退出
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <span className="topbar-title">{title}</span>
          <span className="muted">React · Next.js · NestJS</span>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
