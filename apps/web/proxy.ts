import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { AUTH_COOKIE_NAME, REFRESH_COOKIE_NAME } from '@admin-lab/shared';

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isLoggedIn = request.cookies.has(AUTH_COOKIE_NAME)
    || request.cookies.has(REFRESH_COOKIE_NAME);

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
  matcher: ['/', '/dashboard/:path*', '/users/:path*', '/inventory/:path*', '/audit/:path*', '/profile/:path*', '/login'],
};
