import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus, Param,
  ParseIntPipe, Patch, Post, Query, Req, UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuditActor } from '../audit/audit.model';
import { AuthenticatedRequest, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Permissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { ApiErrorDto, PaginatedUsersDto, PublicUserDto, UserStatsDto } from '../contracts/api.dto';
import { CreateUserDto } from './dto/create-user.dto';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiCookieAuth('accessToken')
@ApiBearerAuth('bearerAuth')
@ApiUnauthorizedResponse({ type: ApiErrorDto })
@ApiForbiddenResponse({ type: ApiErrorDto })
@Controller('users')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Permissions('users:read')
  @ApiOperation({ operationId: 'usersList', summary: '分页查询用户' })
  @ApiOkResponse({ type: PaginatedUsersDto })
  findAll(@Query() query: ListUsersQueryDto) {
    return this.usersService.findAll(query);
  }

  @Get('stats')
  @Permissions('users:stats')
  @ApiOperation({ operationId: 'usersStats', summary: '统计各角色用户数量' })
  @ApiOkResponse({ type: UserStatsDto })
  stats() {
    return this.usersService.stats();
  }

  @Post()
  @Permissions('users:create')
  @ApiOperation({ operationId: 'usersCreate', summary: '新增用户' })
  @ApiCreatedResponse({ type: PublicUserDto })
  create(@Req() req: AuthenticatedRequest, @Body() dto: CreateUserDto) {
    return this.usersService.create(this.actor(req), dto);
  }

  @Patch(':id')
  @Permissions('users:update')
  @ApiOperation({ operationId: 'usersUpdate', summary: '更新用户（role 字段另需角色更新权限）' })
  @ApiOkResponse({ type: PublicUserDto })
  update(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUserDto,
  ) {
    return this.usersService.update(this.actor(req), id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permissions('users:delete')
  @ApiOperation({ operationId: 'usersDelete', summary: '删除用户' })
  @ApiNoContentResponse()
  async remove(@Req() req: AuthenticatedRequest, @Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.usersService.remove(this.actor(req), id);
  }

  // 操作者取自已校验会话，不信任请求体中的身份字段
  private actor(req: AuthenticatedRequest): AuditActor {
    return { id: req.user.sub, username: req.user.username };
  }
}
