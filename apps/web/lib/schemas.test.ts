import { describe, expect, it } from 'vitest';
import { createUserSchema, updateUserSchema, profileSchema, passwordSchema } from './schemas';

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

describe('个人中心表单', () => {
  it('姓名去除首尾空白，限制为空或超过30个字符', () => {
    expect(profileSchema.parse({ name: ' 测试姓名 ' })).toEqual({ name: '测试姓名' });
    expect(profileSchema.safeParse({ name: '   ' }).success).toBe(false);
    expect(profileSchema.safeParse({ name: '名'.repeat(31) }).success).toBe(false);
  });

  it('原密码必填、新密码至少6位、确认密码必须一致', () => {
    const result = passwordSchema.safeParse({ currentPassword: '', newPassword: '123', confirmPassword: '456' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.message)).toEqual(
        expect.arrayContaining(['请输入原密码', '新密码至少 6 个字符', '两次输入的新密码不一致']),
      );
    }
  });

  it('合法密码保持原样，不自动trim密码', () => {
    const values = { currentPassword: ' old123 ', newPassword: ' new123 ', confirmPassword: ' new123 ' };
    expect(passwordSchema.parse(values)).toEqual(values);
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
