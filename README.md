# Admin Lab

用于学习全栈开发的后台管理项目。前端 React + Next.js（App Router），后端 NestJS，pnpm workspace 管理。

## 功能

- JWT 登录 / 未登录跳转
- 后台布局：侧边栏、顶栏、用户信息、退出
- 仪表盘：用户统计 + API 健康检查
- 用户管理：列表、新增、删除（内存数据，重启后重置）

## 目录结构

```
admin-lab/
├── apps/
│   ├── api/        # NestJS 后端（端口 3001）
│   │   └── src/
│   │       ├── auth/     # 登录、JWT 守卫
│   │       └── users/    # 用户 CRUD
│   └── web/        # Next.js 前端（端口 3000）
│       ├── app/
│       │   ├── login/    # 登录页
│       │   └── (admin)/  # 后台布局、仪表盘、用户管理
│       └── lib/          # api client、token 工具、类型
├── pnpm-workspace.yaml
└── package.json
```

## 快速开始

```bash
pnpm install
pnpm dev
```

- 前端：http://localhost:3000
- 接口：http://localhost:3001
- 演示账号：`admin` / `admin123`（另有 `editor`、`viewer`，密码均为 `demo123`）

单独启动：

```bash
pnpm dev:web
pnpm dev:api
```

## 常用脚本

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 同时启动前端和后端 |
| `pnpm build` | 构建所有应用 |
| `pnpm lint` | 全部子包 TypeScript 检查 |

## 接口一览

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/health` | 否 | 健康检查 |
| POST | `/auth/login` | 否 | 登录，返回 accessToken |
| GET | `/auth/profile` | 是 | 当前登录用户 |
| GET | `/users` | 是 | 用户列表 |
| POST | `/users` | 是 | 新增用户 |
| DELETE | `/users/:id` | 是 | 删除用户（内置 admin 不可删） |

鉴权方式：请求头 `Authorization: Bearer <accessToken>`。

## 环境变量

`apps/api/.env.example` 可复制为 `apps/api/.env`（NestJS 启动不会自动读取 `.env`，可用 shell 变量注入）：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3001` | API 端口 |
| `WEB_ORIGIN` | `http://localhost:3000` | CORS 允许的前端地址 |
| `JWT_SECRET` | `dev-secret-change-me` | JWT 签名密钥 |

前端如需改接口地址，设置 `NEXT_PUBLIC_API_URL`。

## 学习路线建议

1. 把内存数据换成 SQLite / PostgreSQL（TypeORM 或 Prisma）
2. 用户列表加分页、搜索、角色筛选
3. 增加 PATCH 接口支持编辑用户和角色
4. 用 React Hook Form + Zod 重构前端表单校验
5. token 改为 HttpOnly Cookie，并用 Next.js middleware 做路由守卫
6. 补上测试（Nest 用 Jest + Supertest，前端用 Vitest + Testing Library）
