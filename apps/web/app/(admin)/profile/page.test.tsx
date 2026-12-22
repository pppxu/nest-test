import { App as AntdApp } from 'antd';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProfilePage from './page';

const mocks = vi.hoisted(() => ({
  replace: vi.fn(), clear: vi.fn(), update: vi.fn(), password: vi.fn(), revoke: vi.fn(), refetch: vi.fn(),
  sessions: [] as { id: string; createdAt: string; expiresAt: string; current: boolean }[],
  sessionError: null as Error | null,
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: mocks.replace }) }));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ clear: mocks.clear }) }));
vi.mock('@/lib/queries', () => ({
  useProfile: () => ({ data: { id: 4, username: 'profile_user', name: '测试用户', role: 'viewer', permissions: [] } }),
  useUpdateProfile: () => ({ mutateAsync: mocks.update }),
  useChangePassword: () => ({ mutateAsync: mocks.password }),
  useRevokeOtherSessions: () => ({ mutateAsync: mocks.revoke, isPending: false }),
  useLoginSessions: () => ({
    data: mocks.sessions, isFetching: false, isError: !!mocks.sessionError,
    error: mocks.sessionError, refetch: mocks.refetch,
  }),
}));

function renderPage() {
  return render(<AntdApp><ProfilePage /></AntdApp>);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.update.mockReset();
  mocks.password.mockReset();
  mocks.revoke.mockReset();
  mocks.sessionError = null;
  mocks.sessions = [{ id: 'current-session', createdAt: '2026-12-22T00:00:00Z', expiresAt: '2026-12-29T00:00:00Z', current: true }];
});

async function fillPassword(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('原密码'), 'old123');
  await user.type(screen.getByLabelText('新密码'), 'new123');
  await user.type(screen.getByLabelText('确认新密码'), 'new123');
}

async function confirmOtherSessions(user: ReturnType<typeof userEvent.setup>) {
  // Antd 按钮在 jsdom 中可能残留退场中的加载图标，使可访问名称含 loading。
  const buttons = () => screen.getAllByRole('button', { name: /退出其他会话/ });
  await user.click(buttons()[0]);
  await waitFor(() => expect(buttons()).toHaveLength(2));
  await user.click(buttons()[1]);
}

describe('个人中心', () => {
  it('展示本人资料与当前会话，只有当前会话时禁止退出其他会话', () => {
    renderPage();
    expect(screen.getByLabelText('姓名')).toHaveValue('测试用户');
    expect(screen.getByText('profile_user')).toBeVisible();
    expect(screen.getByText('当前会话')).toBeVisible();
    expect(screen.getByRole('button', { name: '退出其他会话' })).toBeDisabled();
  });

  it('保存资料只发送trim后的姓名', async () => {
    mocks.update.mockResolvedValue({ name: '新姓名' });
    renderPage();
    const user = userEvent.setup();
    await user.clear(screen.getByLabelText('姓名'));
    await user.type(screen.getByLabelText('姓名'), ' 新姓名 ');
    await user.click(screen.getByRole('button', { name: '保存资料' }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith({ name: '新姓名' }));
    await waitFor(() => expect(screen.getByLabelText('姓名')).toHaveValue('新姓名'));
  });

  it('保存资料失败时显示错误、保留输入且不提示成功', async () => {
    mocks.update.mockRejectedValueOnce(new Error('无法保存资料'));
    renderPage();
    const user = userEvent.setup();
    await user.clear(screen.getByLabelText('姓名'));
    await user.type(screen.getByLabelText('姓名'), '未保存姓名');
    await user.click(screen.getByRole('button', { name: '保存资料' }));
    expect(await screen.findByText('无法保存资料')).toBeVisible();
    expect(screen.getByLabelText('姓名')).toHaveValue('未保存姓名');
    expect(screen.queryByText('资料已更新')).not.toBeInTheDocument();
  });

  it('空姓名和空密码显示校验消息，不调用接口', async () => {
    renderPage();
    const user = userEvent.setup();
    await user.clear(screen.getByLabelText('姓名'));
    await user.click(screen.getByRole('button', { name: '保存资料' }));
    await waitFor(() => expect(screen.getByText('姓名不能为空')).toBeVisible());
    await user.click(screen.getByRole('button', { name: '修改密码并重新登录' }));
    await waitFor(() => expect(screen.getByText('请输入原密码')).toBeVisible());
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.password).not.toHaveBeenCalled();
  });

  it('确认密码不一致时不发送请求', async () => {
    renderPage();
    const user = userEvent.setup();
    await fillPassword(user);
    await user.type(screen.getByLabelText('确认新密码'), 'different');
    await user.click(screen.getByRole('button', { name: '修改密码并重新登录' }));
    await waitFor(() => expect(screen.getByText('两次输入的新密码不一致')).toBeVisible());
    expect(mocks.password).not.toHaveBeenCalled();
  });

  it('原密码错误时保留页面和输入，不清缓存、不跳登录', async () => {
    mocks.password.mockRejectedValue(new Error('原密码不正确'));
    renderPage();
    const user = userEvent.setup();
    await fillPassword(user);
    await user.click(screen.getByRole('button', { name: '修改密码并重新登录' }));
    expect(await screen.findByText('原密码不正确')).toBeVisible();
    expect(screen.getByLabelText('原密码')).toHaveValue('old123');
    expect(mocks.clear).not.toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it('改密成功不发送确认密码，清缓存并回登录页', async () => {
    mocks.password.mockResolvedValue(undefined);
    renderPage();
    const user = userEvent.setup();
    await fillPassword(user);
    await user.click(screen.getByRole('button', { name: '修改密码并重新登录' }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/login'));
    expect(mocks.password).toHaveBeenCalledWith({ currentPassword: 'old123', newPassword: 'new123' });
    expect(mocks.clear).toHaveBeenCalledTimes(1);
  });

  it('退出其他会话需要确认，取消不发送请求', async () => {
    mocks.sessions.push({ ...mocks.sessions[0], id: 'other-session', current: false });
    mocks.revoke.mockResolvedValue(undefined);
    renderPage();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '退出其他会话' }));
    await user.click(await screen.findByRole('button', { name: /取\s*消/ }));
    expect(mocks.revoke).not.toHaveBeenCalled();
    const popup = document.querySelector('.ant-popover')!;
    await waitFor(() => expect(popup).toHaveClass('ant-zoom-big-leave-active'));
    // jsdom 不执行 CSS 动画，模拟浏览器完成退场后的事件。
    fireEvent.animationEnd(popup);
    fireEvent.transitionEnd(popup, { propertyName: 'opacity' });
    await waitFor(() => expect(popup).toHaveClass('ant-popover-hidden'));
    await user.click(screen.getAllByRole('button', { name: '退出其他会话' })[0]);
    const buttons = await screen.findAllByRole('button', { name: '退出其他会话' });
    await user.click(buttons[1]);
    await waitFor(() => expect(mocks.revoke).toHaveBeenCalledTimes(1));
  });

  it('退出其他会话失败时显示错误，可再次确认重试成功', async () => {
    mocks.sessions.push({ ...mocks.sessions[0], id: 'other-session', current: false });
    mocks.revoke.mockRejectedValueOnce(new Error('退出其他会话失败'));
    renderPage();
    const user = userEvent.setup();
    await confirmOtherSessions(user);
    expect(await screen.findByText('退出其他会话失败')).toBeVisible();
    expect(screen.queryByText('已退出其他会话')).not.toBeInTheDocument();
    expect(screen.getByText('当前会话')).toBeVisible();
    expect(mocks.revoke).toHaveBeenCalledTimes(1);

    const popup = document.querySelector('.ant-popover')!;
    await waitFor(() => expect(popup).toHaveClass('ant-zoom-big-leave-active'));
    fireEvent.animationEnd(popup);
    fireEvent.transitionEnd(popup, { propertyName: 'opacity' });
    await waitFor(() => expect(popup).toHaveClass('ant-popover-hidden'));
    mocks.revoke.mockResolvedValueOnce(undefined);
    await confirmOtherSessions(user);
    await waitFor(() => expect(screen.getByText('已退出其他会话')).toBeVisible());
    expect(screen.queryByText('退出其他会话失败')).not.toBeInTheDocument();
    expect(mocks.revoke).toHaveBeenCalledTimes(2);
  });

  it('超过 5 条会话时分页展示，避免漏掉其他会话', async () => {
    mocks.sessions = Array.from({ length: 6 }, (_, index) => ({
      id: `sess-00${index + 1}`,
      createdAt: `2026-12-2${index}T00:00:00Z`,
      expiresAt: '2026-12-30T00:00:00Z',
      current: index === 0,
    }));
    renderPage();
    const user = userEvent.setup();
    expect(screen.getByText('sess-001')).toBeVisible();
    expect(screen.getByText('sess-005')).toBeVisible();
    expect(screen.queryByText('sess-006')).not.toBeInTheDocument();
    await user.click(screen.getByTitle('2').querySelector('a')!);
    expect(await screen.findByText('sess-006')).toBeVisible();
    expect(screen.queryByText('sess-001')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '退出其他会话' })).toBeEnabled();
  });

  it('会话加载失败时显示错误并提供刷新入口', async () => {
    mocks.sessionError = new Error('无法加载会话');
    renderPage();
    expect(screen.getByText('无法加载会话')).toBeVisible();
    await userEvent.setup().click(screen.getByRole('button', { name: '刷新会话' }));
    expect(mocks.refetch).toHaveBeenCalledTimes(1);
  });
});
