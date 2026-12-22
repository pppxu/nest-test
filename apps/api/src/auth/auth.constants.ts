// Cookie 名称由前后端共享，保持代理和接口一致。
export { AUTH_COOKIE_NAME, REFRESH_COOKIE_NAME } from '@admin-lab/shared';

// Access JWT 15 分钟；会话绝对 7 天，刷新不延长会话。
export const AUTH_COOKIE_MAX_AGE_MS = 15 * 60 * 1000;
export const AUTH_SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
