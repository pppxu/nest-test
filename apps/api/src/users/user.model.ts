export type UserRole = 'admin' | 'editor' | 'viewer';

// 对应数据库 user 表的一行；createdAt 由 Prisma 返回 Date，JSON 序列化后仍为 ISO 字符串
export interface User {
  id: number;
  username: string;
  name: string;
  role: UserRole;
  passwordHash: string;
  createdAt: Date;
}

export type PublicUser = Omit<User, 'passwordHash'>;
