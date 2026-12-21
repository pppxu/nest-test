'use client';

import {
  DashboardOutlined,
  LogoutOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons';
import {
  Avatar,
  Button,
  Layout,
  Menu,
  Result,
  Space,
  Spin,
  Typography,
} from 'antd';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useLogout, useProfile } from '@/lib/queries';

const { Sider, Header, Content } = Layout;

export default function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  const router = useRouter();
  const profileQuery = useProfile();
  const logoutMutation = useLogout();

  const isUsers = pathname.startsWith('/users');
  const selectedKey = isUsers ? '/users' : '/dashboard';
  const title = isUsers ? '用户管理' : '仪表盘';

  const navItems = [
    {
      key: '/dashboard',
      icon: <DashboardOutlined />,
      label: <Link href="/dashboard">仪表盘</Link>,
    },
    {
      key: '/users',
      icon: <TeamOutlined />,
      label: <Link href="/users">用户管理</Link>,
    },
  ];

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

  const me = profileQuery.data;

  async function handleLogout() {
    try {
      await logoutMutation.mutateAsync();
    } catch {
      // 接口失败也回登录页
    }
    router.replace('/login');
  }

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider width={220} theme="dark">
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            height: '100%',
          }}
        >
          <div
            style={{
              color: '#fff',
              fontSize: 18,
              fontWeight: 700,
              letterSpacing: 0.3,
              padding: '20px 24px 12px',
            }}
          >
            Admin Lab
          </div>
          <Menu
            theme="dark"
            mode="inline"
            selectedKeys={[selectedKey]}
            items={navItems}
            style={{ flex: 1, borderInlineEnd: 0 }}
          />
          <div
            style={{
              padding: 16,
              borderTop: '1px solid rgba(255, 255, 255, 0.12)',
            }}
          >
            <Space direction="vertical" size={10} style={{ width: '100%' }}>
              <Space>
                <Avatar size="small" icon={<UserOutlined />} />
                <Typography.Text
                  style={{ color: 'rgba(255, 255, 255, 0.85)', maxWidth: 140 }}
                  ellipsis
                >
                  {me ? `${me.name}（${me.username}）` : ''}
                </Typography.Text>
              </Space>
              <Button
                block
                ghost
                icon={<LogoutOutlined />}
                loading={logoutMutation.isPending}
                onClick={handleLogout}
              >
                退出
              </Button>
            </Space>
          </div>
        </div>
      </Sider>

      <Layout>
        <Header
          style={{
            background: '#fff',
            padding: '0 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid #f0f0f0',
          }}
        >
          <Typography.Title level={4} style={{ margin: 0 }}>
            {title}
          </Typography.Title>
          <Typography.Text type="secondary">
            React · Next.js · NestJS
          </Typography.Text>
        </Header>
        <Content style={{ padding: 24 }}>
          <Space direction="vertical" size={20} style={{ width: '100%' }}>
            {children}
          </Space>
        </Content>
      </Layout>
    </Layout>
  );
}
