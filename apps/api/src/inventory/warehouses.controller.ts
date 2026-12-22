import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Query, Req, UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse, ApiNoContentResponse,
  ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuditActor } from '../audit/audit.model';
import { AuthenticatedRequest, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Permissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { ApiErrorDto, PaginatedWarehousesDto, WarehouseDto } from '../contracts/api.dto';
import {
  CreateWarehouseDto,
  ListWarehousesQueryDto,
  UpdateWarehouseDto,
} from './dto/master-data.dto';
import { WarehousesService } from './warehouses.service';

@ApiTags('inventory')
@ApiCookieAuth('accessToken')
@ApiBearerAuth('bearerAuth')
@ApiUnauthorizedResponse({ type: ApiErrorDto })
@ApiForbiddenResponse({ type: ApiErrorDto })
@Controller('inventory/warehouses')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class WarehousesController {
  constructor(private readonly warehousesService: WarehousesService) {}

  @Get()
  @Permissions('inventory:read')
  @ApiOperation({ operationId: 'inventoryWarehousesList', summary: '分页查询仓库' })
  @ApiOkResponse({ type: PaginatedWarehousesDto })
  findAll(@Query() query: ListWarehousesQueryDto) {
    return this.warehousesService.findAll(query);
  }

  @Post()
  @Permissions('inventory:manage')
  @ApiOperation({ operationId: 'inventoryWarehousesCreate', summary: '新增仓库' })
  @ApiCreatedResponse({ type: WarehouseDto })
  create(@Req() req: AuthenticatedRequest, @Body() dto: CreateWarehouseDto) {
    return this.warehousesService.create(this.actor(req), dto);
  }

  @Patch(':id')
  @Permissions('inventory:manage')
  @ApiOperation({ operationId: 'inventoryWarehousesUpdate', summary: '更新仓库名称或启用状态' })
  @ApiOkResponse({ type: WarehouseDto })
  update(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateWarehouseDto,
  ) {
    return this.warehousesService.update(this.actor(req), id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permissions('inventory:manage')
  @ApiOperation({ operationId: 'inventoryWarehousesDelete', summary: '删除未被引用的仓库' })
  @ApiNoContentResponse()
  async remove(@Req() req: AuthenticatedRequest, @Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.warehousesService.remove(this.actor(req), id);
  }

  private actor(req: AuthenticatedRequest): AuditActor {
    return { id: req.user.sub, username: req.user.username };
  }
}
