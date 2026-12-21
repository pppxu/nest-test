export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    // 后端统一错误体里的机器可读业务码，如 USERNAME_TAKEN
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// ---------- 前端 GET 请求缓存 ----------
// 解决两个问题：
// 1. 开发模式 StrictMode 会把 useEffect 执行两次 → 并发去重只发一个请求
// 2. 页面来回切换每次都重新拉数据 → 30 秒内直接复用内存结果
// 写操作成功或遇到 401 时整体清空，保证增删改后立刻看到新数据
const GET_CACHE_TTL_MS = 30_000;

interface GetCacheEntry {
  expiresAt: number;
  data?: unknown;
  pending?: Promise<unknown>;
}

const getCache = new Map<string, GetCacheEntry>();

export function clearApiCache(): void {
  getCache.clear();
}

async function doFetch<T>(path: string, init: RequestInit): Promise<T> {
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers,
    // 登录态在 HttpOnly Cookie 里，跨端口请求必须显式携带
    credentials: 'include',
    // 不读/不写浏览器 HTTP 缓存，避免 304 和按 URL 缓存串用户
    cache: 'no-store',
  });
  if (!response.ok) {
    let message = `请求失败 (${response.status})`;
    let code: string | undefined;
    try {
      const body = await response.json();
      if (typeof body.message === 'string') {
        message = body.message;
      } else if (Array.isArray(body.message)) {
        message = body.message.join('；');
      }
      if (typeof body.code === 'string') {
        code = body.code;
      }
    } catch {
      // 响应体不是 JSON 时保留默认提示
    }
    throw new ApiError(response.status, message, code);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  const cacheKey = `${API_URL}${path}`;

  if (method === 'GET') {
    const entry = getCache.get(cacheKey);
    if (entry?.pending) {
      return entry.pending as Promise<T>;
    }
    if (entry && entry.expiresAt > Date.now()) {
      return entry.data as T;
    }
    if (entry) {
      getCache.delete(cacheKey);
    }
  }

  const request = doFetch<T>(path, init).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 401) {
      getCache.clear();
    }
    throw error;
  });

  if (method === 'GET') {
    const entry: GetCacheEntry = {
      expiresAt: Number.POSITIVE_INFINITY,
      pending: request,
    };
    getCache.set(cacheKey, entry);
    request.then(
      (data) => {
        entry.data = data;
        entry.pending = undefined;
        entry.expiresAt = Date.now() + GET_CACHE_TTL_MS;
      },
      () => {
        if (getCache.get(cacheKey) === entry) {
          getCache.delete(cacheKey);
        }
      },
    );
  } else {
    // 写操作（POST/PATCH/DELETE）成功后清空所有 GET 缓存
    request.then(
      () => getCache.clear(),
      () => undefined,
    );
  }

  return request;
}
