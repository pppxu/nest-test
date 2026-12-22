import {
  MAX_ORDER_LINE_QUANTITY,
  USER_ROLES,
  type UserRole,
} from '@admin-lab/shared';
import { z } from 'zod';

// 与共享包保持同一份角色取值
export const ROLE_VALUES = USER_ROLES as [UserRole, ...UserRole[]];

export const loginSchema = z.object({
  username: z.string().min(1, '请输入用户名'),
  password: z.string().min(1, '请输入密码'),
});

export const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, '用户名至少 3 个字符')
    .max(30, '用户名最多 30 个字符'),
  name: z.string().trim().min(1, '姓名不能为空').max(30, '姓名最多 30 个字符'),
  password: z.string().min(6, '密码至少 6 个字符'),
  role: z.enum(ROLE_VALUES, { message: '角色不合法' }),
});

export const updateUserSchema = z.object({
  name: z.string().trim().min(1, '姓名不能为空').max(30, '姓名最多 30 个字符'),
  role: z.enum(ROLE_VALUES, { message: '角色不合法' }),
  // 留空表示不修改密码
  password: z.union([z.literal(''), z.string().min(6, '密码至少 6 个字符')]),
});

export const profileSchema = z.object({
  name: z.string().trim().min(1, '姓名不能为空').max(30, '姓名最多 30 个字符'),
});

export const passwordSchema = z.object({
  currentPassword: z.string().min(1, '请输入原密码'),
  newPassword: z.string().min(6, '新密码至少 6 个字符'),
  confirmPassword: z.string().min(1, '请确认新密码'),
}).refine((values) => values.newPassword === values.confirmPassword, {
  message: '两次输入的新密码不一致',
  path: ['confirmPassword'],
});

export const productSchema = z.object({
  sku: z.string().trim().min(2, 'SKU 至少 2 个字符').max(30, 'SKU 最多 30 个字符'),
  name: z.string().trim().min(1, '名称不能为空').max(50, '名称最多 50 个字符'),
  unit: z.string().trim().min(1, '单位不能为空').max(10, '单位最多 10 个字符'),
  active: z.boolean(),
});

export const productUpdateSchema = productSchema.omit({ sku: true });

export const warehouseSchema = z.object({
  code: z.string().trim().min(2, '仓库编码至少 2 个字符').max(20, '仓库编码最多 20 个字符'),
  name: z.string().trim().min(1, '仓库名称不能为空').max(50, '仓库名称最多 50 个字符'),
  active: z.boolean(),
});

export const warehouseUpdateSchema = warehouseSchema.omit({ code: true });

export const stockOrderSchema = z.object({
  type: z.enum(['inbound', 'outbound'], { message: '单据类型不合法' }),
  warehouseId: z.number({ message: '请选择仓库' }).int('请选择仓库').positive('请选择仓库'),
  remark: z.string().trim().max(200, '备注最多 200 个字符'),
  lines: z
    .array(z.object({
      productId: z.number({ message: '请选择商品' }).int('请选择商品').positive('请选择商品'),
      quantity: z
        .number({ message: '请输入数量' })
        .int('数量必须是整数')
        .min(1, '数量最小为 1')
        .max(MAX_ORDER_LINE_QUANTITY, `数量最大为 ${MAX_ORDER_LINE_QUANTITY}`),
    }))
    .min(1, '至少需要一行明细')
    .refine((lines) => new Set(lines.map((line) => line.productId)).size === lines.length, {
      message: '同一单据不能重复选择相同商品',
    }),
});

export type ProfileFormValues = z.infer<typeof profileSchema>;
export type PasswordFormValues = z.infer<typeof passwordSchema>;
export type LoginFormValues = z.infer<typeof loginSchema>;
export type CreateUserFormValues = z.infer<typeof createUserSchema>;
export type UpdateUserFormValues = z.infer<typeof updateUserSchema>;
export type ProductFormValues = z.infer<typeof productSchema>;
export type ProductUpdateFormValues = z.infer<typeof productUpdateSchema>;
export type WarehouseFormValues = z.infer<typeof warehouseSchema>;
export type WarehouseUpdateFormValues = z.infer<typeof warehouseUpdateSchema>;
export type StockOrderFormValues = z.infer<typeof stockOrderSchema>;
