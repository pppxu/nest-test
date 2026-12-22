import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { createOpenApiDocument } from './openapi';

async function exportOpenApi(): Promise<void> {
  // 必须在加载 AppModule / ConfigModule / .env 之前设置，绝不使用开发数据库。
  process.env.DATABASE_URL = 'file::memory:';
  const { AppModule } = await import('./app.module');
  const app = await NestFactory.create(AppModule, { logger: false });
  try {
    const document = createOpenApiDocument(app);
    process.stdout.write(`${JSON.stringify(document, null, 2)}\n`);
  } finally {
    // 不 listen、不迁移、不 seed；关闭所有已创建的资源。
    await app.close();
  }
}

exportOpenApi().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
