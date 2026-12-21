import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import * as path from 'node:path';
import { PrismaClient } from '../generated/prisma/client';

/**
 * Prisma CLI 以配置文件 prisma7.config.ts 所在目录（apps/api）为基准解析 `file:./dev.db`，
 * 而运行时适配器以进程 cwd 为基准，这里统一按 apps/api 解析，避免两边读写到不同的库文件。
 */
function resolveSqliteUrl(rawUrl: string): string {
  if (!rawUrl.startsWith('file:')) {
    return rawUrl;
  }
  const filePath = rawUrl.slice('file:'.length);
  if (filePath === ':memory:' || path.isAbsolute(filePath)) {
    return rawUrl;
  }
  return `file:${path.resolve(__dirname, '../..', filePath)}`;
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor(config: ConfigService) {
    const url = resolveSqliteUrl(
      config.get<string>('DATABASE_URL') ?? 'file:./dev.db',
    );
    super({ adapter: new PrismaBetterSqlite3({ url }) });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
