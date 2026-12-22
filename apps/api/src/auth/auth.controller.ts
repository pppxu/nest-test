import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ERROR_CODES } from '@admin-lab/shared';
import { ApiException } from '../common/api-exception';
import {
  ApiBearerAuth, ApiCookieAuth, ApiForbiddenResponse, ApiNoContentResponse,
  ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { CookieOptions, Request, Response } from 'express';
import { ApiErrorDto, CurrentUserDto, LoginResultDto } from '../contracts/api.dto';
import { AUTH_COOKIE_MAX_AGE_MS, AUTH_COOKIE_NAME, REFRESH_COOKIE_NAME } from './auth.constants';
import { AuthService } from './auth.service';
import { readCookie } from './auth.tokens';
import { AuthenticatedRequest, JwtAuthGuard } from './jwt-auth.guard';
import { LoginDto } from './login.dto';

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
