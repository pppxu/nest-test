import { USER_ROLES, type UserRole } from '@admin-lab/shared';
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

export type LoginFormValues = z.infer<typeof loginSchema>;
export type CreateUserFormValues = z.infer<typeof createUserSchema>;
export type UpdateUserFormValues = z.infer<typeof updateUserSchema>;
