import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { apiFetch } from './api';
import type {
  AuditAction,
  AuditTargetType,
  Health,
  OrderStatus,
  OrderType,
  PaginatedAuditLogs,
  PaginatedProducts,
  PaginatedStock,
  PaginatedStockLedger,
  PaginatedStockOrders,
  PaginatedUsers,
  PaginatedWarehouses,
  Product,
  StockOrder,
  User,
  CurrentUser,
  UserRole,
  UserStats,
  LoginSession,
  Warehouse,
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

type AuditLogsQueryParameters = NonNullable<operations['auditLogsList']['parameters']['query']>;
export type AuditLogsQuery = Required<Pick<AuditLogsQueryParameters, 'page' | 'pageSize'>> & {
  action: '' | AuditAction;
  targetType: '' | AuditTargetType;
  actor: string;
};

// 纯函数便于单测：分页/动作/对象类型/操作者筛选拼成接口路径
export function auditLogsQueryPath(query: AuditLogsQuery): string {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  });
  if (query.action) {
    params.set('action', query.action);
  }
  if (query.targetType) {
    params.set('targetType', query.targetType);
  }
  if (query.actor) {
    params.set('actor', query.actor);
  }
  return `/audit-logs?${params.toString()}`;
}

type ProductsQueryParameters = NonNullable<operations['inventoryProductsList']['parameters']['query']>;
export type ProductsQuery = Required<Pick<ProductsQueryParameters, 'page' | 'pageSize'>> & {
  search: string;
};

type WarehousesQueryParameters = NonNullable<operations['inventoryWarehousesList']['parameters']['query']>;
export type WarehousesQuery = Required<Pick<WarehousesQueryParameters, 'page' | 'pageSize'>> & {
  search: string;
};

type StockQueryParameters = NonNullable<operations['inventoryStockList']['parameters']['query']>;
export type StockQuery = Required<Pick<StockQueryParameters, 'page' | 'pageSize'>> & {
  productId?: number;
  warehouseId?: number;
};

type StockOrdersQueryParameters = NonNullable<operations['inventoryOrdersList']['parameters']['query']>;
export type StockOrdersQuery = Required<Pick<StockOrdersQueryParameters, 'page' | 'pageSize'>> & {
  type?: OrderType;
  status?: OrderStatus;
  warehouseId?: number;
  productId?: number;
};

type StockLedgerQueryParameters = NonNullable<operations['inventoryLedgerList']['parameters']['query']>;
export type StockLedgerQuery = Required<Pick<StockLedgerQueryParameters, 'page' | 'pageSize'>> & {
  type?: OrderType;
  productId?: number;
  warehouseId?: number;
};

function withInventoryQuery(
  path: string,
  entries: [string, string | number | undefined][],
): string {
  const params = new URLSearchParams();
  for (const [key, value] of entries) {
    if (value !== undefined && value !== '') {
      params.set(key, String(value));
    }
  }
  return `${path}?${params.toString()}`;
}

// 纯函数便于单测：分页与筛选参数拼成接口路径，空值不发送
export function productsQueryPath(query: ProductsQuery): string {
  return withInventoryQuery('/inventory/products', [
    ['page', query.page], ['pageSize', query.pageSize], ['search', query.search],
  ]);
}

export function warehousesQueryPath(query: WarehousesQuery): string {
  return withInventoryQuery('/inventory/warehouses', [
    ['page', query.page], ['pageSize', query.pageSize], ['search', query.search],
  ]);
}

export function stockQueryPath(query: StockQuery): string {
  return withInventoryQuery('/inventory/stock', [
    ['page', query.page], ['pageSize', query.pageSize],
    ['productId', query.productId], ['warehouseId', query.warehouseId],
  ]);
}

export function stockOrdersQueryPath(query: StockOrdersQuery): string {
  return withInventoryQuery('/inventory/orders', [
    ['page', query.page], ['pageSize', query.pageSize],
    ['type', query.type], ['status', query.status],
    ['warehouseId', query.warehouseId], ['productId', query.productId],
  ]);
}

export function stockLedgerQueryPath(query: StockLedgerQuery): string {
  return withInventoryQuery('/inventory/ledger', [
    ['page', query.page], ['pageSize', query.pageSize],
    ['type', query.type], ['productId', query.productId], ['warehouseId', query.warehouseId],
  ]);
}

export const queryKeys = {
  profile: ['profile'] as const,
  usersRoot: ['users'] as const,
  users: (query: UsersQuery) => ['users', query] as const,
  userStats: ['user-stats'] as const,
  health: ['health'] as const,
  sessions: ['login-sessions'] as const,
  auditLogsRoot: ['audit-logs'] as const,
  auditLogs: (query: AuditLogsQuery) => ['audit-logs', query] as const,
  inventoryRoot: ['inventory'] as const,
  inventoryProducts: (query: ProductsQuery) => ['inventory', 'products', query] as const,
  inventoryWarehouses: (query: WarehousesQuery) => ['inventory', 'warehouses', query] as const,
  inventoryStock: (query: StockQuery) => ['inventory', 'stock', query] as const,
  inventoryOrders: (query: StockOrdersQuery) => ['inventory', 'orders', query] as const,
  inventoryLedger: (query: StockLedgerQuery) => ['inventory', 'ledger', query] as const,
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

export function useAuditLogs(query: AuditLogsQuery, enabled = true) {
  return useQuery({
    queryKey: queryKeys.auditLogs(query),
    queryFn: () => apiFetch<PaginatedAuditLogs>(auditLogsQueryPath(query)),
    placeholderData: keepPreviousData,
    // 无审计权限时不发请求，由页面直接展示无权限提示
    enabled,
  });
}

export function useProducts(query: ProductsQuery) {
  return useQuery({
    queryKey: queryKeys.inventoryProducts(query),
    queryFn: () => apiFetch<PaginatedProducts>(productsQueryPath(query)),
    placeholderData: keepPreviousData,
  });
}

export function useWarehouses(query: WarehousesQuery) {
  return useQuery({
    queryKey: queryKeys.inventoryWarehouses(query),
    queryFn: () => apiFetch<PaginatedWarehouses>(warehousesQueryPath(query)),
    placeholderData: keepPreviousData,
  });
}

export function useStock(query: StockQuery) {
  return useQuery({
    queryKey: queryKeys.inventoryStock(query),
    queryFn: () => apiFetch<PaginatedStock>(stockQueryPath(query)),
    placeholderData: keepPreviousData,
  });
}

export function useStockOrders(query: StockOrdersQuery) {
  return useQuery({
    queryKey: queryKeys.inventoryOrders(query),
    queryFn: () => apiFetch<PaginatedStockOrders>(stockOrdersQueryPath(query)),
    placeholderData: keepPreviousData,
  });
}

export function useStockLedger(query: StockLedgerQuery) {
  return useQuery({
    queryKey: queryKeys.inventoryLedger(query),
    queryFn: () => apiFetch<PaginatedStockLedger>(stockLedgerQueryPath(query)),
    placeholderData: keepPreviousData,
  });
}

// 写操作后统一让用户相关查询失效，列表与统计自动重新拉取
function useInvalidateUsers() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.usersRoot });
    void queryClient.invalidateQueries({ queryKey: queryKeys.userStats });
    void queryClient.invalidateQueries({ queryKey: queryKeys.profile });
    void queryClient.invalidateQueries({ queryKey: queryKeys.auditLogsRoot });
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

export type CreateProductPayload = NonNullable<operations['inventoryProductsCreate']['requestBody']>['content']['application/json'];
export type UpdateProductPayload = NonNullable<operations['inventoryProductsUpdate']['requestBody']>['content']['application/json'];
export type CreateWarehousePayload = NonNullable<operations['inventoryWarehousesCreate']['requestBody']>['content']['application/json'];
export type UpdateWarehousePayload = NonNullable<operations['inventoryWarehousesUpdate']['requestBody']>['content']['application/json'];
export type CreateStockOrderPayload = NonNullable<operations['inventoryOrdersCreate']['requestBody']>['content']['application/json'];

// 库存写操作会同时产生审计记录，统一失效库存与审计缓存
function useInvalidateInventory() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.inventoryRoot });
    void queryClient.invalidateQueries({ queryKey: queryKeys.auditLogsRoot });
  };
}

export function useCreateProduct() {
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (payload: CreateProductPayload) =>
      apiFetch<Product>('/inventory/products', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: invalidate,
  });
}

export function useUpdateProduct() {
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: UpdateProductPayload }) =>
      apiFetch<Product>(`/inventory/products/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    onSuccess: invalidate,
  });
}

export function useDeleteProduct() {
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (id: number) =>
      apiFetch<void>(`/inventory/products/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

export function useCreateWarehouse() {
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (payload: CreateWarehousePayload) =>
      apiFetch<Warehouse>('/inventory/warehouses', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: invalidate,
  });
}

export function useUpdateWarehouse() {
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: UpdateWarehousePayload }) =>
      apiFetch<Warehouse>(`/inventory/warehouses/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    onSuccess: invalidate,
  });
}

export function useDeleteWarehouse() {
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (id: number) =>
      apiFetch<void>(`/inventory/warehouses/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

export function useCreateStockOrder() {
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (payload: CreateStockOrderPayload) =>
      apiFetch<StockOrder>('/inventory/orders', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: invalidate,
  });
}

export function useCompleteStockOrder() {
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (id: number) =>
      apiFetch<StockOrder>(`/inventory/orders/${id}/complete`, { method: 'POST' }),
    onSuccess: invalidate,
  });
}

export function useCancelStockOrder() {
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (id: number) =>
      apiFetch<StockOrder>(`/inventory/orders/${id}/cancel`, { method: 'POST' }),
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
      void client.invalidateQueries({ queryKey: queryKeys.auditLogsRoot });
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
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.sessions });
      void client.invalidateQueries({ queryKey: queryKeys.auditLogsRoot });
    },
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
