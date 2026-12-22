'use client';

import {
  AppstoreOutlined,
  AuditOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  LayoutOutlined,
  LogoutOutlined,
  PicLeftOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { Avatar, Button, Tooltip, Typography } from 'antd';
import Link from 'next/link';
import type { CurrentUser, Permission } from '@/lib/types';
import { ROLE_LABELS } from '@/lib/types';
import type { AdminLayout } from '@/lib/use-layout-preference';

// 带 permission 的入口按 profile 返回的实时权限隐藏，后端仍会做最终校验
const NAV_ITEMS: {
  key: string;
  label: string;
  icon: React.ReactNode;
  permission?: Permission;
}[] = [
  { key: '/dashboard', label: '仪表盘', icon: <DashboardOutlined /> },
  { key: '/users', label: '用户管理', icon: <TeamOutlined /> },
  { key: '/inventory', label: '库存管理', icon: <DatabaseOutlined />, permission: 'inventory:read' },
  { key: '/audit', label: '操作审计', icon: <AuditOutlined />, permission: 'audit:read' },
  { key: '/profile', label: '个人中心', icon: <UserOutlined /> },
];

interface AdminShellProps {
  layout: AdminLayout;
  switching: boolean;
  onToggleLayout: () => void;
  selectedKey: string;
  title: string;
  subtitle: string;
  me: CurrentUser;
  onLogout: () => void;
  logoutPending: boolean;
  children: React.ReactNode;
}

// 顶部条与侧边栏共用这一份结构，排布差异全部由 .admin-shell[data-layout] 的 CSS 决定，
// 这样切换布局时内容区不会重新挂载
export default function AdminShell({
  layout,
  switching,
  onToggleLayout,
  selectedKey,
  title,
  subtitle,
  me,
  onLogout,
  logoutPending,
  children,
}: AdminShellProps) {
  const initial = (me.name || me.username).trim().charAt(0) || '?';
  const toggleLabel =
    layout === 'top' ? '切换为侧边栏布局' : '切换为顶部导航布局';

  return (
    <div className="admin-shell" data-layout={layout}>
      <header className={`chrome${switching ? ' is-switching' : ''}`}>
        <div className="chrome-inner">
          <Link href="/dashboard" className="brand">
            <span className="brand-mark" aria-hidden="true">
              <AppstoreOutlined />
            </span>
            <span className="brand-text">
              <span className="brand-name">Admin Lab</span>
              <span className="brand-sub">全栈学习后台</span>
            </span>
          </Link>

          <nav className="topnav" aria-label="主导航">
            <span className="nav-label">导航</span>
            {NAV_ITEMS.filter(
              (item) => !item.permission || me.permissions.includes(item.permission),
            ).map((item) => {
              const isActive = item.key === selectedKey;
              return (
                <Link
                  key={item.key}
                  href={item.key}
                  className={`topnav-link${isActive ? ' is-active' : ''}`}
                  aria-current={isActive ? 'page' : undefined}
                >
                  {item.icon}
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="user">
            <div className="user-identity">
              <Avatar size={34} className="avatar">
                {initial}
              </Avatar>
              <div className="user-meta">
                <div className="user-name">{me.name}</div>
                <div className="user-role">{ROLE_LABELS[me.role]}</div>
              </div>
            </div>
            <div className="user-actions">
              <Tooltip title={toggleLabel}>
                <Button
                  type="text"
                  className="layout-toggle"
                  aria-label={toggleLabel}
                  icon={layout === 'top' ? <PicLeftOutlined /> : <LayoutOutlined />}
                  onClick={onToggleLayout}
                />
              </Tooltip>
              <Button
                type="text"
                className="logout"
                aria-label="退出登录"
                icon={<LogoutOutlined />}
                loading={logoutPending}
                onClick={onLogout}
              >
                <span className="logout-text">退出登录</span>
              </Button>
            </div>
          </div>
        </div>
      </header>

      <div className="shell-body">
        <header className="page-header">
          <div className="page-header-inner">
            <div>
              <Typography.Title level={4} style={{ margin: 0 }}>
                {title}
              </Typography.Title>
              <p className="page-header-subtitle">{subtitle}</p>
            </div>
            <Typography.Text type="secondary" className="page-header-note">
              React · Next.js · NestJS
            </Typography.Text>
          </div>
        </header>
        <main className="page-content">
          <div className="page-stack">{children}</div>
        </main>
      </div>
    </div>
  );
}
