import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  AUDIT_ACTIONS,
  AUDIT_TARGET_TYPES,
  ERROR_CODES,
  PERMISSIONS,
  USER_ROLES,
  type AuditAction,
  type AuditTargetType,
  type ErrorCode,
  type Permission,
  type UserRole,
} from '@admin-lab/shared';

// 只描述可公开的响应字段；密码哈希与访问/刷新 token 均不进入契约。
export class PublicUserDto {
  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  id: number;

  @ApiProperty({ type: String })
  username: string;

  @ApiProperty({ type: String })
  name: string;

  @ApiProperty({ enum: USER_ROLES, enumName: 'UserRole' })
  role: UserRole;

  // 服务层返回 Date，HTTP JSON 序列化后是 ISO 字符串。
  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

export class CurrentUserDto extends PublicUserDto {
  @ApiProperty({ enum: [...PERMISSIONS], enumName: 'Permission', isArray: true })
  permissions: Permission[];
}

export class LoginSessionDto {
  @ApiProperty({ type: String })
  id: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  expiresAt: Date;

  @ApiProperty({ type: Boolean })
  current: boolean;
}

export class LoginResultDto {
  @ApiProperty({ type: () => CurrentUserDto })
  user: CurrentUserDto;
}

export class PaginatedUsersDto {
  @ApiProperty({ type: () => PublicUserDto, isArray: true })
  items: PublicUserDto[];

  @ApiProperty({ type: Number, format: 'int32', minimum: 0 })
  total: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  page: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1, maximum: 100 })
  pageSize: number;
}

export class UserStatsDto {
  @ApiProperty({ type: Number, format: 'int32', minimum: 0 })
  total: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 0 })
  admin: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 0 })
  editor: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 0 })
  viewer: number;
}

export class HealthDto {
  @ApiProperty({ type: String, example: 'ok' })
  status: string;

  @ApiProperty({ type: String, format: 'date-time' })
  time: string;
}

export class AuditChangeDto {
  @ApiProperty({ type: String, description: '变更字段名' })
  field: string;

  @ApiPropertyOptional({ type: String, description: '变更前的值（敏感字段不返回）' })
  before?: string;

  @ApiPropertyOptional({ type: String, description: '变更后的值（敏感字段不返回）' })
  after?: string;

  @ApiPropertyOptional({ type: Boolean, description: '敏感字段仅标记已变更，不记录内容' })
  changed?: boolean;
}

export class AuditLogDto {
  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  id: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1, description: '操作者用户 id 快照' })
  actorId: number;

  @ApiProperty({ type: String, description: '操作者用户名快照' })
  actorUsername: string;

  @ApiProperty({ enum: [...AUDIT_ACTIONS], enumName: 'AuditAction' })
  action: AuditAction;

  @ApiProperty({ enum: [...AUDIT_TARGET_TYPES], enumName: 'AuditTargetType' })
  targetType: AuditTargetType;

  @ApiProperty({ type: String, nullable: true, description: '操作对象标识（用户 id 等），会话类操作可为空' })
  targetId: string | null;

  @ApiProperty({ type: String, description: '操作对象可读名称快照' })
  targetLabel: string;

  @ApiProperty({ type: () => AuditChangeDto, isArray: true })
  changes: AuditChangeDto[];

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

export class PaginatedAuditLogsDto {
  @ApiProperty({ type: () => AuditLogDto, isArray: true })
  items: AuditLogDto[];

  @ApiProperty({ type: Number, format: 'int32', minimum: 0 })
  total: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1 })
  page: number;

  @ApiProperty({ type: Number, format: 'int32', minimum: 1, maximum: 100 })
  pageSize: number;
}

export class ApiErrorDto {
  @ApiProperty({ enum: Object.values(ERROR_CODES), enumName: 'ErrorCode' })
  code: ErrorCode;

  @ApiProperty({ type: String })
  message: string;

  @ApiProperty({ type: Number, format: 'int32' })
  statusCode: number;
}
