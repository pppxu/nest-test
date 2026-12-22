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

let refreshPromise: Promise<void> | undefined;
let refreshGeneration = 0;
let authEpoch = 0;
let passwordChangePromise: Promise<void> | undefined;

async function parseResponse<T>(response: Response): Promise<T> {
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

async function refreshSession(): Promise<void> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const response = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
      });
      await parseResponse(response);
      refreshGeneration += 1;
    })().finally(() => {
      refreshPromise = undefined;
    });
  }
  return refreshPromise;
}

async function requestWithRefresh<T>(
  path: string,
  init: RequestInit,
  changingPassword = false,
): Promise<T> {
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  const options: RequestInit = {
    ...init,
    headers,
    credentials: 'include',
    cache: 'no-store',
  };
  const action = path.split('?')[0];
  const authAction = ['/auth/login', '/auth/refresh', '/auth/logout'].includes(action);
  const changesIdentity = action === '/auth/login' || action === '/auth/logout';
  if (changesIdentity) authEpoch += 1;
  const epoch = authEpoch;
  const generation = refreshGeneration;

  try {
    if (!changingPassword && (changesIdentity || action === '/auth/refresh') && passwordChangePromise) {
      await passwordChangePromise;
    }
    if (changesIdentity && refreshPromise) {
      // 等旧刷新落定再切换身份，避免迟到的 Set-Cookie 覆盖新登录或登出。
      try { await refreshPromise; } catch { /* 身份切换仍应继续。 */ }
    }
    if (epoch !== authEpoch) throw new Error('登录会话已变化，请重新操作');
    let response = await fetch(`${API_URL}${path}`, options);
    if (response.status === 401 && !authAction) {
      if (!changingPassword && passwordChangePromise) await passwordChangePromise;
      if (epoch !== authEpoch) throw new Error('登录会话已变化，请重新操作');
      // 同一轮并发请求只轮换一次，较晚返回的旧 401 直接使用新 Cookie 重试。
      if (generation === refreshGeneration) await refreshSession();
      if (epoch !== authEpoch) throw new Error('登录会话已变化，请重新操作');
      response = await fetch(`${API_URL}${path}`, options);
    }
    const result = await parseResponse<T>(response);
    if (epoch !== authEpoch) throw new Error('登录会话已变化，请重新操作');
    return result;
  } catch (error) {
    // 旧请求不以 401 通知全局处理器，防止它再登出新的登录会话。
    if (epoch !== authEpoch) throw new Error('登录会话已变化，请重新操作');
    throw error;
  }
}

export function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (path.split('?')[0] !== '/auth/password') return requestWithRefresh<T>(path, init);

  // 串行处理改密与刷新；失败保留身份，成功后才取消旧请求。
  const pending = Promise.resolve(passwordChangePromise).then(async () => {
    if (refreshPromise) {
      try { await refreshPromise; } catch { /* 仍由改密请求校验当前登录。 */ }
    }
    const result = await requestWithRefresh<T>(path, init, true);
    authEpoch += 1;
    return result;
  });
  const barrier = pending.then(() => undefined, () => undefined);
  passwordChangePromise = barrier;
  void barrier.then(() => {
    if (passwordChangePromise === barrier) passwordChangePromise = undefined;
  });
  return pending;
}
