import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Patch, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ERROR_CODES } from '@admin-lab/shared';
import { ApiException } from '../common/api-exception';
import {
  ApiBadRequestResponse, ApiBearerAuth, ApiCookieAuth, ApiForbiddenResponse, ApiNoContentResponse,
  ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { CookieOptions, Request, Response } from 'express';
import type { AuditActor } from '../audit/audit.model';
import { ApiErrorDto, CurrentUserDto, LoginResultDto, LoginSessionDto } from '../contracts/api.dto';
import { AUTH_COOKIE_MAX_AGE_MS, AUTH_COOKIE_NAME, REFRESH_COOKIE_NAME } from './auth.constants';
import { AuthService } from './auth.service';
import { readCookie } from './auth.tokens';
import { AuthenticatedRequest, JwtAuthGuard } from './jwt-auth.guard';
import { LoginDto } from './login.dto';
import { UpdateProfileDto } from './update-profile.dto';
import { ChangePasswordDto } from './change-password.dto';

@ApiTags('auth')
@ApiUnauthorizedResponse({ type: ApiErrorDto })
@ApiForbiddenResponse({ type: ApiErrorDto })
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ operationId: 'authLogin', summary: '登录并创建会话' })
  @ApiOkResponse({ type: LoginResultDto })
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.login(dto);
    this.setCookies(res, result.accessToken, result.refreshToken, result.expiresAt);
    return { user: result.user };
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('refreshToken')
  @ApiOperation({ operationId: 'authRefresh', summary: '轮换刷新凭据' })
  @ApiOkResponse({ type: LoginResultDto })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    try {
      const result = await this.authService.refresh(readCookie(req.headers.cookie, REFRESH_COOKIE_NAME));
      this.setCookies(res, result.accessToken, result.refreshToken, result.expiresAt);
      return { user: result.user };
    } catch (error) {
      if (error instanceof ApiException && error.code === ERROR_CODES.REFRESH_TOKEN_INVALID) {
        this.clearCookies(res);
      }
      throw error;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth('accessToken')
  @ApiCookieAuth('refreshToken')
  @ApiBearerAuth('bearerAuth')
  @ApiOperation({ operationId: 'authLogout', summary: '撤销当前会话并清除凭据' })
  @ApiNoContentResponse()
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.authService.logout(req);
    this.clearCookies(res);
  }

  @Get('profile')
  @UseGuards(JwtAuthGuard)
  @ApiCookieAuth('accessToken')
  @ApiBearerAuth('bearerAuth')
  @ApiOperation({ operationId: 'authProfile', summary: '查询当前用户和实时权限' })
  @ApiOkResponse({ type: CurrentUserDto })
  profile(@Req() req: AuthenticatedRequest) {
    return this.authService.getProfile(req.user.sub);
  }

  @Patch('profile')
  @UseGuards(JwtAuthGuard)
  @ApiCookieAuth('accessToken')
  @ApiBearerAuth('bearerAuth')
  @ApiOperation({ operationId: 'authUpdateProfile', summary: '更新本人姓名并返回实时权限' })
  @ApiOkResponse({ type: CurrentUserDto })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: '姓名校验失败（VALIDATION_FAILED）' })
  updateProfile(@Req() req: AuthenticatedRequest, @Body() dto: UpdateProfileDto) {
    return this.authService.updateProfile(this.actor(req), dto);
  }

  @Post('password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  @ApiCookieAuth('accessToken')
  @ApiBearerAuth('bearerAuth')
  @ApiOperation({ operationId: 'authChangePassword', summary: '校验原密码后改密并撤销本人全部会话' })
  @ApiNoContentResponse({ description: '密码更新成功，全部本人会话撤销并清除双 Cookie' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: '密码校验失败（VALIDATION_FAILED）或原密码错误（CURRENT_PASSWORD_INVALID）' })
  async changePassword(@Req() req: AuthenticatedRequest, @Body() dto: ChangePasswordDto, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.authService.changePassword(this.actor(req), req.user.sessionId, dto);
    this.clearCookies(res);
  }

  @Get('sessions')
  @UseGuards(JwtAuthGuard)
  @ApiCookieAuth('accessToken')
  @ApiBearerAuth('bearerAuth')
  @ApiOperation({ operationId: 'authSessions', summary: '查询本人未撤销且未过期的登录会话' })
  @ApiOkResponse({ type: LoginSessionDto, isArray: true })
  sessions(@Req() req: AuthenticatedRequest) {
    return this.authService.getSessions(req.user.sub, req.user.sessionId);
  }

  @Delete('sessions/others')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  @ApiCookieAuth('accessToken')
  @ApiBearerAuth('bearerAuth')
  @ApiOperation({ operationId: 'authRevokeOtherSessions', summary: '撤销本人其他登录会话并保留当前会话' })
  @ApiNoContentResponse()
  revokeOtherSessions(@Req() req: AuthenticatedRequest): Promise<void> {
    return this.authService.revokeOtherSessions(this.actor(req), req.user.sessionId);
  }

  // 操作者取自已校验会话，不信任请求体中的身份字段
  private actor(req: AuthenticatedRequest): AuditActor {
    return { id: req.user.sub, username: req.user.username };
  }

  private cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      sameSite: 'lax',
      // 业务环境独立于 NODE_ENV，只有生产要求 HTTPS。
      secure: this.config.get<string>('APP_ENV') === 'production',
      path: '/',
    };
  }

  private setCookies(res: Response, access: string, refresh: string, expiresAt: Date): void {
    res.cookie(AUTH_COOKIE_NAME, access, { ...this.cookieOptions(), maxAge: AUTH_COOKIE_MAX_AGE_MS });
    // 每次轮换沿用原会话截止时间，不滑动延长。
    res.cookie(REFRESH_COOKIE_NAME, refresh, { ...this.cookieOptions(), expires: expiresAt });
  }

  private clearCookies(res: Response): void {
    res.clearCookie(AUTH_COOKIE_NAME, this.cookieOptions());
    res.clearCookie(REFRESH_COOKIE_NAME, this.cookieOptions());
  }
}
