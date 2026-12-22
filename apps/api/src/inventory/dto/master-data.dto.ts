import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { PaginationQueryDto } from './pagination-query.dto';

// 与前端 Zod 一致：先去除首尾空白再校验必填与长度，纯空白按空字符串处理
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateProductDto {
  @ApiProperty({ type: String, minLength: 2, maxLength: 30, example: 'SKU-001' })
  @Transform(trim)
  @IsString({ message: 'SKU 必须是字符串' })
  @MinLength(2, { message: 'SKU 至少 2 个字符' })
  @MaxLength(30, { message: 'SKU 最多 30 个字符' })
  sku: string;

  @ApiProperty({ type: String, minLength: 1, maxLength: 50 })
  @Transform(trim)
  @IsString({ message: '名称必须是字符串' })
  @MinLength(1, { message: '名称不能为空' })
  @MaxLength(50, { message: '名称最多 50 个字符' })
  name: string;

  @ApiProperty({ type: String, minLength: 1, maxLength: 10 })
  @Transform(trim)
  @IsString({ message: '单位必须是字符串' })
  @MinLength(1, { message: '单位不能为空' })
  @MaxLength(10, { message: '单位最多 10 个字符' })
  unit: string;

  @ApiPropertyOptional({ type: Boolean, default: true })
  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean({ message: '启用状态必须是布尔值' })
  active?: boolean;
}

export class UpdateProductDto {
  @ApiPropertyOptional({ type: String, minLength: 1, maxLength: 50 })
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(trim)
  @IsString({ message: '名称必须是字符串' })
  @MinLength(1, { message: '名称不能为空' })
  @MaxLength(50, { message: '名称最多 50 个字符' })
  name?: string;

  @ApiPropertyOptional({ type: String, minLength: 1, maxLength: 10 })
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(trim)
  @IsString({ message: '单位必须是字符串' })
  @MinLength(1, { message: '单位不能为空' })
  @MaxLength(10, { message: '单位最多 10 个字符' })
  unit?: string;

  @ApiPropertyOptional({ type: Boolean })
  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean({ message: '启用状态必须是布尔值' })
  active?: boolean;
}

export class ListProductsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ type: String, maxLength: 50, description: '按 SKU 或名称模糊匹配' })
  @IsOptional()
  @IsString({ message: '搜索关键词必须是字符串' })
  @MaxLength(50, { message: '搜索关键词最多 50 个字符' })
  search?: string;
}

export class CreateWarehouseDto {
  @ApiProperty({ type: String, minLength: 2, maxLength: 20, example: 'WH-EAST' })
  @Transform(trim)
  @IsString({ message: '仓库编码必须是字符串' })
  @MinLength(2, { message: '仓库编码至少 2 个字符' })
  @MaxLength(20, { message: '仓库编码最多 20 个字符' })
  code: string;

  @ApiProperty({ type: String, minLength: 1, maxLength: 50 })
  @Transform(trim)
  @IsString({ message: '仓库名称必须是字符串' })
  @MinLength(1, { message: '仓库名称不能为空' })
  @MaxLength(50, { message: '仓库名称最多 50 个字符' })
  name: string;

  @ApiPropertyOptional({ type: Boolean, default: true })
  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean({ message: '启用状态必须是布尔值' })
  active?: boolean;
}

export class UpdateWarehouseDto {
  @ApiPropertyOptional({ type: String, minLength: 1, maxLength: 50 })
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(trim)
  @IsString({ message: '仓库名称必须是字符串' })
  @MinLength(1, { message: '仓库名称不能为空' })
  @MaxLength(50, { message: '仓库名称最多 50 个字符' })
  name?: string;

  @ApiPropertyOptional({ type: Boolean })
  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean({ message: '启用状态必须是布尔值' })
  active?: boolean;
}

export class ListWarehousesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ type: String, maxLength: 50, description: '按仓库编码或名称模糊匹配' })
  @IsOptional()
  @IsString({ message: '搜索关键词必须是字符串' })
  @MaxLength(50, { message: '搜索关键词最多 50 个字符' })
  search?: string;
}
