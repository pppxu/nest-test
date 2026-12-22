import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AUTH_COOKIE_NAME, REFRESH_COOKIE_NAME } from '@admin-lab/shared';
import {
  ApiErrorDto,
  AuditChangeDto,
  AuditLogDto,
  CurrentUserDto,
  HealthDto,
  LoginResultDto,
  PaginatedAuditLogsDto,
  PaginatedProductsDto,
  PaginatedStockDto,
  PaginatedStockLedgerDto,
  PaginatedStockOrdersDto,
  PaginatedUsersDto,
  PaginatedWarehousesDto,
  ProductDto,
  PublicUserDto,
  StockItemDto,
  StockLedgerDto,
  StockOrderDto,
  StockOrderLineDto,
  UserStatsDto,
  WarehouseDto,
} from './contracts/api.dto';

// 运行时 UI 与离线生成共用同一个文档构建入口。
export function createOpenApiDocument(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('Admin Lab API')
    .setDescription('用户管理 API。身份凭据仅通过 HttpOnly Cookie 传输，不出现在响应体中。')
    .setVersion('1.0.0')
    .addTag('auth', '登录、刷新、退出与当前用户')
    .addTag('users', '用户列表、统计与管理')
    .addTag('audit', '操作审计查询（管理员）')
    .addTag('inventory', '库存管理：商品、仓库、库存、单据与流水')
    .addTag('health', '服务健康检查')
    .addCookieAuth(AUTH_COOKIE_NAME, { type: 'apiKey', description: '访问令牌（HttpOnly Cookie）' }, 'accessToken')
    .addCookieAuth(REFRESH_COOKIE_NAME, { type: 'apiKey', description: '刷新令牌（HttpOnly Cookie）' }, 'refreshToken')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'bearerAuth')
    .build();

  return SwaggerModule.createDocument(app, config, {
    extraModels: [
      PublicUserDto,
      CurrentUserDto,
      LoginResultDto,
      PaginatedUsersDto,
      UserStatsDto,
      AuditChangeDto,
      AuditLogDto,
      PaginatedAuditLogsDto,
      ProductDto,
      PaginatedProductsDto,
      WarehouseDto,
      PaginatedWarehousesDto,
      StockItemDto,
      PaginatedStockDto,
      StockOrderLineDto,
      StockOrderDto,
      PaginatedStockOrdersDto,
      StockLedgerDto,
      PaginatedStockLedgerDto,
      HealthDto,
      ApiErrorDto,
    ],
  });
}

export function setupOpenApi(app: INestApplication): void {
  // 所有环境默认可用，不引入生产环境专属开关；JSON 路径固定为 /docs-json。
  SwaggerModule.setup('docs', app, createOpenApiDocument(app), {
    jsonDocumentUrl: '/docs-json',
    raw: ['json'],
  });
}
