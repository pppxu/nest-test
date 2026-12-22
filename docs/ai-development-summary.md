# Admin Lab 开发复盘：AI 协作如何跑通需求与验证闭环

> 这是一份基于仓库代码、Git 提交和实际验证结果整理的案例总结，适合团队分享、项目介绍或作为 AI 辅助开发的流程参考。
>
> 最近一次代码修改后的完整回归：**2026-12-22 · `pnpm verify --all` 六项检查全部通过**（后端 Jest 110 条、前端 Vitest 48 条、Playwright E2E 8 条）。纯文档改动（Markdown 与 `docs/` 下 SVG 图示）按规则不触发自动测试；本次同步修改了 `scripts/verify.mjs` 与 `AGENTS.md`，因此已执行完整回归。

![Admin Lab 本次交付概览](assets/ai-delivery-overview.svg)

## 1. 这次交付解决了什么

项目是一个 pnpm workspace 全栈后台：Next.js 16（App Router）+ NestJS 12 + Prisma 7 / SQLite，使用 Ant Design v6、React Query、React Hook Form + Zod。

本轮围绕“让一个练手项目具备可验证的工程闭环”完成了四组工作：

| 工作流 | 目标 | 主要结果 | 关键落点 |
| --- | --- | --- | --- |
| 登录鉴权升级（路线 02） | 从单一 JWT 升级为可撤销会话与细粒度权限 | Access 15 分钟 + 随机 Refresh 7 天、双 HttpOnly Cookie、会话与刷新令牌表、轮换与重放撤销、接口级权限点、Origin 防护 | [auth.service.ts](../apps/api/src/auth/auth.service.ts)、[schema.prisma](../apps/api/prisma/schema.prisma) |
| 接口契约自动化（路线 03） | 减少手写前后端契约 | Nest Swagger `/docs` 与 `/docs-json`、离线导出 `openapi.json`、生成前端 TypeScript 类型、只读契约漂移检查纳入 verify | [openapi.ts](../apps/api/src/openapi.ts)、[generate-openapi.mjs](../scripts/generate-openapi.mjs) |
| 个人中心 `/profile` | 支持本人资料、改密与会话管理 | 修改姓名、验证原密码后改密并强制重新登录、查看有效会话、退出其他会话并保留当前会话 | [profile/page.tsx](<../apps/web/app/(admin)/profile/page.tsx>)、[auth.controller.ts](../apps/api/src/auth/auth.controller.ts) |
| 统一验证回路与测试 | 让 AI 和人按同一套确定性流程验证 | `AGENTS.md` 9 步闭环、`scripts/verify.mjs` 六道闸门、分层自动化测试、属性测试、审查与回归修复 | [AGENTS.md](../AGENTS.md)、[verify.mjs](../scripts/verify.mjs) |

### 阶段与提交对照

| 阶段 | 代表提交 | 产出 |
| --- | --- | --- |
| 基础鉴权与端到端基线 | `8785c5b`、`d7ab462` 等 | HttpOnly Cookie 登录、Playwright E2E 框架与用户流程用例 |
| 统一验证规则与脚本 | `264e2ac` | 根目录 `AGENTS.md`、`scripts/verify.mjs`、`pnpm verify` |
| 属性测试 | `deba746` | fast-check 分页与角色筛选属性测试，纳入 Jest |
| 鉴权升级 + 契约自动化 | `7b68cf2` | 会话/刷新令牌、权限点、OpenAPI 导出与前端类型生成 |
| 个人中心 | `8f8f2f3` | 资料与密码修改、会话列表/退出其他会话、前后端与 E2E 测试 |
| 回归用例补齐 | `086f24f` | 退出其他会话撤销异常测试、前端重试/分页测试、E2E 缓存刷新验证 |

## 2. 各个需求里，我具体做了什么

### 2.1 登录鉴权升级（路线 02）

**需求背景**：原来的单个 JWT 无法单独撤销会话，角色也只存在于令牌里，权限控制和刷新续期都不够贴近真实后台。

**我做的事**：

- **数据模型与迁移**：新增 `AuthSession` 与 `RefreshToken` 表，采用增量迁移，不重置用户数据；数据库只保存 refresh token 的 SHA-256 哈希，不保存明文凭据。
- **登录与刷新**：
  - Access JWT 有效期 15 分钟，JWT 只携带 `sub` 与 `sessionId`；Refresh 是随机 opaque token，会话绝对有效期 7 天。
  - 两个 Cookie 均为 `HttpOnly`、`SameSite=Lax`、`Path=/`，`APP_ENV=production` 时才加 `Secure`；响应体不返回令牌。
  - 每次刷新先条件消费旧 token，再签发新 token；已消费 token 被重放时撤销整段会话。
- **服务端会话校验**：`JwtAuthGuard` 验签后查询数据库中的有效会话、用户与角色，实时计算权限点；角色修改后下一次请求立即生效，不信任 JWT 中的旧角色。
- **接口级权限点**：定义 `users:read`、`users:stats`、`users:create`、`users:update`、`users:delete`、`users:role:update`；admin 拥有全部权限，editor/viewer 保持只读；提交角色字段或创建非 viewer 角色额外要求 `users:role:update`。
- **防护与并发**：
  - 增加全局 `OriginGuard`，浏览器非安全方法的 Origin 必须是配置的前端或 API 自身地址。
  - 登录、刷新、改密与退出其他会话使用事务内的条件写处理竞争，避免并发请求绕过状态校验。
  - 登出幂等；改密撤销本人全部会话；删除用户级联删除会话。
- **前端会话恢复**：`apiFetch` 在 401 时单飞刷新并重试一次；新旧请求通过 `refreshGeneration`、`authEpoch` 隔离，避免迟到 401 反复轮换或跨身份重试；`proxy.ts` 只检查 Cookie 存在性，最终由 API 校验会话。
- **错误与响应约定**：保留统一错误体 `{ code, message, statusCode }`，新增 `CURRENT_PASSWORD_INVALID`、`REFRESH_TOKEN_INVALID` 等业务码；成功仍用 HTTP 状态码表意。

**关键文件**：[auth.service.ts](../apps/api/src/auth/auth.service.ts)、[jwt-auth.guard.ts](../apps/api/src/auth/jwt-auth.guard.ts)、[permissions.guard.ts](../apps/api/src/auth/permissions.guard.ts)、[origin.guard.ts](../apps/api/src/auth/origin.guard.ts)、[packages/shared/src/index.ts](../packages/shared/src/index.ts)、[apps/web/lib/api.ts](../apps/web/lib/api.ts)。

### 2.2 OpenAPI 契约自动化（路线 03）

**需求背景**：前后端手写接口类型容易漂移，改接口时也缺少可检查的文档来源。

**我做的事**：

- 公开响应模型集中到 [contracts/api.dto.ts](../apps/api/src/contracts/api.dto.ts)，输入 DTO 保留在各自模块（如 `auth/*.dto.ts`、`users/dto/*.dto.ts`），通过 `@nestjs/swagger` 装饰器描述接口和字段；API 启动后提供 `/docs`（Swagger UI）和 `/docs-json`。
- 增加离线导出：[export-openapi.ts](../apps/api/src/export-openapi.ts) 用内存 SQLite 导入应用并输出文档，不启动服务、不连接开发数据库；[openapi.ts](../apps/api/src/openapi.ts) 统一描述标签、Cookie/Bearer 安全方案与额外模型。
- [generate-openapi.mjs](../scripts/generate-openapi.mjs) 构建 shared/API 后，生成两个受控产物：
  - [apps/api/openapi.json](../apps/api/openapi.json)
  - [apps/web/lib/generated/api.ts](../apps/web/lib/generated/api.ts)
- 前端类型改为从生成文件的 `components` / `operations` 推导；共享包只保留领域常量和错误码，不再手写接口契约。
- 增加 `pnpm openapi:check`：重新生成并比对，但**绝不覆盖**文件；发现漂移返回非零。它作为 `pnpm verify` 的第一道 `contract` 闸门。
- 规则明确：修改接口后执行 `pnpm openapi:generate`，审查并保留生成物差异，不手改生成文件。生成类型不是运行时校验器，实际响应仍由 Jest 与 Playwright 验证。

### 2.3 个人中心 `/profile`

**需求背景**：登录用户需要能管理自己的资料、密码与登录会话，同时不能借个人中心越权操作他人。

**我做的事**：

- **后端接口**：
  - `PATCH /auth/profile`：只允许改本人姓名（DTO 去首尾空白、1～30 字符），忽略请求中的 `id`、`username`、`role`。
  - `POST /auth/password`：校验原密码；错误时返回 400 `CURRENT_PASSWORD_INVALID` 且不清 Cookie；成功后密码更新与撤销本人全部会话同事务提交，控制器再清两个 Cookie。
  - `GET /auth/sessions`：只返回本人未撤销、未过期会话的 `id`、`createdAt`、`expiresAt`、`current`，按登录时间倒序，不暴露 token、哈希、IP 或设备信息。
  - `DELETE /auth/sessions/others`：根据 `request.user` 定位当前会话，保留当前并撤销其他会话；只有当前会话时幂等成功。
- **前端页面**：[profile/page.tsx](<../apps/web/app/(admin)/profile/page.tsx>) 提供三块卡片——本人资料、修改密码、登录会话表。保存资料后更新顶部信息并失效用户列表缓存；改密成功后清空 Query 缓存并回 `/login`；退出其他会话有二次确认和失败重试；会话表每页 5 条，超过 5 条可翻页，避免漏掉其他会话。
- **并发与身份边界加固**：
  - `refreshPromise`：同一页面并发 401 共享一次刷新；`refreshGeneration` 防止晚到的旧 401 再次轮换。
  - `authEpoch`：登录/登出切换身份时旧请求不再重试；改密**仅在成功后**推进身份边界，原密码错误不破坏当前页面与输入。
  - `passwordChangePromise`：改密等待已发起的刷新落定，并串行化后续刷新/登录/登出/401 路径，防止改密成功后迟到的 `Set-Cookie` 写回旧会话。

**测试覆盖**：后端覆盖三角色本人改名、姓名边界、原密码错误保留登录、合法改密撤销全部本人会话且不影响他人、改密异常回滚、并发改密/登录竞争、会话隔离/排序/敏感字段检查、退出其他会话与异常状态不变可重试；前端覆盖保存失败、字段校验、改密失败/成功、Popconfirm 确认/取消/失败重试、分页、会话加载失败；E2E 覆盖改资料后用户列表同步、错误原密码不退出、正确改密后旧密码失败新密码成功、双浏览器退出其他会话。

### 2.4 统一验证回路与测试体系

**需求背景**：验证流程不能依赖某个 AI 编辑器专属的 Skill，换工具或换人后也应能复现。

**我做的事**：

- 删除工具专属验证入口，统一保留根目录 [AGENTS.md](../AGENTS.md) 与确定性脚本 [scripts/verify.mjs](../scripts/verify.mjs)；`AGENTS.md` 定义完整 9 步闭环，任何 AI 或开发者都可按它执行。
- `scripts/verify.mjs` 只负责检查与退出码，不调用 AI、不自动修复；自动按 git 改动选择检查，由便宜到贵执行，首个失败即停；子进程移除继承的 `NODE_ENV`；校验测试/规则/脚本自身被改动并打印提醒。
- 建立分层测试：
  - 后端 [app.e2e-spec.ts](../apps/api/test/app.e2e-spec.ts)：Jest + Supertest + `@nestjs/testing`，真起 Nest 应用验证接口、权限、Cookie、事务与错误体，共 **110 条**；
  - 前端 `apps/web/**/*.test.{ts,tsx}`：Vitest + jsdom + Testing Library，共 **48 条**；
  - 浏览器 [admin-lab.spec.ts](../e2e/admin-lab.spec.ts)：Playwright + 真 Chromium 走完整链路，共 **8 条**。
- 为分页与角色筛选补充 fast-check 属性测试：每次生成 0～130 个用户、合法页码/页大小与角色组合，校验精确结果、顺序、筛选总数与密码哈希不泄露；测试支持用失败日志中的 seed 重放反例，并已纳入原 Jest 命令。
- 运行环境隔离：Jest 用 `apps/api/dev.test.db`，Playwright 用 `apps/api/dev.e2e.db` 与 3100/3101 端口，不会读写开发库 `dev.db` 或占用 3000/3001；但 `contract` / `e2e` 的 `nest build` 会清空 `apps/api/dist`，可能打断 3001 的开发 API（见第 6 节）。

## 3. 验证回路怎么运转

![AI 验证回路：9 步闭环](assets/ai-verify-loop.svg)

### 9 步闭环

1. **明确验收标准**：修改前写清目标行为、边界情况与可能受影响的已有功能；不把“现有测试通过”当作新需求已验证。
2. **补未被覆盖的用例**：接口/业务/权限进 Jest，纯函数/表单/组件进 Vitest，完整用户流程进 Playwright。
3. **实现功能**：最小改动完成需求；修改接口后运行 `pnpm openapi:generate` 同步契约生成物。
4. **执行 `pnpm verify`**：按 git 改动选择检查，从便宜到贵执行，首个失败即停。
5. **证据驱动修复**：先读失败输出；Playwright 额外看 `test-results/` 下的 `error-context.md`、截图与 `trace.zip`。修复后重跑，**最多三轮**；第三轮仍失败就停止并报告证据、已尝试修复与待决策问题。
6. **代码审查**：检查通过后审查需求覆盖、正确性、安全权限、边界情况，以及测试是否真能拦住错误；属性测试还要看数据隔离、生成范围与失败可复现性。
7. **核实并处理审查意见**：确认缺陷才修复；不盲改、不做无关重构、不降低测试要求；不采纳的意见说明依据与影响。
8. **修改后重新 verify**：只要改了代码、测试或配置就重新跑；不能用审查前的通过结果证明修改后的版本正确。
9. **交付最终报告**：列出实际执行的检查、新行为验证证据、审查意见处理结果、未执行的检查与未覆盖行为；UI 变更需启动开发服务并实际使用界面，覆盖正常路径与边界，用户明确自行验证时按其要求执行并说明缺口。

### 六道检查闸门

![pnpm verify 六道检查闸门](assets/verify-pipeline.svg)

| 顺序 | 检查 | 命令 | 验证内容 | 最近一次结果 |
| --- | --- | --- | --- | --- |
| 1 | `contract` | `pnpm openapi:check` | 离线比对 OpenAPI JSON 与前端类型是否漂移，只读不覆盖 | PASS |
| 2 | `lint` | `pnpm lint` | shared 构建 + 全部子包 TypeScript 检查 | PASS |
| 3 | `lint:e2e` | `pnpm exec tsc -p tsconfig.json` | E2E 用例与 Playwright 配置类型 | PASS |
| 4 | `test:web` | `pnpm --filter web test` | Vitest + jsdom + Testing Library，48 条 | PASS |
| 5 | `test:api` | `pnpm --filter api test` | Jest + Supertest + 独立 `dev.test.db`，110 条 | PASS |
| 6 | `e2e` | `pnpm e2e` | Chromium → Next 3100 → API 3101 → `dev.e2e.db`，8 条 | PASS |

常用命令：

```bash
pnpm verify --list             # 只打印计划，不代表测试通过
pnpm verify                   # 比较 HEAD 与当前工作区（含暂存、未跟踪文件）
pnpm verify --base=HEAD~1      # 与指定提交比较
pnpm verify --all             # 不依赖改动范围，执行全部检查
```

### 脚本和 AI 各做什么

- **`pnpm verify` 负责确定性部分**：检测改动、选择检查、执行命令、打印失败证据并返回退出码。终端运行它本身不消耗模型 token。
- **AI 负责判断和修复部分**：读取 `AGENTS.md`，明确验收标准、补测试、实现代码、根据失败证据定位根因、审查差异并处理意见；这些思考和代码生成过程才会消耗模型 token。
- **跨工具复用**：规则不绑定 Qoder、Claude Code 或其他编辑器；支持 `AGENTS.md` 的工具可读取根规则，但不能保证所有工具都会自动加载或遵守，其他工具可显式要求“先读根目录 AGENTS.md 再执行”。当前**没有**自动添加 CI 或 Git hook，后续需要时可直接调用同一个 `pnpm verify`。

## 4. 验证回路真正拦住了什么

自动化测试和独立审查不是形式，以下问题都是通过“实现 → 检查失败/审查发现 → 修复 → 回归”发现的：

| 问题 | 根因 | 修复 | 回归保护 |
| --- | --- | --- | --- |
| 改密与登录并发时可能建出新会话 | 登录先校验旧密码再建会话，期间改密撤销了全部会话，新会话却仍被创建 | 登录事务里先用条件 `updateMany` 锁定并确认 `passwordHash` 未变，再创建会话 | Jest 在登录读取用户后触发改密，断言旧密码登录被拒绝且没有新会话 |
| Refresh 临时数据库故障也清掉 Cookie | 控制器对刷新异常一刀切清 Cookie | 仅 `REFRESH_TOKEN_INVALID` 清 Cookie，临时 500 保留会话 | Jest 用触发器制造数据库异常，断言 500 且无 `Set-Cookie`；测试日志里的预期异常不影响通过 |
| 改密输错原密码后页面输入丢失 | 改密请求提前推进身份边界，导致旧 profile 响应被误判为过期 | 仅在改密**成功**后推进 `authEpoch`，失败保留当前登录状态 | Vitest 验证 400 时有效 profile 请求不被取消、页面不跳转 |
| 改密成功后晚到的刷新又写回旧 Cookie | 改密只等待已有刷新，之后新发起的刷新仍可能落盘 | 新增 `passwordChangePromise` 屏障，改密等待刷新落定，并串行化后续刷新/登录/登出/401 路径 | Vitest 验证改密等待并发刷新落定、改密期间 401 不发起刷新且成功后旧请求不再重试 |
| 退出登录 E2E 偶发 `net::ERR_ABORTED` | 客户端 `router.replace` 未完成就立即 `page.goto`，请求被浏览器中断 | 等登录页按钮真正可见后再 `goto`，不使用固定 sleep 或放大超时 | Playwright 退出登录用例稳定通过 |
| Antd 在真实浏览器与 jsdom 中的交互细节 | 两字中文按钮自动插空格、受控输入叠加默认值；jsdom 不执行退场动画、残留 loading 图标改变按钮可访问名称 | E2E 用 `fillField` 全选清空再逐字输入；jsdom 显式模拟退场事件并用正则匹配实际可访问名称 | 不增加 `.skip`、不删断言、不用 `fireEvent.click` 绕过真实交互 |
| 审查发现测试表述过强/存在绕过 | 撤销异常测试标题声称“整体回滚”，触发器按用户拦截过宽；前端重试用例有条件跳过和 DOM 点击 | 用例改名为“状态不变且可重试”，触发器收紧到指定其他会话；前端删除条件跳过，复用可访问点击辅助函数 | 重新执行 `pnpm --filter web test`、后端目标用例与 `pnpm verify --all`，全部通过 |

还有一条重要原则：**修改测试、规则或验证脚本时，`pnpm verify` 只打印提醒，不是硬性门禁**。最终报告会单独说明这些改动原因，不能以修改后的检查通过作为唯一证据。

## 5. 最终状态与证据

最近一次代码修改后的完整回归结果：

- `contract`：PASS
- `lint`：PASS
- `lint:e2e`：PASS
- `test:web`：PASS，48 条
- `test:api`：PASS，110 条（含分页/角色筛选属性测试）
- `e2e`：PASS，8 条
- `git diff --check`：无空白错误

E2E 覆盖的完整用户流程：

1. 未登录访问后台重定向到登录页
2. 密码错误停留登录页并显示后端错误
3. 管理员登录后新增、编辑、删除用户
4. editor 只读，看不到写操作入口
5. 个人中心改资料、改密（错误原密码不退出、正确后需重新登录）
6. 个人中心退出其他会话，当前会话保留，另一浏览器回到登录页
7. Access Cookie 缺失时用 Refresh Cookie 恢复会话并轮换令牌
8. 退出登录清除两个 Cookie，且不能直接访问后台

## 6. 如何复现与继续维护

### 本地运行

首次启动按 [README 快速开始](../README.md#快速开始)：安装依赖、复制 `apps/api/.env.example`、应用迁移与种子数据后运行 `pnpm dev`。验证可直接执行：

```bash
pnpm verify --all
```

只回归单个层次：

```bash
pnpm openapi:check
pnpm --filter web test
pnpm --filter api test
pnpm e2e
```

注意：`pnpm e2e` 会用 3101 的接口地址重建 `apps/web/.next`，且 `nest build` 会清空 `apps/api/dist`，可能打断正在运行的 `pnpm dev:api`；需要按 README 说明重启或重新构建。不要把 `NODE_ENV` 写死到 shell 或代码里，业务环境使用 `APP_ENV` / `NEXT_PUBLIC_APP_ENV`。

### 关键文件地图

| 文件 | 作用 |
| --- | --- |
| [AGENTS.md](../AGENTS.md) | AI 与开发者共用的 9 步验证闭环、改动范围规则、环境约束 |
| [scripts/verify.mjs](../scripts/verify.mjs) | 确定性验证入口：选检查、排序、失败摘要与退出码 |
| [scripts/generate-openapi.mjs](../scripts/generate-openapi.mjs) | 离线生成 OpenAPI JSON 与前端类型，支持只读 `--check` |
| [apps/api/src/auth/auth.service.ts](../apps/api/src/auth/auth.service.ts) | 登录、刷新轮换/重放撤销、登出、资料、改密、会话管理 |
| [apps/api/src/auth/jwt-auth.guard.ts](../apps/api/src/auth/jwt-auth.guard.ts) | 校验 access token 与服务端有效会话，实时组装权限 |
| [apps/api/src/auth/permissions.guard.ts](../apps/api/src/auth/permissions.guard.ts) | 按 `@Permissions` 与字段级规则授权 |
| [apps/api/test/app.e2e-spec.ts](../apps/api/test/app.e2e-spec.ts) | 后端接口契约、权限、并发与属性测试 |
| [apps/web/lib/api.ts](../apps/web/lib/api.ts) | 前端请求封装、单飞刷新、身份边界与改密串行化 |
| [profile/page.tsx](<../apps/web/app/(admin)/profile/page.tsx>) | 个人中心页面 |
| [e2e/admin-lab.spec.ts](../e2e/admin-lab.spec.ts) | 浏览器端到端完整流程 |

## 7. 边界、未覆盖行为与后续建议

- **待产品决策的规则**：当前允许“新密码与原密码相同”，也接受仅由 6 个空格组成的新密码（只校验长度）。是否禁止需要明确产品规则后再改，并用测试固化。
- **严格重放保护的代价**：多个标签页同时刷新可能触发 refresh token 重放撤销而要求重新登录；当前单飞协调只覆盖同一页面，这是已记录的行为边界。
- **OpenAPI 的边界**：它提供契约文档和静态类型检查，不是运行时响应校验器；实际接口行为仍依赖 Jest 和 Playwright。
- **未专门覆盖的场景**：未单独做移动端视口与触屏交互测试；E2E 使用桌面 Chromium 无头模式，界面视觉细节如需验收仍应在真实浏览器中查看。
- **路线建议**：下一步可做操作审计（记录操作者、对象、时间与变更字段，不记录密码/令牌/哈希）；数据库迁移到 PostgreSQL 作为后续练习；持续集成暂缓，需要时让 CI 调用 `pnpm verify` 或 `pnpm verify --all` 即可复用现有规则。
- **流程约定**：不为了通过检查删除断言、加 `.skip`/`.only`/`test.fixme` 或用 sleep/重试掩盖竞态；不自动添加 CI、Git hook、提交或推送，除非明确要求。

---

**一句话总结**：这次交付不只加了功能，还把“明确验收 → 先补测试 → 实现 → 分层自动化 → 证据驱动修复 → 代码审查 → 重新回归 → 如实报告”固化成了任何人、任何 AI 工具都能执行的流程。
