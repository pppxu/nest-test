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
