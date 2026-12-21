import { HttpException, HttpStatus } from '@nestjs/common';

// 业务异常：携带稳定的机器可读 code，由 ApiExceptionFilter 统一输出
export class ApiException extends HttpException {
  constructor(
    public readonly code: string,
    message: string,
    status: HttpStatus,
  ) {
    super({ code, message }, status);
  }
}
