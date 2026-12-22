import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth, ApiCookieAuth, ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Permissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { ApiErrorDto, PaginatedStockDto, PaginatedStockLedgerDto } from '../contracts/api.dto';
import { ListLedgerQueryDto, ListStockQueryDto } from './dto/stock.dto';
import { StockService } from './stock.service';

@ApiTags('inventory')
@ApiCookieAuth('accessToken')
@ApiBearerAuth('bearerAuth')
@ApiUnauthorizedResponse({ type: ApiErrorDto })
@ApiForbiddenResponse({ type: ApiErrorDto })
@Controller('inventory')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class StockController {
  constructor(private readonly stockService: StockService) {}

  @Get('stock')
  @Permissions('inventory:read')
  @ApiOperation({ operationId: 'inventoryStockList', summary: '分页查询库存余额' })
  @ApiOkResponse({ type: PaginatedStockDto })
  stock(@Query() query: ListStockQueryDto) {
    return this.stockService.listStock(query);
  }

  @Get('ledger')
  @Permissions('inventory:read')
  @ApiOperation({ operationId: 'inventoryLedgerList', summary: '分页查询库存流水' })
  @ApiOkResponse({ type: PaginatedStockLedgerDto })
  ledger(@Query() query: ListLedgerQueryDto) {
    return this.stockService.listLedger(query);
  }
}
