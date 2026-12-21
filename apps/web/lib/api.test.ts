import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiFetch, clearApiCache } from './api';

function mockResponse(status: number, body?: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

const fetchMock = vi.fn();

beforeEach(() => {
  clearApiCache();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('apiFetch', () => {
  it('GET 请求携带 credentials=include 且禁用 HTTP 缓存', async () => {
    fetchMock.mockResolvedValueOnce(mockResponse(200, { ok: 1 }));
    await apiFetch('/users');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.credentials).toBe('include');
    expect(init.cache).toBe('no-store');
  });

  it('并发相同的 GET 只发一次请求（StrictMode 去重）', async () => {
    let resolveFetch!: (value: Response) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    const first = apiFetch<{ items: number[] }>('/users?page=1');
    const second = apiFetch<{ items: number[] }>('/users?page=1');
    resolveFetch(mockResponse(200, { items: [1, 2] }));
    const [a, b] = await Promise.all([first, second]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a).toEqual({ items: [1, 2] });
    expect(b).toBe(a);
  });

  it('30 秒内重复 GET 命中内存缓存，不再发请求', async () => {
    fetchMock.mockResolvedValueOnce(mockResponse(200, [{ id: 1 }]));
    const first = await apiFetch('/users');
    const second = await apiFetch('/users');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
  });

  it('超过 30 秒缓存过期后会重新请求', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    fetchMock.mockResolvedValueOnce(mockResponse(200, []));
    fetchMock.mockResolvedValueOnce(mockResponse(200, []));
    await apiFetch('/users');
    vi.advanceTimersByTime(30_001);
    await apiFetch('/users');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('写操作成功后清空 GET 缓存', async () => {
    fetchMock.mockResolvedValueOnce(mockResponse(200, [{ id: 1 }]));
    await apiFetch('/users');

    fetchMock.mockResolvedValueOnce(mockResponse(201, { id: 2 }));
    await apiFetch('/users', { method: 'POST', body: JSON.stringify({}) });

    fetchMock.mockResolvedValueOnce(
      mockResponse(200, [{ id: 1 }, { id: 2 }]),
    );
    const fresh = await apiFetch<{ id: number }[]>('/users');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fresh).toHaveLength(2);
  });

  it('遇到 401 时清空缓存', async () => {
    fetchMock.mockResolvedValueOnce(mockResponse(200, [{ id: 1 }]));
    await apiFetch('/users');

    fetchMock.mockResolvedValueOnce(
      mockResponse(401, {
        code: 'TOKEN_INVALID',
        message: '登录已过期，请重新登录',
        statusCode: 401,
      }),
    );
    await expect(apiFetch('/auth/profile')).rejects.toMatchObject({
      status: 401,
      code: 'TOKEN_INVALID',
    });

    fetchMock.mockResolvedValueOnce(mockResponse(200, []));
    await apiFetch('/users');
    expect(fetchMock).toHaveBeenCalledTimes(3);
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
});
