'use client';

import { Button, Result, Spin } from 'antd';
import { usePathname, useRouter } from 'next/navigation';
import AdminShell from '@/components/admin-shell';
import { useLogout, useProfile } from '@/lib/queries';
import { useLayoutPreference } from '@/lib/use-layout-preference';

const PAGE_META = {
  '/dashboard': { title: '仪表盘', subtitle: '用户概览与接口运行状态' },
  '/users': { title: '用户管理', subtitle: '账号的新增、编辑、删除与角色分配' },
  '/inventory': { title: '库存管理', subtitle: '商品、仓库、库存与出入库单据' },
  '/audit': { title: '操作审计', subtitle: '记录谁修改了什么，支持管理员分页查询与筛选' },
  '/profile': { title: '个人中心', subtitle: '本人资料、密码与登录会话管理' },
} as const;

export default function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  const router = useRouter();
  const profileQuery = useProfile();
  const logoutMutation = useLogout();
  const { layout, switching, toggle: toggleLayout } = useLayoutPreference();

  const selectedKey = pathname.startsWith('/profile') ? '/profile'
    : pathname.startsWith('/users') ? '/users'
    : pathname.startsWith('/inventory') ? '/inventory'
    : pathname.startsWith('/audit') ? '/audit' : '/dashboard';
  const pageMeta = PAGE_META[selectedKey];

  if (profileQuery.isPending) {
    return (
      <div className="page-center">
        <Spin size="large" />
      </div>
    );
  }

  // 401 已由 Providers 里的全局处理器清 Cookie 并跳转，这里只兜底展示其他错误
  if (profileQuery.isError) {
    return (
      <div className="page-center">
        <Result
          status="error"
          title="无法获取登录信息"
          subTitle={
            profileQuery.error instanceof Error
              ? profileQuery.error.message
              : undefined
          }
          extra={
            <Button type="primary" onClick={() => router.replace('/login')}>
              去登录
            </Button>
          }
        />
      </div>
    );
  }

  async function handleLogout() {
    try {
      await logoutMutation.mutateAsync();
    } catch {
      // 接口失败也回登录页
    }
    router.replace('/login');
  }

  return (
    <AdminShell
      layout={layout}
      switching={switching}
      onToggleLayout={toggleLayout}
      selectedKey={selectedKey}
      title={pageMeta.title}
      subtitle={pageMeta.subtitle}
      me={profileQuery.data}
      onLogout={handleLogout}
      logoutPending={logoutMutation.isPending}
    >
      {children}
    </AdminShell>
  );
}
