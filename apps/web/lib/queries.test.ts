import { describe, expect, it } from 'vitest';
import { auditLogsQueryPath, usersQueryPath } from './queries';

describe('usersQueryPath', () => {
  it('默认只带分页参数', () => {
    expect(usersQueryPath({ page: 1, pageSize: 10, search: '', role: '' })).toBe(
      '/users?page=1&pageSize=10',
    );
  });

  it('附带搜索和角色筛选并正确编码', () => {
    const path = usersQueryPath({
      page: 2,
      pageSize: 20,
      search: '张 三',
      role: 'editor',
    });
    const url = new URL(`http://localhost${path}`);
    expect(url.pathname).toBe('/users');
    expect(url.searchParams.get('page')).toBe('2');
    expect(url.searchParams.get('pageSize')).toBe('20');
    expect(url.searchParams.get('search')).toBe('张 三');
    expect(url.searchParams.get('role')).toBe('editor');
  });
});

describe('auditLogsQueryPath', () => {
  it('默认只带分页参数', () => {
    expect(
      auditLogsQueryPath({ page: 1, pageSize: 10, action: '', targetType: '', actor: '' }),
    ).toBe('/audit-logs?page=1&pageSize=10');
  });

  it('附带动作、对象类型和操作者并正确编码', () => {
    const path = auditLogsQueryPath({
      page: 2,
      pageSize: 20,
      action: 'session.revoke_others',
      targetType: 'session',
      actor: '张 三',
    });
    const url = new URL(`http://localhost${path}`);
    expect(url.pathname).toBe('/audit-logs');
    expect(url.searchParams.get('page')).toBe('2');
    expect(url.searchParams.get('pageSize')).toBe('20');
    expect(url.searchParams.get('action')).toBe('session.revoke_others');
    expect(url.searchParams.get('targetType')).toBe('session');
    expect(url.searchParams.get('actor')).toBe('张 三');
  });
});
