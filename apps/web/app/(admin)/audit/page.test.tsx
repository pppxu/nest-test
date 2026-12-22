import { App as AntdApp } from 'antd';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AuditPage from './page';

type AuditLogItem = {
  id: number;
  actorId: number;
  actorUsername: string;
  action: 'user.update' | 'user.create';
  targetType: 'user';
  targetId: string | null;
  targetLabel: string;
  createdAt: string;
  changes: { field: string; before?: string; after?: string; changed?: boolean }[];
};

const mocks = vi.hoisted(() => ({
  refetch: vi.fn(),
  permissions: ['audit:read'] as string[],
  items: [] as AuditLogItem[],
  total: 0,
  error: null as Error | null,
  queryArgs: [] as unknown[][],
}));

vi.mock('@/lib/queries', () => ({
  useProfile: () => ({
    data: { id: 1, username: 'admin', name: '管理员', role: 'admin', permissions: mocks.permissions },
  }),
  useAuditLogs: (query: unknown, enabled?: boolean) => {
    mocks.queryArgs.push([query, enabled]);
    return {
      data: { items: mocks.items, total: mocks.total, page: 1, pageSize: 10 },
      isFetching: false,
      isError: !!mocks.error,
      error: mocks.error,
      refetch: mocks.refetch,
    };
  },
}));

function renderPage() {
  return render(
    <AntdApp>
      <AuditPage />
    </AntdApp>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.permissions = ['audit:read'];
  mocks.error = null;
  mocks.queryArgs = [];
  mocks.total = 1;
  mocks.items = [
    {
      id: 1,
      actorId: 1,
      actorUsername: 'admin',
      action: 'user.update',
      targetType: 'user',
      targetId: '4',
      targetLabel: 'alice',
      createdAt: '2026-12-22T08:00:00.000Z',
      changes: [
        { field: 'name', before: '旧名', after: '新名' },
        { field: 'password', changed: true },
      ],
    },
  ];
});

describe('操作审计页', () => {
  it('管理员看到审计记录与格式化后的变更内容', () => {
    renderPage();
    expect(screen.getByText('审计日志')).toBeVisible();
    expect(screen.getByText('admin')).toBeVisible();
    expect(screen.getByText('修改用户')).toBeVisible();
    expect(screen.getByText('alice')).toBeVisible();
    expect(screen.getByText('姓名：旧名 → 新名')).toBeVisible();
    expect(screen.getByText('密码：已变更')).toBeVisible();
    expect(mocks.queryArgs[0]?.[1]).toBe(true);
  });

  it('无 audit:read 权限时显示无权提示且不请求审计数据', () => {
    mocks.permissions = [];
    renderPage();
    expect(screen.getByText('无权查看操作审计')).toBeVisible();
    expect(screen.queryByText('审计日志')).not.toBeInTheDocument();
    expect(mocks.queryArgs[0]?.[1]).toBe(false);
  });

  it('加载失败时显示错误并可点击刷新重试', async () => {
    mocks.error = new Error('无法加载审计记录');
    renderPage();
    expect(screen.getByText('无法加载审计记录')).toBeVisible();
    await userEvent.setup().click(screen.getByRole('button', { name: /刷\s*新/ }));
    expect(mocks.refetch).toHaveBeenCalledTimes(1);
  });

  it('输入操作者关键字会防抖写入筛选条件', async () => {
    renderPage();
    await userEvent.setup().type(screen.getByLabelText('搜索操作者用户名'), 'editor');
    await waitFor(() => {
      const lastQuery = mocks.queryArgs[mocks.queryArgs.length - 1]?.[0] as {
        actor: string;
        page: number;
      };
      expect(lastQuery).toMatchObject({ actor: 'editor', page: 1 });
    });
  });

  it('切换分页后选择动作筛选会回到第一页并带上筛选参数', async () => {
    mocks.items = Array.from({ length: 10 }, (_, index) => ({
      ...mocks.items[0],
      id: index + 1,
      action: 'user.create',
      targetLabel: `user_${index + 1}`,
      changes: [{ field: 'username', after: `user_${index + 1}` }],
    }));
    mocks.total = 25;
    renderPage();
    const user = userEvent.setup();
    await user.click(screen.getByTitle('2').querySelector('a')!);
    await waitFor(() => {
      const lastQuery = mocks.queryArgs[mocks.queryArgs.length - 1]?.[0] as { page: number };
      expect(lastQuery.page).toBe(2);
    });
    await user.click(screen.getByLabelText('按动作筛选'));
    await user.click(await screen.findByText('修改用户'));
    await waitFor(() => {
      const lastQuery = mocks.queryArgs[mocks.queryArgs.length - 1]?.[0] as {
        action: string;
        page: number;
      };
      expect(lastQuery).toMatchObject({ action: 'user.update', page: 1 });
    });
  });
});
