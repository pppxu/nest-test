import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  MAX_ORDER_LINE_QUANTITY,
  ORDER_STATUSES,
  ORDER_TYPES,
  type OrderStatus,
  type OrderType,
} from '@admin-lab/shared';
import { PaginationQueryDto } from './pagination-query.dto';

export class StockOrderLineInputDto {
  @ApiProperty({ type: 'integer', minimum: 1 })
  @IsInt({ message: '商品 id 必须是整数' })
  @Min(1, { message: '商品 id 最小为 1' })
  productId: number;

  @ApiProperty({ type: 'integer', minimum: 1, maximum: MAX_ORDER_LINE_QUANTITY })
  @IsInt({ message: '数量必须是整数' })
  @Min(1, { message: '数量最小为 1' })
  @Max(MAX_ORDER_LINE_QUANTITY, { message: `数量最大为 ${MAX_ORDER_LINE_QUANTITY}` })
  quantity: number;
}

export class CreateStockOrderDto {
  @ApiProperty({ enum: [...ORDER_TYPES], enumName: 'OrderType' })
  @IsIn(ORDER_TYPES, { message: '单据类型不合法' })
  type: OrderType;

  @ApiProperty({ type: 'integer', minimum: 1 })
  @IsInt({ message: '仓库 id 必须是整数' })
  @Min(1, { message: '仓库 id 最小为 1' })
  warehouseId: number;

  @ApiPropertyOptional({ type: String, maxLength: 200 })
  @IsOptional()
  @IsString({ message: '备注必须是字符串' })
  @MaxLength(200, { message: '备注最多 200 个字符' })
  remark?: string;

  @ApiProperty({ type: () => StockOrderLineInputDto, isArray: true, minItems: 1, maxItems: 100 })
  @IsArray({ message: '明细必须是数组' })
  @ArrayMinSize(1, { message: '至少需要一行明细' })
  @ArrayMaxSize(100, { message: '明细最多 100 行' })
  @ValidateNested({ each: true })
  @Type(() => StockOrderLineInputDto)
  lines: StockOrderLineInputDto[];
}

export class ListStockOrdersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: [...ORDER_TYPES], enumName: 'OrderType' })
  @IsOptional()
  @IsIn(ORDER_TYPES, { message: '单据类型不合法' })
  type?: OrderType;

  @ApiPropertyOptional({ enum: [...ORDER_STATUSES], enumName: 'OrderStatus' })
  @IsOptional()
  @IsIn(ORDER_STATUSES, { message: '单据状态不合法' })
  status?: OrderStatus;

  @ApiPropertyOptional({ type: 'integer', minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: '仓库 id 必须是整数' })
  @Min(1, { message: '仓库 id 最小为 1' })
  warehouseId?: number;

  @ApiPropertyOptional({ type: 'integer', minimum: 1, description: '按单据明细中的商品筛选' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: '商品 id 必须是整数' })
  @Min(1, { message: '商品 id 最小为 1' })
  productId?: number;
}
