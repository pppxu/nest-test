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
import { ApiErrorDto, PaginatedProductsDto, ProductDto } from '../contracts/api.dto';
import {
  CreateProductDto,
  ListProductsQueryDto,
  UpdateProductDto,
} from './dto/master-data.dto';
import { ProductsService } from './products.service';

@ApiTags('inventory')
@ApiCookieAuth('accessToken')
@ApiBearerAuth('bearerAuth')
@ApiUnauthorizedResponse({ type: ApiErrorDto })
@ApiForbiddenResponse({ type: ApiErrorDto })
@Controller('inventory/products')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  @Permissions('inventory:read')
  @ApiOperation({ operationId: 'inventoryProductsList', summary: '分页查询商品' })
  @ApiOkResponse({ type: PaginatedProductsDto })
  findAll(@Query() query: ListProductsQueryDto) {
    return this.productsService.findAll(query);
  }

  @Post()
  @Permissions('inventory:manage')
  @ApiOperation({ operationId: 'inventoryProductsCreate', summary: '新增商品' })
  @ApiCreatedResponse({ type: ProductDto })
  create(@Req() req: AuthenticatedRequest, @Body() dto: CreateProductDto) {
    return this.productsService.create(this.actor(req), dto);
  }

  @Patch(':id')
  @Permissions('inventory:manage')
  @ApiOperation({ operationId: 'inventoryProductsUpdate', summary: '更新商品名称、单位或启用状态' })
  @ApiOkResponse({ type: ProductDto })
  update(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProductDto,
  ) {
    return this.productsService.update(this.actor(req), id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permissions('inventory:manage')
  @ApiOperation({ operationId: 'inventoryProductsDelete', summary: '删除未被引用的商品' })
  @ApiNoContentResponse()
  async remove(@Req() req: AuthenticatedRequest, @Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.productsService.remove(this.actor(req), id);
  }

  private actor(req: AuthenticatedRequest): AuditActor {
    return { id: req.user.sub, username: req.user.username };
  }
}
