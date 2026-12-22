import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ERROR_CODES } from '@admin-lab/shared';
import type { Request } from 'express';
import { ApiException } from '../common/api-exception';

@Injectable()
export class OriginGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const origin = request.headers.origin;
    // 无 Origin 的 curl/Supertest 可用；浏览器的所有写请求统一防跨站。
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method) || origin === undefined) return true;
    const webOrigin = this.config.get<string>('WEB_ORIGIN') ?? 'http://localhost:3000';
    const apiOrigin = `${request.protocol}://${request.get('host')}`;
    if (origin !== webOrigin && origin !== apiOrigin) {
      throw new ApiException(ERROR_CODES.FORBIDDEN, '没有权限执行该操作', HttpStatus.FORBIDDEN);
    }
    return true;
  }
}
