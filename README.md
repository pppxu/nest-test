# Admin Lab

用于学习全栈开发的后台管理项目。前端 React + Next.js（App Router），后端 NestJS，pnpm workspace 管理。

## 功能

- JWT 登录 / 未登录跳转
- 后台布局：侧边栏、顶栏、用户信息、退出
- 仪表盘：用户统计 + API 健康检查
- 用户管理：列表、新增、删除（SQLite + Prisma 持久化，数据文件 `apps/api/dev.db`）

## 目录结构

```
admin-lab/
├── apps/
│   ├── api/        # NestJS 后端（端口 3001）
│   │   ├── prisma/       # schema、迁移、种子脚本
│   │   └── src/
│   │       ├── auth/     # 登录、JWT 守卫
│   │       ├── prisma/   # PrismaService（SQLite 适配器）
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
cp apps/api/.env.example apps/api/.env
pnpm --filter api db:migrate   # 建表（首次会生成 prisma/migrations）
pnpm --filter api db:seed      # 写入演示账号
pnpm dev
```

> 数据库文件 `apps/api/dev.db` 已在 .gitignore 中；删掉它再跑一遍 migrate + seed 即可重置数据。
> 改 `prisma/schema.prisma` 后执行 `pnpm --filter api db:migrate --name 描述` 生成并应用迁移。
> 查看数据：`pnpm db:view` 后浏览器打开 http://127.0.0.1:4000（只看本地开发库）；也可用 `sqlite3 apps/api/dev.db ".tables"` 或 DBX 打开 `apps/api/dev.db`。Prisma 7 自带的 `prisma studio` 暂不支持 SQLite。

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
| `pnpm --filter api db:migrate` | 生成并应用数据库迁移 |
| `pnpm --filter api db:seed` | 写入演示账号（已存在不覆盖） |
| `pnpm db:view` | 浏览器查看 SQLite（http://127.0.0.1:4000） |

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

`apps/api/.env.example` 复制为 `apps/api/.env`，后端启动时通过 `@nestjs/config` 自动加载：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3001` | API 端口 |
| `WEB_ORIGIN` | `http://localhost:3000` | CORS 允许的前端地址 |
| `JWT_SECRET` | `dev-secret-change-me` | JWT 签名密钥 |
| `DATABASE_URL` | `file:./dev.db` | SQLite 文件路径（相对 `apps/api`） |

前端如需改接口地址，设置 `NEXT_PUBLIC_API_URL`。

## 学习路线建议

1. 换成 PostgreSQL（用 Docker 跑库，改 Prisma provider 和 DATABASE_URL 后重新生成迁移）
2. 用户列表加分页、搜索、角色筛选
3. 增加 PATCH 接口支持编辑用户和角色
4. 用 React Hook Form + Zod 重构前端表单校验
5. token 改为 HttpOnly Cookie，并用 Next.js middleware 做路由守卫
6. 补上测试（Nest 用 Jest + Supertest，前端用 Vitest + Testing Library）
