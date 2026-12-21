export type UserRole = 'admin' | 'editor' | 'viewer';

export interface User {
  id: number;
  username: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

// 登录接口不再返回 token，登录态由后端写入 HttpOnly Cookie
export interface LoginResult {
  user: User;
}

export interface PaginatedUsers {
  items: User[];
  total: number;
  page: number;
  pageSize: number;
}

export interface UserStats {
  total: number;
  admin: number;
  editor: number;
  viewer: number;
}

export interface Health {
  status: string;
  time: string;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: '管理员',
  editor: '编辑',
  viewer: '访客',
};
