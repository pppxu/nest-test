import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Min } from 'class-validator';
import { ORDER_TYPES, type OrderType } from '@admin-lab/shared';
import { PaginationQueryDto } from './pagination-query.dto';

export class ListStockQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ type: 'integer', minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: '商品 id 必须是整数' })
  @Min(1, { message: '商品 id 最小为 1' })
  productId?: number;

  @ApiPropertyOptional({ type: 'integer', minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: '仓库 id 必须是整数' })
  @Min(1, { message: '仓库 id 最小为 1' })
  warehouseId?: number;
}

export class ListLedgerQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: [...ORDER_TYPES], enumName: 'OrderType' })
  @IsOptional()
  @IsIn(ORDER_TYPES, { message: '单据类型不合法' })
  type?: OrderType;

  @ApiPropertyOptional({ type: 'integer', minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: '商品 id 必须是整数' })
  @Min(1, { message: '商品 id 最小为 1' })
  productId?: number;

  @ApiPropertyOptional({ type: 'integer', minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: '仓库 id 必须是整数' })
  @Min(1, { message: '仓库 id 最小为 1' })
  warehouseId?: number;
}
