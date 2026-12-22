import { describe, expect, it } from 'vitest';
import {
  createUserSchema,
  productSchema,
  stockOrderSchema,
  updateUserSchema,
  warehouseSchema,
  profileSchema,
  passwordSchema,
} from './schemas';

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

describe('库存表单', () => {
  it('商品与仓库去除首尾空白并校验必填与长度', () => {
    expect(productSchema.parse({ sku: ' SKU-01 ', name: ' 商品 ', unit: ' 件 ', active: true }))
      .toEqual({ sku: 'SKU-01', name: '商品', unit: '件', active: true });
    expect(productSchema.safeParse({ sku: 'x', name: '', unit: '', active: true }).success).toBe(false);
    expect(warehouseSchema.parse({ code: ' WH-1 ', name: ' 主仓 ', active: false }))
      .toEqual({ code: 'WH-1', name: '主仓', active: false });
    expect(warehouseSchema.safeParse({ code: 'W', name: '', active: true }).success).toBe(false);
  });

  it('单据校验仓库、商品、数量、重复行与备注长度', () => {
    expect(stockOrderSchema.safeParse({
      type: 'inbound', warehouseId: undefined, remark: '', lines: [{ productId: 1, quantity: 1 }],
    }).success).toBe(false);

    const badQty = stockOrderSchema.safeParse({
      type: 'outbound', warehouseId: 1, remark: '备注', lines: [{ productId: 2, quantity: 0 }],
    });
    expect(badQty.success).toBe(false);
    if (!badQty.success) {
      expect(badQty.error.issues.map((issue) => issue.message)).toContain('数量最小为 1');
    }

    const duplicate = stockOrderSchema.safeParse({
      type: 'inbound', warehouseId: 1, remark: '',
      lines: [{ productId: 2, quantity: 1 }, { productId: 2, quantity: 2 }],
    });
    expect(duplicate.success).toBe(false);
    if (!duplicate.success) {
      expect(duplicate.error.issues.map((issue) => issue.message)).toContain('同一单据不能重复选择相同商品');
    }

    expect(stockOrderSchema.safeParse({
      type: 'inbound', warehouseId: 1, remark: '', lines: [],
    }).success).toBe(false);
    expect(stockOrderSchema.safeParse({
      type: 'inbound', warehouseId: 1, remark: 'x'.repeat(201), lines: [{ productId: 2, quantity: 1 }],
    }).success).toBe(false);
    const tooLarge = stockOrderSchema.safeParse({
      type: 'inbound', warehouseId: 1, remark: '', lines: [{ productId: 2, quantity: 1_000_001 }],
    });
    expect(tooLarge.success).toBe(false);
    if (!tooLarge.success) {
      expect(tooLarge.error.issues.map((issue) => issue.message)).toContain('数量最大为 1000000');
    }
    expect(stockOrderSchema.parse({
      type: 'inbound', warehouseId: 1, remark: ' 备注 ', lines: [{ productId: 2, quantity: 3 }],
    })).toEqual({
      type: 'inbound', warehouseId: 1, remark: '备注', lines: [{ productId: 2, quantity: 3 }],
    });
  });
});
