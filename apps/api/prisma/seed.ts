import 'dotenv/config';
import * as path from 'node:path';
import * as bcrypt from 'bcryptjs';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { PrismaClient } from '../src/generated/prisma/client';

// 与 PrismaService 保持一致：相对路径按 apps/api（配置文件所在目录）解析
const rawUrl = process.env.DATABASE_URL ?? 'file:./dev.db';
const dbFile = rawUrl.replace(/^file:/, '');
const url = rawUrl.startsWith('file:') && !path.isAbsolute(dbFile)
  ? `file:${path.resolve(process.cwd(), dbFile)}`
  : rawUrl;

const prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });

const demoUsers = [
  { username: 'admin', name: '管理员', password: 'admin123', role: 'admin' },
  { username: 'editor', name: '编辑小张', password: 'demo123', role: 'editor' },
  { username: 'viewer', name: '访客小李', password: 'demo123', role: 'viewer' },
];

async function main() {
  for (const user of demoUsers) {
    // upsert：已存在则不覆盖（避免重置用户改过的密码），不存在才创建
    await prisma.user.upsert({
      where: { username: user.username },
      update: {},
      create: {
        username: user.username,
        name: user.name,
        role: user.role,
        passwordHash: bcrypt.hashSync(user.password, 10),
      },
    });
  }
  console.log(`seeded ${demoUsers.length} users`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
