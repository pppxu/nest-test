import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiException } from './api-exception';
import { ERROR_CODES } from '@admin-lab/shared';

function defaultCodeForStatus(status: number): string {
  switch (status) {
    case HttpStatus.BAD_REQUEST:
      return ERROR_CODES.BAD_REQUEST;
    case HttpStatus.FORBIDDEN:
      return ERROR_CODES.FORBIDDEN;
    case HttpStatus.NOT_FOUND:
      return ERROR_CODES.NOT_FOUND;
    case HttpStatus.INTERNAL_SERVER_ERROR:
      return ERROR_CODES.INTERNAL_ERROR;
    default:
      // 401/403 等未单独定义业务码的情况，用 HTTP 状态文本兜底
      return `HTTP_${status}`;
  }
}

/**
 * 统一错误响应格式：{ code, message, statusCode }
 * - 业务异常（ApiException）带自己的 code
 * - 校验错误把 message 数组用「；」拼成字符串，code 记为 VALIDATION_FAILED
 * - 未知异常打日志，对外只返回 500 通用提示，不泄漏堆栈
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();

      if (exception instanceof ApiException) {
        response.status(statusCode).json({
          code: exception.code,
          message: exception.message,
          statusCode,
        });
        return;
      }

      const body = exception.getResponse();
      let message = exception.message;
      let code = defaultCodeForStatus(statusCode);
      if (typeof body === 'string') {
        message = body;
      } else if (body && typeof body === 'object') {
        const record = body as { message?: string | string[] };
        if (Array.isArray(record.message)) {
          message = record.message.join('；');
          code = ERROR_CODES.VALIDATION_FAILED;
        } else if (typeof record.message === 'string') {
          message = record.message;
        }
      }
      response.status(statusCode).json({ code, message, statusCode });
      return;
    }

    console.error('[unhandled exception]', exception);
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      code: ERROR_CODES.INTERNAL_ERROR,
      message: '服务器内部错误',
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
    });
  }
}
