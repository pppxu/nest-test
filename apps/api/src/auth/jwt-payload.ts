export interface JwtPayload {
  sub: number;
  sessionId: string;
  iat?: number;
  exp?: number;
}

// 旧 JWT 不兼容；身份、角色和权限必须在验签后从数据库读取。
export function isJwtPayload(value: unknown): value is JwtPayload {
  if (!value || typeof value !== 'object') return false;
  const payload = value as Partial<JwtPayload>;
  return Number.isSafeInteger(payload.sub) && (payload.sub ?? 0) > 0 &&
    typeof payload.sessionId === 'string' && payload.sessionId.length > 0;
}
