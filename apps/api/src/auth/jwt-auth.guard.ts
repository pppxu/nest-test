import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { HttpStatus } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { ApiException } from '../common/api-exception';
import { ERROR_CODES } from '../common/error-codes';
import { AUTH_COOKIE_NAME } from './auth.constants';
import { JwtPayload } from './jwt-payload';

export interface AuthenticatedRequest extends Request {
  user: JwtPayload;
}

function readCookie(
  cookieHeader: string | undefined,
  name: string,
): string | undefined {
  if (!cookieHeader) {
    return undefined;
  }
  for (const part of cookieHeader.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) {
      continue;
    }
    if (part.slice(0, index).trim() === name) {
      return part.slice(index + 1).trim();
    }
  }
  return undefined;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  private extractToken(request: Request): string | undefined {
    const fromCookie = readCookie(request.headers.cookie, AUTH_COOKIE_NAME);
    if (fromCookie) {
      return fromCookie;
    }
    // 兜底：仍支持 Authorization: Bearer <token>，方便 curl / Postman 调试
    const header = request.headers.authorization;
    if (header?.startsWith('Bearer ')) {
      return header.slice('Bearer '.length);
    }
    return undefined;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = this.extractToken(request);
    if (!token) {
      throw new ApiException(
        ERROR_CODES.AUTH_REQUIRED,
        '未登录',
        HttpStatus.UNAUTHORIZED,
      );
    }
    try {
      request.user = await this.jwtService.verifyAsync<JwtPayload>(token);
    } catch {
      throw new ApiException(
        ERROR_CODES.TOKEN_INVALID,
        '登录已过期，请重新登录',
        HttpStatus.UNAUTHORIZED,
      );
    }
    return true;
  }
}
