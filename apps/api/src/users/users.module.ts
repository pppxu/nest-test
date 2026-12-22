import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [AuditModule],
  controllers: [UsersController],
  providers: [UsersService, JwtAuthGuard, PermissionsGuard],
  exports: [UsersService],
})
export class UsersModule {}
