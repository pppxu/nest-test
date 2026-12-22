import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { ApiExceptionFilter } from './common/api-exception.filter';
import { setupOpenApi } from './openapi';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors({
    origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000',
    // 允许前端跨端口请求携带 HttpOnly Cookie
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true }),
  );
  // 统一错误响应：{ code, message, statusCode }
  app.useGlobalFilters(new ApiExceptionFilter());
  // API 数据一律不缓存：不产生 304，也不让浏览器/代理存带身份的数据
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.getHttpAdapter().getInstance().set('etag', false);
  setupOpenApi(app);
  const port = Number(process.env.PORT ?? 3001);
  await app.listen(port);
  console.log(`API running at http://localhost:${port}`);
}

bootstrap();
