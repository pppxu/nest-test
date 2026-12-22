import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { AUTH_COOKIE_NAME, REFRESH_COOKIE_NAME } from '@admin-lab/shared';
import { proxy, config } from './proxy';

describe('后台路由守卫', () => {
  it('个人中心在守卫范围内，未登录跳转登录页', () => {
    expect(config.matcher).toContain('/profile/:path*');
    const response = proxy(new NextRequest('http://localhost:3000/profile'));
    expect(response.headers.get('location')).toBe('http://localhost:3000/login');
  });
  it('操作审计在守卫范围内，未登录跳转登录页', () => {
    expect(config.matcher).toContain('/audit/:path*');
    const response = proxy(new NextRequest('http://localhost:3000/audit'));
    expect(response.headers.get('location')).toBe('http://localhost:3000/login');
  });
  it('库存管理在守卫范围内，未登录跳转登录页', () => {
    expect(config.matcher).toContain('/inventory/:path*');
    const response = proxy(new NextRequest('http://localhost:3000/inventory'));
    expect(response.headers.get('location')).toBe('http://localhost:3000/login');
  });
  it('没有任何鉴权 Cookie 时跳转登录页', () => {
    const response = proxy(new NextRequest('http://localhost:3000/users'));
    expect(response.headers.get('location')).toBe('http://localhost:3000/login');
  });

  it.each([AUTH_COOKIE_NAME, REFRESH_COOKIE_NAME])('只有 %s 时允许页面加载，由 API 校验会话', (name) => {
    const request = new NextRequest('http://localhost:3000/users', {
      headers: { cookie: `${name}=test-token` },
    });
    expect(proxy(request).headers.get('location')).toBeNull();
  });

  it('只有 refresh Cookie 时登录页跳转后台以恢复会话', () => {
    const request = new NextRequest('http://localhost:3000/login', {
      headers: { cookie: `${REFRESH_COOKIE_NAME}=test-token` },
    });
    expect(proxy(request).headers.get('location')).toBe('http://localhost:3000/dashboard');
  });
});
