'use client';

import { AntdRegistry } from '@ant-design/nextjs-registry';
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as AntdApp, ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { useState } from 'react';
import { ApiError, apiFetch } from '@/lib/api';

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
    queryCache: new QueryCache({
      onError: (error) => {
        // 任何查询拿到 401（Cookie 过期/被清）都统一清理并跳登录页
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
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <QueryClientProvider client={queryClient}>
            {children}
          </QueryClientProvider>
        </AntdApp>
      </ConfigProvider>
    </AntdRegistry>
  );
}
