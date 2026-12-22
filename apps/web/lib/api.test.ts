import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiFetch } from './api';

function mockResponse(status: number, body?: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiFetch', () => {
  it('GET 请求携带 credentials=include 且禁用 HTTP 缓存', async () => {
    fetchMock.mockResolvedValueOnce(mockResponse(200, { ok: 1 }));
    await apiFetch('/users');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://localhost:3001/users');
    expect(init.credentials).toBe('include');
    expect(init.cache).toBe('no-store');
  });

  it('204 响应直接返回 undefined，不解析 JSON', async () => {
    fetchMock.mockResolvedValueOnce(mockResponse(204));
    const result = await apiFetch('/users/1', { method: 'DELETE' });
    expect(result).toBeUndefined();
  });

  it('失败时抛出 ApiError，带上后端 code 与 message', async () => {
    fetchMock.mockResolvedValueOnce(
      mockResponse(409, {
        code: 'USERNAME_TAKEN',
        message: '用户名已存在',
        statusCode: 409,
      }),
    );
    const error = await apiFetch('/users', {
      method: 'POST',
      body: '{}',
    }).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 409,
      code: 'USERNAME_TAKEN',
      message: '用户名已存在',
    });
  });

  it('401 自动刷新后只重试一次，并保留请求方法和内容', async () => {
    fetchMock
      .mockResolvedValueOnce(mockResponse(401, { code: 'TOKEN_INVALID' }))
      .mockResolvedValueOnce(mockResponse(200, { user: {} }))
      .mockResolvedValueOnce(mockResponse(201, { id: 4 }));
    const body = JSON.stringify({ username: 'new_user' });
    await expect(apiFetch('/users', { method: 'POST', body })).resolves.toEqual({ id: 4 });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'http://localhost:3001/users',
      'http://localhost:3001/auth/refresh',
      'http://localhost:3001/users',
    ]);
    expect(fetchMock.mock.calls[2][1]).toMatchObject({
      method: 'POST', body, credentials: 'include', cache: 'no-store',
    });
  });

  it('并发 401 共享一次 refresh 请求', async () => {
    let releaseRefresh!: (response: Response) => void;
    let announceRefresh!: () => void;
    const refreshResponse = new Promise<Response>((resolve) => { releaseRefresh = resolve; });
    const refreshStarted = new Promise<void>((resolve) => { announceRefresh = resolve; });
    const attempts = new Map<string, number>();
    fetchMock.mockImplementation((url: string) => {
      if (url.endsWith('/auth/refresh')) {
        announceRefresh();
        return refreshResponse;
      }
      const count = attempts.get(url) ?? 0;
      attempts.set(url, count + 1);
      return Promise.resolve(mockResponse(count === 0 ? 401 : 200, { url }));
    });
    const users = apiFetch('/users');
    const stats = apiFetch('/users/stats');
    await refreshStarted;
    releaseRefresh(mockResponse(200, { user: {} }));
    await Promise.all([users, stats]);
    expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/auth/refresh'))).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('刷新完成后较晚返回的旧 401 不会再次轮换 refresh token', async () => {
    let releaseLateResponse!: (response: Response) => void;
    const lateResponse = new Promise<Response>((resolve) => { releaseLateResponse = resolve; });
    const attempts = new Map<string, number>();
    fetchMock.mockImplementation((url: string) => {
      if (url.endsWith('/auth/refresh')) return Promise.resolve(mockResponse(200, { user: {} }));
      const count = attempts.get(url) ?? 0;
      attempts.set(url, count + 1);
      if (url.endsWith('/users/stats') && count === 0) return lateResponse;
      return Promise.resolve(mockResponse(count === 0 ? 401 : 200, { url }));
    });
    const users = apiFetch('/users');
    const stats = apiFetch('/users/stats');
    await users;
    releaseLateResponse(mockResponse(401));
    await stats;
    expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/auth/refresh'))).toHaveLength(1);
  });

  it('重试仍为 401 时停止，不形成刷新循环', async () => {
    fetchMock
      .mockResolvedValueOnce(mockResponse(401))
      .mockResolvedValueOnce(mockResponse(200, { user: {} }))
      .mockResolvedValueOnce(mockResponse(401, { code: 'TOKEN_INVALID' }));
    await expect(apiFetch('/users')).rejects.toMatchObject({ status: 401, code: 'TOKEN_INVALID' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('refresh 失效时不再重发业务请求', async () => {
    fetchMock
      .mockResolvedValueOnce(mockResponse(401))
      .mockResolvedValueOnce(mockResponse(401, { code: 'REFRESH_TOKEN_INVALID' }));
    await expect(apiFetch('/users')).rejects.toMatchObject({ status: 401, code: 'REFRESH_TOKEN_INVALID' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each(['/auth/login', '/auth/refresh', '/auth/logout'])('%s 的 401 不触发自动刷新', async (path) => {
    fetchMock.mockResolvedValueOnce(mockResponse(401, { code: 'AUTH_REQUIRED' }));
    await expect(apiFetch(path, { method: 'POST' })).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each(['/auth/login', '/auth/logout'])('跨越 %s 后旧写请求的 401 不使用新身份重试', async (action) => {
    let releaseOldRequest!: (response: Response) => void;
    const oldResponse = new Promise<Response>((resolve) => { releaseOldRequest = resolve; });
    fetchMock.mockImplementation((url: string) => {
      if (url.endsWith('/users')) return oldResponse;
      return Promise.resolve(mockResponse(200, { user: {} }));
    });
    const oldWrite = apiFetch('/users', { method: 'POST', body: '{}' });
    await apiFetch(action, { method: 'POST', body: '{}' });
    releaseOldRequest(mockResponse(401, { code: 'TOKEN_INVALID' }));
    const error = await oldWrite.catch((error: unknown) => error);
    expect(error).not.toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ message: '登录会话已变化，请重新操作' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('登录等待正在进行的 refresh，旧请求不能在刷新完成后重试', async () => {
    let releaseRefresh!: (response: Response) => void;
    let announceRefresh!: () => void;
    const refreshResponse = new Promise<Response>((resolve) => { releaseRefresh = resolve; });
    const refreshStarted = new Promise<void>((resolve) => { announceRefresh = resolve; });
    fetchMock.mockImplementation((url: string) => {
      if (url.endsWith('/auth/refresh')) {
        announceRefresh();
        return refreshResponse;
      }
      return Promise.resolve(mockResponse(url.endsWith('/users') ? 401 : 200, { user: {} }));
    });
    const oldWrite = apiFetch('/users', { method: 'POST', body: '{}' });
    const oldResult = oldWrite.catch((error: unknown) => error);
    await refreshStarted;
    const loggingIn = apiFetch('/auth/login', { method: 'POST', body: '{}' });
    const loginStartedEarly = fetchMock.mock.calls.some(([url]) => url.endsWith('/auth/login'));
    releaseRefresh(mockResponse(200, { user: {} }));
    await loggingIn;
    expect(loginStartedEarly).toBe(false);
    expect(await oldResult).not.toBeInstanceOf(ApiError);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'http://localhost:3001/users',
      'http://localhost:3001/auth/refresh',
      'http://localhost:3001/auth/login',
    ]);
  });

  it('403 权限不足不会触发 refresh', async () => {
    fetchMock.mockResolvedValueOnce(mockResponse(403, { code: 'FORBIDDEN' }));
    await expect(apiFetch('/users')).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('刷新网络失败保留网络错误，不误判为会话失效', async () => {
    const error = new TypeError('Failed to fetch');
    fetchMock.mockResolvedValueOnce(mockResponse(401)).mockRejectedValueOnce(error);
    await expect(apiFetch('/users')).rejects.toBe(error);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('校验失败的数组消息会拼接成一条提示', async () => {
    fetchMock.mockResolvedValueOnce(
      mockResponse(400, {
        code: 'VALIDATION_FAILED',
        message: ['page 最小为 1', '角色不合法'],
        statusCode: 400,
      }),
    );
    await expect(apiFetch('/users?page=0')).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_FAILED',
      message: 'page 最小为 1；角色不合法',
    });
  });
});
