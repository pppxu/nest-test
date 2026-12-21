const { execSync } = require('node:child_process');
const { rmSync } = require('node:fs');
const path = require('node:path');

// 每次跑测试前重建独立的测试库 dev.test.db，绝不触碰开发用的 dev.db
module.exports = async () => {
  const apiDir = path.join(__dirname, '..');
  const dbFile = path.join(apiDir, 'dev.test.db');
  for (const file of [dbFile, `${dbFile}-journal`]) {
    rmSync(file, { force: true });
  }
  const env = { ...process.env, DATABASE_URL: 'file:./dev.test.db' };
  execSync('npx prisma migrate deploy', { cwd: apiDir, env, stdio: 'inherit' });
  execSync('npx prisma db seed', { cwd: apiDir, env, stdio: 'inherit' });
};
