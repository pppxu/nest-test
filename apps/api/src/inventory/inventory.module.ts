import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { StockOrdersController } from './stock-orders.controller';
import { StockOrdersService } from './stock-orders.service';
import { StockController } from './stock.controller';
import { StockService } from './stock.service';
import { WarehousesController } from './warehouses.controller';
import { WarehousesService } from './warehouses.service';

@Module({
  imports: [AuditModule],
  controllers: [
    ProductsController,
    WarehousesController,
    StockController,
    StockOrdersController,
  ],
  providers: [
    ProductsService,
    WarehousesService,
    StockService,
    StockOrdersService,
    JwtAuthGuard,
    PermissionsGuard,
  ],
})
export class InventoryModule {}
