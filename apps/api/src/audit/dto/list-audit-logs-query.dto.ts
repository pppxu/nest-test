import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  AUDIT_ACTIONS,
  AUDIT_TARGET_TYPES,
  type AuditAction,
  type AuditTargetType,
} from '@admin-lab/shared';

export class ListAuditLogsQueryDto {
  @ApiPropertyOptional({ type: 'integer', minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page 必须是整数' })
  @Min(1, { message: 'page 最小为 1' })
  page: number = 1;

  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 100, default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'pageSize 必须是整数' })
  @Min(1, { message: 'pageSize 最小为 1' })
  @Max(100, { message: 'pageSize 最大为 100' })
  pageSize: number = 10;

  @ApiPropertyOptional({ enum: [...AUDIT_ACTIONS], enumName: 'AuditAction' })
  @IsOptional()
  @IsIn(AUDIT_ACTIONS, { message: '动作不合法' })
  action?: AuditAction;

  @ApiPropertyOptional({ enum: [...AUDIT_TARGET_TYPES], enumName: 'AuditTargetType' })
  @IsOptional()
  @IsIn(AUDIT_TARGET_TYPES, { message: '对象类型不合法' })
  targetType?: AuditTargetType;

  // 按操作者用户名快照模糊匹配
  @ApiPropertyOptional({ type: String, maxLength: 50, description: '按操作者用户名模糊匹配' })
  @IsOptional()
  @IsString({ message: '操作者必须是字符串' })
  @MaxLength(50, { message: '操作者最多 50 个字符' })
  actor?: string;
}
