import { describe, expect, it } from 'vitest';
import { createUserSchema, updateUserSchema } from './schemas';

describe('createUserSchema', () => {
  it('接受合法输入并去除首尾空格', () => {
    const result = createUserSchema.safeParse({
      username: '  alice  ',
      name: ' 爱丽丝 ',
      password: 'secret1',
      role: 'editor',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.username).toBe('alice');
      expect(result.data.name).toBe('爱丽丝');
    }
  });

  it('返回与后端一致的中文错误提示', () => {
    const result = createUserSchema.safeParse({
      username: 'ab',
      name: '',
      password: '123',
      role: 'viewer',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.issues.map((issue) => issue.message);
      expect(messages).toContain('用户名至少 3 个字符');
      expect(messages).toContain('姓名不能为空');
      expect(messages).toContain('密码至少 6 个字符');
    }
  });
});

describe('updateUserSchema', () => {
  it('密码留空表示不修改', () => {
    const result = updateUserSchema.safeParse({
      name: '张三',
      role: 'editor',
      password: '',
    });
    expect(result.success).toBe(true);
  });

  it('填写了密码但少于 6 位时报错', () => {
    const result = updateUserSchema.safeParse({
      name: '张三',
      role: 'editor',
      password: '123',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toBe('密码至少 6 个字符');
    }
  });
});
