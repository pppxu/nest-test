import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// 与后端写入 Cookie 的名字保持一致（apps/api/src/auth/auth.constants.ts）
const AUTH_COOKIE_NAME = 'admin_lab_token';

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isLoggedIn = request.cookies.has(AUTH_COOKIE_NAME);

  // 已登录时不再进入登录页
  if (pathname === '/login') {
    return isLoggedIn
      ? NextResponse.redirect(new URL('/dashboard', request.url))
      : NextResponse.next();
  }

  // 其余匹配到的后台页面都要求有登录 Cookie
  if (!isLoggedIn) {
    return NextResponse.redirect(new URL('/login', request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/', '/dashboard/:path*', '/users/:path*', '/login'],
};
