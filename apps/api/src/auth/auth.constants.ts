// 与前端 apps/web/proxy.ts 里读 Cookie 的名字保持一致
export const AUTH_COOKIE_NAME = 'admin_lab_token';

// JWT 有效期 2 小时，Cookie 同步过期（毫秒）
export const AUTH_COOKIE_MAX_AGE_MS = 2 * 60 * 60 * 1000;
