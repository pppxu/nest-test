'use client';

import { AntdRegistry } from '@ant-design/nextjs-registry';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as AntdApp, ConfigProvider } from 'antd';
import type { ThemeConfig } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { useState } from 'react';
import { ApiError, apiFetch } from '@/lib/api';

// 设计令牌（Data-Dense Dashboard 风格）：globals.css 里的 :root 变量与此处保持同一套色板
const themeConfig: ThemeConfig = {
  token: {
    colorPrimary: '#1E40AF',
    colorInfo: '#1E40AF',
    colorSuccess: '#15803D',
    colorWarning: '#B45309',
    colorError: '#DC2626',
    colorTextBase: '#0F172A',
    colorBgLayout: '#F8FAFC',
    colorBorderSecondary: '#E2E8F0',
    borderRadius: 8,
    fontSize: 14,
    fontFamily:
      "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC', sans-serif",
  },
  components: {
    Layout: {
      siderBg: '#0F172A',
      headerBg: '#FFFFFF',
      bodyBg: '#F8FAFC',
    },
    Menu: {
      darkItemBg: 'transparent',
      darkItemColor: '#CBD5E1',
      darkItemHoverBg: 'rgba(148, 163, 184, 0.12)',
      darkItemSelectedBg: 'rgba(59, 130, 246, 0.16)',
      darkItemSelectedColor: '#FFFFFF',
      itemBorderRadius: 8,
      itemHeight: 44,
    },
  },
};

let redirectingToLogin = false;

async function handleUnauthorized(queryClient: QueryClient) {
  if (redirectingToLogin) {
    return;
  }
  redirectingToLogin = true;
  try {
    // 先让后端清掉失效的 Cookie，否则 proxy 会把 /login 再重定向回 /dashboard 造成循环
    await apiFetch('/auth/logout', { method: 'POST' });
  } catch {
    // Cookie 可能已失效，忽略登出失败
  }
  queryClient.clear();
  window.location.assign('/login');
}

function createQueryClient(): QueryClient {
  let client: QueryClient;
  client = new QueryClient({
    defaultOptions: {
      queries: {
        // 30 秒内切换页面直接复用缓存，不重新请求
        staleTime: 30_000,
        retry: false,
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
    },
    mutationCache: new MutationCache({
      onError: (error) => {
        if (error instanceof ApiError && error.status === 401) {
          void handleUnauthorized(client);
        }
      },
    }),
    queryCache: new QueryCache({
      onError: (error) => {
        // 自动刷新仍然返回 401 时，清理会话并跳登录页。
        if (error instanceof ApiError && error.status === 401) {
          void handleUnauthorized(client);
        }
      },
    }),
  });
  return client;
}

export default function Providers({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [queryClient] = useState(createQueryClient);

  return (
    <AntdRegistry>
      <ConfigProvider locale={zhCN} theme={themeConfig}>
        <AntdApp>
          <QueryClientProvider client={queryClient}>
            {children}
          </QueryClientProvider>
        </AntdApp>
      </ConfigProvider>
    </AntdRegistry>
  );
}
