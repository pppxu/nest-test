import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { apiFetch } from './api';
import type {
  Health,
  PaginatedUsers,
  User,
  CurrentUser,
  UserRole,
  UserStats,
  LoginSession,
} from './types';

import type { operations } from './generated/api';

type UsersQueryParameters = NonNullable<operations['usersList']['parameters']['query']>;
export type UsersQuery = Required<Omit<UsersQueryParameters, 'role'>> & {
  role: '' | UserRole;
};

// 纯函数便于单测：分页/搜索/角色筛选拼成接口路径
export function usersQueryPath(query: UsersQuery): string {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  });
  if (query.search) {
    params.set('search', query.search);
  }
  if (query.role) {
    params.set('role', query.role);
  }
  return `/users?${params.toString()}`;
}

export const queryKeys = {
  profile: ['profile'] as const,
  usersRoot: ['users'] as const,
  users: (query: UsersQuery) => ['users', query] as const,
  userStats: ['user-stats'] as const,
  health: ['health'] as const,
  sessions: ['login-sessions'] as const,
};

export function useProfile() {
  return useQuery({
    queryKey: queryKeys.profile,
    queryFn: () => apiFetch<CurrentUser>('/auth/profile'),
  });
}

export function useUsers(query: UsersQuery) {
  return useQuery({
    queryKey: queryKeys.users(query),
    queryFn: () => apiFetch<PaginatedUsers>(usersQueryPath(query)),
    // 翻页/筛选切换时保留上一页数据，避免表格闪空
    placeholderData: keepPreviousData,
  });
}

export function useUserStats() {
  return useQuery({
    queryKey: queryKeys.userStats,
    queryFn: () => apiFetch<UserStats>('/users/stats'),
  });
}

export function useHealth() {
  return useQuery({
    queryKey: queryKeys.health,
    queryFn: () => apiFetch<Health>('/health'),
  });
}

// 写操作后统一让用户相关查询失效，列表与统计自动重新拉取
function useInvalidateUsers() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.usersRoot });
    void queryClient.invalidateQueries({ queryKey: queryKeys.userStats });
    void queryClient.invalidateQueries({ queryKey: queryKeys.profile });
  };
}

export type CreateUserPayload = NonNullable<operations['usersCreate']['requestBody']>['content']['application/json'];
export type UpdateUserPayload = NonNullable<operations['usersUpdate']['requestBody']>['content']['application/json'];

export function useCreateUser() {
  const invalidate = useInvalidateUsers();
  return useMutation({
    mutationFn: (payload: CreateUserPayload) =>
      apiFetch<User>('/users', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: invalidate,
  });
}

export function useUpdateUser() {
  const invalidate = useInvalidateUsers();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: UpdateUserPayload }) =>
      apiFetch<User>(`/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: invalidate,
  });
}

export function useDeleteUser() {
  const invalidate = useInvalidateUsers();
  return useMutation({
    mutationFn: (id: number) =>
      apiFetch<void>(`/users/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

export type UpdateProfilePayload = NonNullable<operations['authUpdateProfile']['requestBody']>['content']['application/json'];
export type ChangePasswordPayload = NonNullable<operations['authChangePassword']['requestBody']>['content']['application/json'];

export function useUpdateProfile() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpdateProfilePayload) => apiFetch<CurrentUser>('/auth/profile', {
      method: 'PATCH', body: JSON.stringify(payload),
    }),
    onSuccess: (user) => {
      client.setQueryData(queryKeys.profile, user);
      void client.invalidateQueries({ queryKey: queryKeys.usersRoot });
    },
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (payload: ChangePasswordPayload) => apiFetch<void>('/auth/password', {
      method: 'POST', body: JSON.stringify(payload),
    }),
  });
}

export function useLoginSessions() {
  return useQuery({
    queryKey: queryKeys.sessions,
    queryFn: () => apiFetch<LoginSession[]>('/auth/sessions'),
  });
}

export function useRevokeOtherSessions() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<void>('/auth/sessions/others', { method: 'DELETE' }),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.sessions }),
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<void>('/auth/logout', { method: 'POST' }),
    onSettled: () => {
      // 退出后清空全部查询缓存，避免下一个登录用户看到旧数据
      queryClient.clear();
    },
  });
}
