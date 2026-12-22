import {
  Body, Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Post, Query, Req, UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse, ApiOkResponse,
  ApiOperation, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuditActor } from '../audit/audit.model';
import { AuthenticatedRequest, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Permissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import {
  ApiErrorDto,
  PaginatedStockOrdersDto,
  StockOrderDto,
} from '../contracts/api.dto';
import {
  CreateStockOrderDto,
  ListStockOrdersQueryDto,
} from './dto/stock-order.dto';
import { StockOrdersService } from './stock-orders.service';

@ApiTags('inventory')
@ApiCookieAuth('accessToken')
@ApiBearerAuth('bearerAuth')
@ApiUnauthorizedResponse({ type: ApiErrorDto })
@ApiForbiddenResponse({ type: ApiErrorDto })
@Controller('inventory/orders')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class StockOrdersController {
  constructor(private readonly stockOrdersService: StockOrdersService) {}

  @Get()
  @Permissions('inventory:read')
  @ApiOperation({ operationId: 'inventoryOrdersList', summary: '分页查询库存单据' })
  @ApiOkResponse({ type: PaginatedStockOrdersDto })
  findAll(@Query() query: ListStockOrdersQueryDto) {
    return this.stockOrdersService.findAll(query);
  }

  @Get(':id')
  @Permissions('inventory:read')
  @ApiOperation({ operationId: 'inventoryOrdersDetail', summary: '查询库存单据详情' })
  @ApiOkResponse({ type: StockOrderDto })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.stockOrdersService.findOne(id);
  }

  @Post()
  @Permissions('inventory:manage')
  @ApiOperation({ operationId: 'inventoryOrdersCreate', summary: '创建入库/出库草稿单' })
  @ApiCreatedResponse({ type: StockOrderDto })
  create(@Req() req: AuthenticatedRequest, @Body() dto: CreateStockOrderDto) {
    return this.stockOrdersService.create(this.actor(req), dto);
  }

  @Post(':id/complete')
  @HttpCode(HttpStatus.OK)
  @Permissions('inventory:manage')
  @ApiOperation({ operationId: 'inventoryOrdersComplete', summary: '完成草稿单并更新库存与流水' })
  @ApiOkResponse({ type: StockOrderDto })
  complete(@Req() req: AuthenticatedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.stockOrdersService.complete(this.actor(req), id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @Permissions('inventory:manage')
  @ApiOperation({ operationId: 'inventoryOrdersCancel', summary: '取消草稿单' })
  @ApiOkResponse({ type: StockOrderDto })
  cancel(@Req() req: AuthenticatedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.stockOrdersService.cancel(this.actor(req), id);
  }

  private actor(req: AuthenticatedRequest): AuditActor {
    return { id: req.user.sub, username: req.user.username };
  }
}
