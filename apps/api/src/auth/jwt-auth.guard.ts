import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ERROR_CODES, ROLE_PERMISSIONS, USER_ROLES, type Permission, type UserRole } from '@admin-lab/shared';
import type { Request } from 'express';
import { ApiException } from '../common/api-exception';
import { PrismaService } from '../prisma/prisma.service';
import { readAccessToken } from './auth.tokens';
import { isJwtPayload } from './jwt-payload';

export interface AuthenticatedRequest extends Request {
  user: {
    sub: number;
    sessionId: string;
    username: string;
    role: UserRole;
    permissions: Permission[];
  };
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = readAccessToken(request);
    if (!token) {
      throw new ApiException(ERROR_CODES.AUTH_REQUIRED, '未登录', HttpStatus.UNAUTHORIZED);
    }
    let payload: unknown;
    try {
      payload = await this.jwtService.verifyAsync(token);
    } catch {
      throw this.invalidToken();
    }
    if (!isJwtPayload(payload)) throw this.invalidToken();
    const session = await this.prisma.authSession.findUnique({
      where: { id: payload.sessionId },
      include: { user: true },
    });
    if (!session || session.userId !== payload.sub || session.revokedAt ||
      session.expiresAt <= new Date() || !session.user ||
      !USER_ROLES.includes(session.user.role as UserRole)) {
      throw this.invalidToken();
    }
    const role = session.user.role as UserRole;
    // JWT 不携带可信角色；降级、删除和撤销在下一次请求立即生效。
    request.user = {
      sub: session.user.id,
      sessionId: session.id,
      username: session.user.username,
      role,
      permissions: [...ROLE_PERMISSIONS[role]],
    };
    return true;
  }

  private invalidToken(): ApiException {
    return new ApiException(ERROR_CODES.TOKEN_INVALID, '登录已过期，请重新登录', HttpStatus.UNAUTHORIZED);
  }
}
