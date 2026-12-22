# Admin Lab

用于学习全栈开发的后台管理项目。前端 React + Next.js（App Router），后端 NestJS，pnpm workspace 管理。

> 想了解 AI 如何协作完成需求、测试、审查与回归？见 [开发复盘：AI 协作与验证闭环](docs/ai-development-summary.md)（包含验证流程图、AI 审查发现与操作审计说明）。单独发给别人时可执行 `pnpm docs:html` 导出单文件 HTML。

## 功能

- Access / Refresh 登录（HttpOnly Cookie）：15 分钟 access token + 7 天绝对有效期的会话，refresh token 轮换与重放撤销；`proxy.ts` 做 Cookie 存在性检查，最终由 API 校验会话
- 权限控制：`PermissionsGuard` + 接口权限点，新增/编辑/删除与修改角色分别授权；admin 全部权限，editor/viewer 保持只读，前端按 profile 返回的权限隐藏入口
- 后台布局（Ant Design v6）：侧边栏、顶栏、用户信息、退出
- 仪表盘：用户统计 + API 健康检查
- 个人中心：修改本人姓名、原密码验证后改密、查看有效登录会话与退出其他会话
- 用户管理：分页、搜索（用户名/姓名）、角色筛选、新增、编辑（姓名/角色/密码）、删除（SQLite + Prisma 持久化，数据文件 `apps/api/dev.db`）
- 操作审计：记录谁修改了什么（用户增改删、本人资料、改密、退出其他会话、库存主数据与库存单据），保存操作者、对象、时间与字段前后值；管理员 `/audit` 分页查询并按动作、操作者、对象类型筛选；密码只标记已变更，不记录明文、哈希或令牌
- 库存管理（供应链最小闭环）：商品/仓库主数据、入库/出库单据（草稿→完成/取消）、库存余额与只追加流水；完成单据同事务更新库存、流水与审计，出库条件扣减防超卖；`/inventory` 分页并按商品/仓库/类型/状态筛选，按 `inventory:read`/`inventory:manage` 控制读写
- 服务端数据用 `@tanstack/react-query` 统一管理：30 秒 `staleTime`、翻页保留上一页数据、写操作后 invalidate 列表/统计/profile；401 自动刷新一次，刷新失效才清理 Cookie 并跳登录
- 表单校验：前端 React Hook Form + Zod（antd 输入组件用 `Controller` 接入），后端 class-validator DTO
- 共享领域常量：`@admin-lab/shared` 统一角色、权限点、Cookie 名与错误码；API 请求/响应类型由后端 OpenAPI 生成，契约漂移纳入 `pnpm verify`

## 目录结构

```
admin-lab/
├── apps/
│   ├── api/        # NestJS 后端（端口 3001）
│   │   ├── prisma/       # schema、迁移、种子脚本
│   │   └── src/
│   │       ├── auth/     # 登录、刷新、会话撤销、JWT / PermissionsGuard
│   │       ├── audit/    # 操作审计记录、查询与权限
│   │       ├── common/   # ApiException、全局异常过滤器
│   │       ├── inventory/ # 商品、仓库、库存、单据与流水
│   │       ├── prisma/   # PrismaService（SQLite 适配器）
│   │       └── users/    # 用户 CRUD
│   └── web/        # Next.js 前端（端口 3000，UI 用 Ant Design v6）
│       ├── proxy.ts      # 路由守卫（检查登录 Cookie，未登录跳登录页）
│       ├── app/
│       │   ├── providers.tsx # QueryClientProvider + ConfigProvider(zhCN) + AntdRegistry
│       │   ├── login/    # 登录页
│       │   └── (admin)/  # 后台布局、仪表盘、用户管理、库存管理、操作审计、个人中心
│       └── lib/          # api client、React Query hooks、Zod 表单规则、类型
├── packages/
│   └── shared/     # @admin-lab/shared：角色、权限点、Cookie 名、错误码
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
> 已有项目升级本次鉴权功能：先 `pnpm install`，再 `pnpm --filter api db:deploy` 应用已有迁移，最后 `pnpm dev`；只新增会话/刷新凭据表，不重置用户数据。旧 JWT 不含 sessionId，需要重新登录。验证过程中只迁移了独立测试库，开发库仍需你执行此步骤。
> 升级操作审计：同样执行 `pnpm --filter api db:deploy` 应用新增的 `AuditLog` 表迁移，不重置现有用户、会话与审计数据。
> 升级库存管理：执行 `pnpm --filter api db:deploy` 应用新增的 `Product`、`Warehouse`、`Stock`、`StockOrder`、`StockOrderLine`、`StockLedger` 表迁移，不重置现有数据。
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
| `pnpm test` | 运行全部测试（后端 e2e + 前端 Vitest） |
| `pnpm verify` | 工具无关的验证入口，按 git 改动范围依次执行类型检查 → Vitest → Jest → Playwright，首个失败即停；`--list` 只看计划，`--all` 跑全部，`--base=<ref>` 与指定提交对比 |
| `pnpm openapi:generate` | 离线生成 API OpenAPI JSON 与前端类型，不依赖运行中的服务或开发数据库 |
| `pnpm openapi:check` | 重新生成并比对契约，不覆盖文件；漂移时返回非零，已纳入 verify |
| `pnpm docs:html` | 把 `docs/ai-development-summary.md` 导出为自包含单文件 HTML（`docs/dist/ai-development-summary.html`，SVG 已内嵌，可直接发给别人用浏览器打开；`docs/dist/` 已被 gitignore） |
| `pnpm --filter api test` | 仅后端 e2e（自动重建独立测试库 `dev.test.db`，不动 `dev.db`） |
| `pnpm --filter web test` | 仅前端 Vitest |
| `pnpm e2e` | Playwright 端到端测试（无头 Chromium，自动构建 + 重建 `dev.e2e.db` + 拉起 3100/3101） |
| `pnpm e2e:headed` | 同上，但弹出真实 Chromium 窗口，可看到自动点击/输入 |
| `pnpm e2e:ui` | 同上，打开 Playwright UI 模式（回放步骤、时间旅行、查选择器） |
| `pnpm e2e:debug` | 同上，单步暂停 + Inspector 调试 |
| `pnpm --filter api db:migrate` | 生成并应用数据库迁移 |
| `pnpm --filter api db:deploy` | 应用仓库已有迁移，不生成新迁移、不重置用户数据 |
| `pnpm --filter api db:seed` | 写入演示账号（已存在不覆盖） |
| `pnpm db:view` | 浏览器查看 SQLite（http://127.0.0.1:4000） |

## 接口一览

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/health` | 否 | 健康检查 |
| POST | `/auth/login` | 否 | 登录（200），写入 access/refresh 两个 HttpOnly Cookie，返回 `{ user }`（含权限点） |
| POST | `/auth/refresh` | refresh Cookie | 消费旧 refresh token、签发新 token 与 access Cookie，返回 `{ user }`（200） |
| POST | `/auth/logout` | 可选 | 撤销当前会话、清除两个 Cookie（204），重复调用幂等 |
| GET | `/auth/profile` | 是 | 当前登录用户及实时角色、权限点 |
| PATCH | `/auth/profile` | 是（所有角色） | 修改本人的姓名，不能修改用户名或角色 |
| POST | `/auth/password` | 是（所有角色） | 验证原密码后修改本人的密码，撤销全部本人会话、清 Cookie（204） |
| GET | `/auth/sessions` | 是（所有角色） | 本人未过期、未撤销的登录会话，标记当前会话 |
| DELETE | `/auth/sessions/others` | 是（所有角色） | 退出其他本人会话，保留当前会话（204，可重复调用） |
| GET | `/users?page=1&pageSize=10&search=&role=` | 是 | 用户分页列表，返回 `{ items, total, page, pageSize }`；`search` 匹配用户名/姓名，`role` 为 `admin/editor/viewer` |
| GET | `/users/stats` | 是 | 用户统计，返回 `{ total, admin, editor, viewer }`（仪表盘用，一次 groupBy） |
| POST | `/users` | `users:create` | 新增用户；创建非 viewer 角色额外需要 `users:role:update` |
| PATCH | `/users/:id` | `users:update` | 修改姓名/密码；提交角色还需 `users:role:update`；内置 admin 不可改角色 |
| DELETE | `/users/:id` | `users:delete` | 删除用户（204；内置 admin 不可删） |
| GET | `/audit-logs` | `audit:read`（仅 admin） | 操作审计分页列表，按时间倒序；可选查询参数 `page`、`pageSize`、`action`（动作枚举）、`actor`（操作者用户名模糊匹配）、`targetType`（`user/session/product/warehouse/stock_order`） |
| GET | `/inventory/products` | `inventory:read` | 商品分页列表；`search` 匹配 SKU/名称 |
| POST | `/inventory/products` | `inventory:manage` | 新增商品（201）；SKU 唯一 |
| PATCH | `/inventory/products/:id` | `inventory:manage` | 修改名称/单位/启用状态 |
| DELETE | `/inventory/products/:id` | `inventory:manage` | 删除未被库存/单据/流水引用的商品（204） |
| GET | `/inventory/warehouses` | `inventory:read` | 仓库分页列表；`search` 匹配编码/名称 |
| POST | `/inventory/warehouses` | `inventory:manage` | 新增仓库（201）；编码唯一 |
| PATCH | `/inventory/warehouses/:id` | `inventory:manage` | 修改仓库名称/启用状态 |
| DELETE | `/inventory/warehouses/:id` | `inventory:manage` | 删除未被库存/单据/流水引用的仓库（204） |
| GET | `/inventory/stock` | `inventory:read` | 库存余额分页列表，可选 `productId`、`warehouseId` |
| GET | `/inventory/orders` | `inventory:read` | 库存单据分页列表，可选 `type`、`status`、`warehouseId`、`productId`（按明细商品筛选） |
| GET | `/inventory/orders/:id` | `inventory:read` | 单据详情（含明细） |
| POST | `/inventory/orders` | `inventory:manage` | 创建入库/出库草稿单（201），不改变库存 |
| POST | `/inventory/orders/:id/complete` | `inventory:manage` | 完成草稿单（200），同事务更新库存、流水与审计 |
| POST | `/inventory/orders/:id/cancel` | `inventory:manage` | 取消草稿单（200），不改变库存 |
| GET | `/inventory/ledger` | `inventory:read` | 库存流水分页列表，可选 `type`、`productId`、`warehouseId` |

鉴权方式：登录写入 `admin_lab_token`（access JWT，15 分钟）和 `admin_lab_refresh`（随机令牌，会话绝对有效期 7 天）；均为 HttpOnly、`SameSite=Lax`、`Path=/`，`APP_ENV=production` 时使用 Secure。Cookie 名来自共享包，响应体不返回令牌。接口仍支持 access token 的 `Authorization: Bearer <token>` 以便调试，但每次请求也必须通过服务端会话校验。

access 失效时 `apiFetch` 调 `/auth/refresh`，成功后重试原请求一次；同一页面的并发请求共用一次刷新，较晚返回的旧 401 不再轮换。登录/刷新/登出接口自身不触发自动刷新；403 不刷新，刷新网络或服务端临时失败保留错误与有效 Cookie，不误踢会话；登录/登出推进身份边界并等待已发起的刷新，旧请求不能用新身份重试。refresh Cookie 有效时 `proxy.ts` 允许页面加载并由 API 恢复会话；失效后清 Cookie、清缓存并回到登录页。前后端必须使用同一主机名（如都用 `localhost`），不能混用 `127.0.0.1`。

### 会话与权限点

- `AuthSession` 保存用户、绝对过期时间与撤销状态；`RefreshToken` 仅保存 SHA-256 哈希、所属会话及消费状态，不保存明文令牌。
- refresh 每次只能消费一次；重放已消费的 token 会撤销整个会话。旧 access token、最新 refresh token 都会随之失效。多个标签页同时刷新可能触发严格重放保护，需要重新登录；当前单飞协调限定同一页面。
- 登出撤销当前会话；修改密码撤销该用户全部会话；删除用户级联删除会话。角色修改后，下一次请求按数据库中的新角色授权，不信任 JWT 中的旧角色。
- 权限点：`users:read`、`users:stats`、`users:create`、`users:update`、`users:delete`、`users:role:update`、`audit:read`、`inventory:read`、`inventory:manage`。admin 全部；editor/viewer 拥有 `users:read`、`users:stats`、`inventory:read`，其余仅 admin；不新增权限管理页面。
- 浏览器非安全方法的 Origin 必须是配置的前端或 API 自身地址，防止跨来源刷新、登出与写操作；无 Origin 的 curl/Supertest 调试不受影响。

### 个人中心

通过导航进入 `/profile`。所有登录角色均可修改本人姓名（去首尾空白，1～30 个字符），不能在此修改用户名或角色；保存后同步更新顶部用户信息与用户列表缓存。

修改密码需填写原密码、新密码（至少 6 个字符）并在前端确认一致。原密码错误返回 `CURRENT_PASSWORD_INVALID`（400），保留当前登录和输入；前端串行处理改密与刷新，失败不改变登录状态，成功后才取消旧请求，防止晚到的 Cookie 覆盖。成功后密码更新与全部本人会话撤销同事务提交，清除两个 Cookie 和前端缓存，返回登录页使用新密码登录。其他用户不受影响。

会话列表只展示本人有效会话的编号、登录时间、到期时间与当前会话标记，不展示 token、哈希、IP 或设备信息。退出其他会话需二次确认，保留当前登录；只有当前会话时按钮禁用。接口从已验证的 `request.user` 读取用户与当前会话，不接受用户传入 id 来操作他人会话。

### 操作审计

`AuditLog` 只追加、不与用户建外键，保存操作者 id/用户名与对象类型/标识/名称快照，用户后续改名或删除不影响历史记录。记录的动作：`user.create`、`user.update`、`user.delete`、`profile.update`、`password.change`、`session.revoke_others`，以及库存模块的 `product.create/update/delete`、`warehouse.create/update/delete`、`stock_order.create/complete/cancel`；每条包含操作者、对象、时间与 `changes` 字段数组——普通字段记录 `before/after`，密码字段只记录 `{ field: 'password', changed: true }`，不保存明文、哈希或访问/刷新令牌。没有实际字段变化的更新、没有其他会话时的重复退出不产生记录。

业务写入与审计在同一 Prisma 事务中提交：业务失败或审计写入失败都会整体回滚，不会出现“改了却未记录”或“记录了却未改”。`/audit` 仅拥有 `audit:read` 的 admin 可访问（未登录由 `proxy.ts` 重定向登录页）；editor/viewer 调 `/audit-logs` 返回 403，导航不显示入口，直接访问页面显示无权提示。页面支持分页、按动作/对象类型下拉筛选、操作者用户名搜索（防抖 300ms）与刷新，写操作成功后自动失效审计查询缓存。

### 库存管理

供应链最小闭环：`Product`（商品）+ `Warehouse`（仓库）→ `StockOrder`/`StockOrderLine`（入库/出库单据）→ `Stock`（库存余额）→ `StockLedger`（流水）。

- **主数据**：商品 SKU、仓库编码唯一；支持改名/改单位（商品）/启停用与删除；被库存、单据或流水引用时返回 `PRODUCT_IN_USE` / `WAREHOUSE_IN_USE`（409），不允许删除，以保留历史可追溯。
- **单据流程**：`POST /inventory/orders` 创建 `DRAFT` 草稿（单号 `IN-000001` / `OUT-000001` 由自增 id 生成），草稿不改变库存；创建时校验仓库与商品存在且启用、明细至少一行、数量为正整数且同一商品不可重复。`DRAFT` 可完成或取消，`COMPLETED` / `CANCELLED` 后不可再次操作（`ORDER_STATUS_INVALID`，409）。
- **完成单据（同事务）**：条件更新状态取得写锁 → 入库累加库存（upsert），出库用 `quantity >= 需求` 条件扣减；每行写入 `StockLedger`（带符号数量、变动后余额、操作者快照）→ 写入审计；任一步失败（含多行明细中某行库存不足 `INSUFFICIENT_STOCK`，409）整单回滚，库存、流水与状态不变。并发完成同一草稿只有一个成功，并发出库不会把库存扣成负数。
- **查询与页面**：`/inventory` 仅 `inventory:read` 可访问（三个角色都有），`inventory:manage` 控制写按钮与接口（仅 admin）；页面分商品、仓库、库存、库存单据、库存流水五个标签页，支持分页与按商品/仓库/类型/状态筛选。库存只能通过完成单据变动，页面不提供直接改库存入口；库存与库存流水写入后自动失效 `['inventory']` 与 `['audit-logs']` 缓存。
- **数量边界**：单行数量限制 1～1,000,000（前后端一致），入库累加后超过库存上限（2,147,483,647）返回 `STOCK_LIMIT_EXCEEDED`（400）并整单回滚，避免 32 位溢出变成 500。
- **已知限制（学习项目）**：单据/筛选里的商品与仓库下拉一次加载前 100 条主数据（`pageSize` 上限 100），主数据超过 100 条时需后续接服务端搜索。当前 `better-sqlite3` 适配器为单连接，交互式事务持有连接期间其他查询会复用同一连接，不适合高并发读写；生产场景应迁移 PostgreSQL（学习路线第 1 项）。

### OpenAPI 契约

API 启动后提供 `/docs`（Swagger UI）和 `/docs-json`（JSON）。后端 DTO 与响应装饰器是 API 契约来源；修改接口后执行 `pnpm openapi:generate`，更新 `apps/api/openapi.json` 与 `apps/web/lib/generated/api.ts`，不要手改生成文件。前端通过生成的 `components` / `operations` 引用请求与响应类型，共享包只保留领域常量和错误码。

生成过程使用内存 SQLite，不连接开发数据库，也不需要 API 正在运行。`pnpm openapi:check` 只比对生成结果并报告漂移，不自动更新文件，以免掩盖漏提交的契约修改。类型检查验证静态契约，Jest/Playwright 继续验证实际响应与行为，OpenAPI 本身不是运行时响应校验器。

## 响应约定

- 成功：用 HTTP 状态码表意，响应体直接是资源/数据。GET/PATCH 200，POST 创建 201，登录 200，删除/登出 204 无响应体。
- 失败：非 2xx，统一错误体：

```json
{ "code": "USERNAME_TAKEN", "message": "用户名已存在", "statusCode": 409 }
```

| code | HTTP | 含义 |
| --- | --- | --- |
| `VALIDATION_FAILED` | 400 | 入参校验失败，`message` 为多条提示用「；」拼接 |
| `INVALID_CREDENTIALS` | 401 | 用户名或密码错误 |
| `CURRENT_PASSWORD_INVALID` | 400 | 修改本人密码时原密码不正确，不会清除登录 Cookie |
| `AUTH_REQUIRED` | 401 | 未登录（缺 Cookie / Bearer Token） |
| `TOKEN_INVALID` | 401 | Access token 无效、已过期或会话已撤销 |
| `REFRESH_TOKEN_INVALID` | 401 | Refresh token 无效、过期、已使用或会话已撤销 |
| `FORBIDDEN` | 403 | 当前角色无权执行（如 editor/viewer 调用写接口） |
| `USER_NOT_FOUND` | 404 | 用户不存在 |
| `USERNAME_TAKEN` | 409 | 用户名已存在 |
| `ADMIN_PROTECTED` | 400 | 内置管理员受保护（不可删除、不可改角色） |
| `PRODUCT_NOT_FOUND` / `WAREHOUSE_NOT_FOUND` / `STOCK_ORDER_NOT_FOUND` | 404 | 商品/仓库/库存单据不存在 |
| `SKU_TAKEN` / `WAREHOUSE_CODE_TAKEN` | 409 | SKU 或仓库编码已存在 |
| `PRODUCT_IN_USE` / `WAREHOUSE_IN_USE` | 409 | 商品或仓库已被库存/单据/流水引用，不可删除 |
| `MASTER_DATA_INACTIVE` | 400 | 创建单据时商品或仓库已停用 |
| `ORDER_STATUS_INVALID` | 409 | 仅草稿单可完成或取消，重复操作被拒绝 |
| `INSUFFICIENT_STOCK` | 409 | 出库库存不足，整单回滚且不写流水 |
| `STOCK_LIMIT_EXCEEDED` | 400 | 入库累加后库存超过系统上限，整单回滚 |
| `BAD_REQUEST` / `NOT_FOUND` / `INTERNAL_ERROR` | 400/404/500 | 兜底通用码 |

实现：业务异常抛 `ApiException(code, message, status)`（`apps/api/src/common/api-exception.ts`），全局 `ApiExceptionFilter` 统一输出；错误码集中在共享包 `packages/shared`（`@admin-lab/shared`）；API 契约类型由 OpenAPI 生成；前端 `ApiError` 同时携带 `status`、`message`、`code`。

权限：`UsersController` 使用 `JwtAuthGuard` 校验会话，再由 `PermissionsGuard` 检查 `@Permissions(...)`。列表需要 `users:read`，统计需要 `users:stats`；写接口分别需要对应权限，PATCH 的角色字段额外受保护。库存接口（`/inventory`）读需要 `inventory:read`、写需要 `inventory:manage`，审计接口需要 `audit:read`。前端只负责隐藏入口，最终安全边界始终在后端。

数据请求与缓存：接口响应统一 `Cache-Control: no-store` 且关闭 ETag，不产生 304；前端不再手写请求缓存，统一交给 React Query（`apps/web/lib/queries.ts`）——查询 `staleTime: 30s`、不重试、不随窗口聚焦重拉；列表翻页用 `keepPreviousData`；新增/编辑/删除成功后 invalidate `['users']`、`['user-stats']` 与 `['audit-logs']`，库存写操作成功后 invalidate `['inventory']` 与 `['audit-logs']`；自动刷新后查询或 mutation 仍返回 401 时，`Providers` 的全局处理器调用登出接口清 Cookie、清空缓存并跳 `/login`。开发模式 StrictMode 的 effect 双跑也会被 React Query 的请求去重合并成一次。

## 环境变量

`apps/api/.env.example` 复制为 `apps/api/.env`，后端启动时通过 `@nestjs/config` 自动加载：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3001` | API 端口 |
| `WEB_ORIGIN` | `http://localhost:3000` | CORS 允许的前端地址 |
| `APP_ENV` | `development` | 业务环境标识（development/staging/production）；`production` 时登录 Cookie 加 `Secure` |
| `JWT_SECRET` | `dev-secret-change-me` | JWT 签名密钥 |
| `DATABASE_URL` | `file:./dev.db` | SQLite 文件路径（相对 `apps/api`） |

前端环境变量：`NEXT_PUBLIC_API_URL` 改接口地址；`NEXT_PUBLIC_APP_ENV`（默认 `development`）用于仪表盘"运行环境"展示。

> `NODE_ENV` 不要手工 export（`next dev/build/start`、Jest、Vitest 会自动切换），全局设置会导致 `next build` 失败；区分部署环境请用 `APP_ENV` / 各自的配置变量。

## 测试

- 后端 `apps/api/test/app.e2e-spec.ts`（135 条）：Jest + Supertest + `@nestjs/testing`，真起 Nest 应用测接口契约与业务规则（认证 Cookie、分页/搜索/筛选、PATCH、admin 保护、角色权限 403、统一错误体、统计、操作审计、库存管理等）。
  - `test/global-setup.js` 每次先用 Prisma 迁移 + seed 重建独立测试库 `apps/api/dev.test.db`；`test/setup-env.js` 在任何模块加载前把 `DATABASE_URL` 指向它，`@nestjs/config` 不会覆盖已存在的环境变量，因此不会碰 `dev.db`。
  - 个人中心回归用例：三角色只能改本人资料、姓名边界、原密码校验与改密事务回滚/竞态、只查询本人的有效会话、退出其他会话保留当前、撤销发生数据库异常时状态不变且可重试、无登录与外部 Origin 拦截。
  - 操作审计回归用例：401/403 与 `audit:read` 权限声明、用户增改删与个人中心操作留痕及字段前后值、无变化或失败操作不留痕、审计写入失败时业务与会话整体回滚（含本人资料修改）、分页倒序与动作/操作者/对象类型筛选、非法参数合并提示、数据库与响应不泄露密码/哈希/令牌、OpenAPI 契约（不含密码字段）。
  - 库存管理回归用例：401/403 与读/写权限点；商品/仓库 CRUD、首尾空白 trim、唯一键冲突（含并发创建）与被单据/库存引用禁删；草稿校验（空明细、重复商品、数量上下限、停用主数据）与草稿不改库存；入库/出库库存与流水同事务、多行明细任一不足整单回滚、入库超上限回滚；并发完成同一单、完成与取消并发、并发出库防负库存；审计写入失败回滚；库存/单据/流水分页与按商品/仓库/类型/状态筛选、非法参数 400 与 OpenAPI 契约。
  - 新增会话/权限/契约用例：轮换、重放撤销、并发刷新、过期/登出/改密/删除失效、实时角色权限、Origin 拦截、OpenAPI 响应、可选字段拒绝 null，以及登录改密竞争与刷新失败回滚。事务回滚测试会刻意触发数据库错误并产生 `unhandled exception` 日志，只要对应测试通过即为预期；不需要修改产品日志来隐藏它。
  - Nest 12 的包是 ESM，Node 24 下需 `NODE_OPTIONS=--experimental-vm-modules` 让 Jest 支持 `require(esm)`，已写进 `apps/api` 的 `test` 脚本。
  - 分页与角色筛选属性测试：`fast-check` 每项执行 100 组输入（含固定边界案例），生成 0～130 个用户、合法页码与 `pageSize`（1～100）及角色组合；校验精确结果、顺序、筛选总数和密码哈希不泄露，覆盖空结果、尾页、超出末页与 100 条上限。每次生成/缩减前重置专用测试用户，种子账号不受影响。已纳入原有 Jest 与 `pnpm verify`，不需要单独的属性测试框架入口。
  - 单独运行属性测试：`pnpm --filter api test --testNamePattern=属性测试 --showSeed`。失败时 fast-check 会输出 seed、path 和缩减后的反例；测试使用 `jest.getSeed()`，可用 `pnpm --filter api test --testNamePattern=属性测试 --seed=<失败日志中的seed> --showSeed` 重放相同输入序列。
- 前端 `apps/web/**/*.test.{ts,tsx}`（73 条）：Vitest + jsdom + Testing Library。
  - `lib/api.test.ts`：Cookie/no-store、204、ApiError、自动刷新与单飞、迟到 401、失败停止、403/鉴权动作不刷新和刷新网络错误
  - `proxy.test.ts`：无 Cookie 跳登录（含操作审计与库存管理），仅 access 或 refresh Cookie 时允许 API 完成最终校验
  - `lib/queries.test.ts`：`usersQueryPath`、`auditLogsQueryPath` 与库存商品/仓库/库存/单据/流水查询路径的分页/筛选参数拼接与编码
  - `lib/audit.test.ts`：审计变更格式化——姓名/角色前后值、新增与删除单侧快照、密码只显示已变更、库存启用状态/单据类型与状态翻译、未知字段兜底
  - `lib/inventory.test.ts`：单据类型/状态标签、单据明细摘要与流水正负号展示
  - `lib/schemas.test.ts`：Zod 表单规则与中文提示（含商品/仓库/单据明细校验）
  - `app/login/page.test.tsx`：空提交显示校验提示、提交成功带 Cookie 调登录并跳转
  - `app/(admin)/audit/page.test.tsx`：管理员看到操作者/动作/对象/格式化变更、无 `audit:read` 时显示无权提示且不请求、错误刷新、操作者搜索防抖、切换分页后选择动作筛选回到第一页
  - `app/(admin)/inventory/page.test.tsx`：无 `inventory:read` 显示无权；管理员看到管理入口；只读角色看到提示且不显示新增/编辑/删除；库存单据标签页展示格式化明细与状态
  - `app/(admin)/profile/page.test.tsx`：本人资料保存成功与失败、字段校验、错误原密码保留登录、成功改密跳登录、退出其他会话的确认/取消/失败重试、超过 5 条会话时翻页、会话错误刷新入口。jsdom 不执行 CSS 动画，用例显式模拟退场事件，并按包含残留 loading 图标的实际可访问名称定位确认按钮，不增加超时或跳过断言。
- 共享包 `packages/shared` 在 dev/lint/test 前会自动 `tsc` 构建出 `dist`（根脚本与各包 `predev`/`pretest` 已处理）；改完共享类型记得跑 `pnpm --filter @admin-lab/shared build`。
- 浏览器 E2E `e2e/admin-lab.spec.ts`（10 条）：`@playwright/test`，真 Chromium 走完整链路（浏览器 → Next → API → SQLite）。
  - `pnpm e2e` 流程：构建 shared/api/web（前端带 `NEXT_PUBLIC_API_URL=http://localhost:3101`）→ `e2e/prepare-db.mjs` 重建并 seed 独立测试库 `apps/api/dev.e2e.db` → Playwright 按 `playwright.config.ts` 的 `webServer` 自动拉起 API(3101, `node apps/api/dist/main.js`) 和 Web(3100, `next start`) → 跑用例 → 自动关闭。
  - 用 3100/3101 是为了不和本地正在跑的 `pnpm dev`（3000/3001 + `dev.db`）冲突；`dev.e2e.db` 已 gitignore。
  - 用例：未登录重定向（仪表盘/用户/审计/库存）、密码错误提示、admin CRUD、操作审计（记录新增、界面编辑后缓存自动失效出现修改记录、页面不展示密码、按动作与操作者组合筛选）、库存管理闭环（商品/仓库建档、入库/出库完成、超卖拦截与草稿取消、库存与流水联动；每次运行使用唯一 SKU/编码，可重复执行）、editor 只读且无审计入口（直接访问显示无权）/库存只读、个人中心改资料与改密（含改名后用户列表同步）、双浏览器退出其他会话、access Cookie 缺失时刷新并轮换、退出清两个 Cookie 后不可再访问。
  - 首次使用需 `pnpm exec playwright install chromium` 下载浏览器；失败截图/trace 在 `test-results/`（已 gitignore）。
  - 注意：`pnpm e2e` 会以 3101 的 API 地址重新构建 `apps/web/.next`（`next dev` 用 `.next/dev` 不受影响；若之后要默认端口跑 `next start`，先重新 `pnpm build`）；e2e 中的 `nest build` 会清空 `apps/api/dist`，正在跑的 `dev:api` watcher 可能需要重启。
  - 环境标识：`NODE_ENV` 交给 Next 自己管理，不在 shell 全局 export；业务环境用 `APP_ENV`（后端判断 Cookie 是否 Secure）与 `NEXT_PUBLIC_APP_ENV`（仪表盘显示）。Playwright 的 API webServer 显式传 `APP_ENV=development`，保证 http 下 Cookie 不带 Secure。
  - **headed 与 `pnpm e2e` 的区别**：两者跑的是同一套构建、同一测试库、同一批用例，唯一区别是浏览器是否显示——`pnpm e2e` 用 headless Chromium（无窗口、约 25s）；`pnpm e2e:headed` 弹出真实窗口（能看到自动操作，约 25~30s），适合本地演示/排错。注意不带 `e2e:prepare` 的 `pnpm exec playwright test --headed` 只是复用上次构建产物和测试库（数据不重置），推荐用 `pnpm e2e:headed`。
  - 失败时会自动留截图/`trace.zip` 到 `test-results/`；回放：`pnpm exec playwright show-trace test-results/<目录>/trace.zip`。想看每次用例的 trace 可临时把 `playwright.config.ts` 的 `trace` 改为 `'on'`。
  - 稳定度自检：`pnpm exec playwright test --repeat-each=3`（需先跑过一次 `pnpm e2e` 准备好产物与库）。
  - 常见问题：① `next build` 报 `non-standard NODE_ENV` → shell / IDE 进程里残留了 `NODE_ENV=development`。`~/.zshenv`（所有 zsh 都读，包括 IDE 任务运行器的 `zsh -l -c`）与 `~/.zshrc` 已加 `unset NODE_ENV` 兜底；已经开着的旧终端仍需手动 `unset NODE_ENV` 或新开，彻底干净可重启 IDE（IDE 进程自身的环境由启动时决定）；② 退出登录用例偶发 `net::ERR_ABORTED` → 客户端 `router.replace` 还没收尾就立刻 `page.goto` 的竞态，用例已等登录页渲染后再跳；③ 跑完 `pnpm e2e` 后开发用的 API 挂了 → e2e 的 `nest build` 清空了 `dist`，重启 `pnpm dev`（或 `dev:api`）即可。

## AI 验证回路（跨工具）

统一维护一套规则和命令，不绑定特定 AI 工具：

- `AGENTS.md`：所有 AI 共用的验证规则。明确验收标准并补用例 → 改代码 → `pnpm verify` → 读失败证据 → 修复后重跑；最多三轮，仍失败或无法验证则报告给人。
- `scripts/verify.mjs`：确定性检查脚本，`pnpm verify` 调用它。按 git 改动范围选择检查，失败时打印输出末尾 80 行和证据位置；子进程移除继承的 `NODE_ENV`。脚本自身不调用 AI、不自动修复，终端运行不消耗模型 token。
- AI 工具：支持 `AGENTS.md` 时读取根规则；否则显式要求 AI「先读取根目录 AGENTS.md，按其中的验证回路完成修改并报告证据」。不维护工具专属入口，各工具的自动加载机制不同，不能保证所有 AI 都会自动读取或遵守。

```bash
pnpm verify --list             # 只看计划，不代表测试通过
pnpm verify                   # 验证当前未提交改动（含暂存与未跟踪文件）
pnpm verify --base=HEAD~1      # 验证最近一次提交及当前工作区改动
pnpm verify --all             # 不依赖改动范围，执行全部检查
```

代码已提交而工作区干净时，默认命令可能没有检查可执行；需指定正确基准或使用 `--all`。新功能没有被既有用例覆盖时，即使全部通过也不能证明它正确。

规则禁止靠放宽断言、跳过测试或增加等待/重试掩盖失败。修改测试、配置、验证脚本或 AI 规则时，脚本只打印提醒，不是硬性门禁；AI 必须单独解释原因。本方案不添加 CI 或 Git hook，也不保证 AI 一定遵守规则。

## 学习路线建议

已完成的能力：

- 登录鉴权升级：refresh token 轮换、会话撤销、接口与角色字段权限点。
- 接口契约自动化：OpenAPI 文档、前端类型生成和契约漂移检查。
- 个人中心：修改本人姓名与密码、查看有效登录会话、退出其他会话。
- 操作审计：记录操作者、操作对象、时间与变更字段，管理员分页查询与筛选；业务写入与审计同事务，不记录密码、令牌或密码哈希。
- 库存管理最小闭环：商品/仓库主数据、入库/出库单据、库存余额与流水；出库条件扣减防超卖、整单事务一致性、写操作审计与读写权限分离。

学习路线（与仪表盘同步，标注已完成与待实现项）：

1. **数据库迁移到 PostgreSQL（下一步建议）**：用 Docker 跑库，调整 Prisma provider、连接配置与迁移，练习数据库环境与部署。
2. **个人中心（已完成）**：修改本人资料、验证原密码后改密并重新登录、查看登录会话并退出其他会话。
3. **操作审计（已完成）**：记录操作者、操作对象、时间与变更字段，管理员分页查询与筛选；业务写入与审计同事务，不记录密码、令牌或密码哈希。
4. **持续集成（暂缓）**：后续让 GitHub Actions 调用通用的 `pnpm verify`；先稳定本地验证闭环，不自动添加 CI 或 Git hook。

后续每完成一项，同步更新仪表盘与本节：将完成项保留在能力记录中，提出新的练习建议；是否实现新功能仍由用户选择。
