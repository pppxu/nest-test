import { defineConfig, devices } from '@playwright/test';

// E2E 用独立端口与独立数据库，不影响本地正在跑的 dev（3000/3001 + dev.db）
const WEB_PORT = 3100;
const API_PORT = 3101;

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  // 串行执行：用例共享同一个 e2e 数据库，避免并行互相干扰
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      // 后端用 e2e 测试库启动（dist 由 pnpm e2e 脚本先行构建）
      command: 'node apps/api/dist/main.js',
      url: `http://localhost:${API_PORT}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        PORT: String(API_PORT),
        WEB_ORIGIN: `http://localhost:${WEB_PORT}`,
        DATABASE_URL: 'file:./dev.e2e.db',
        JWT_SECRET: 'e2e-secret',
        // 业务环境显式设为 development，保证 http 下登录 Cookie 不带 Secure；NODE_ENV 交给 Next 自己管理
        APP_ENV: 'development',
      },
    },
    {
      // 前端用 pnpm e2e 脚本构建好的生产产物（NEXT_PUBLIC_API_URL 已指向 3101）
      command: `pnpm --filter web exec next start -p ${WEB_PORT}`,
      url: `http://localhost:${WEB_PORT}/login`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
