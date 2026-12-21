import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 每次 E2E 前重建独立测试库 dev.e2e.db（迁移 + 种子），不触碰 dev.db
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const apiDir = path.join(root, 'apps', 'api');
const dbFile = path.join(apiDir, 'dev.e2e.db');

for (const file of [dbFile, `${dbFile}-journal`]) {
  rmSync(file, { force: true });
}

const env = { ...process.env, DATABASE_URL: 'file:./dev.e2e.db' };
execSync('npx prisma migrate deploy', { cwd: apiDir, env, stdio: 'inherit' });
execSync('npx prisma db seed', { cwd: apiDir, env, stdio: 'inherit' });
console.log('e2e database ready: apps/api/dev.e2e.db');
