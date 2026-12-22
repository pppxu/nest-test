# AI 开发与验证规则

在本仓库修改代码时遵循此规则，不依赖特定 AI 编辑器、模型或 Skill。已有子目录规则仍适用于对应目录。

## 验证回路

1. 修改前明确验收标准：目标行为、边界情况与可能受影响的已有功能。不要把“现有测试通过”当作新需求已被验证。
2. 为未被覆盖的行为补用例：接口契约、业务规则与权限放在 `apps/api/test/app.e2e-spec.ts`；纯函数、表单与组件放在 `apps/web/**/*.test.{ts,tsx}`；完整用户流程放在 `e2e/admin-lab.spec.ts`。
3. 实现后在仓库根目录执行 `pnpm verify`，不要只给用户一条未执行的命令。脚本按 git 改动选择检查，从便宜到贵执行，首个失败即停。
4. 失败时先读取证据再修复：类型检查、Jest、Vitest 看失败输出；Playwright 看 `test-results/<用例目录>/error-context.md` 和失败截图，必要时用 `pnpm exec playwright show-trace <trace.zip 路径>` 回放。先定位根因，再修改代码并重新执行验证。
5. 最多进行三轮“检查 → 分析 → 修复”。第三轮仍失败时停止，报告失败检查、证据、已尝试的修复与需要用户决定的问题。依赖、浏览器或端口阻塞也应如实报告，不能声称通过。
6. 通过后报告实际执行的检查、新行为的验证证据、未执行的检查及未覆盖的行为。UI 变更还需启动开发服务并实际使用界面，覆盖正常路径与边界情况；自动化脚本未覆盖的交互需另行验证。用户明确自行验证界面时按其要求执行并说明缺口。

## 命令与改动范围

- `pnpm verify --list`：只列计划，不执行；不能作为验证通过的证据。
- `pnpm verify --all`：运行全部检查，适用于改动范围不明确或需要全面回归。
- `pnpm verify --base=<ref>`：与指定提交比较，如 `HEAD~1`、`origin/main`。默认比较 HEAD 与当前工作区（包含暂存与未跟踪文件）；代码已提交时必须指定合适的基准或用 `--all`，避免空计划被误判为通过。

| 改动 | 默认检查 |
| --- | --- |
| `packages/shared/` | 类型检查、Vitest、Jest、Playwright |
| `apps/api/` | 类型检查、Jest、Playwright |
| `apps/web/` | 类型检查、Vitest、Playwright |
| `e2e/`、`playwright.config.ts`、根 `tsconfig.json` | E2E 类型检查、Playwright |
| 仅 Markdown、`.gitignore` | 无自动测试；仍需核对文档与实际实现 |
| 其他代码或根配置（含 `scripts/verify.mjs`） | 全部检查 |

确定性命令入口为 `scripts/verify.mjs`，它只执行检查和返回退出码，不会调用 AI 或自行修复。以上回路由当前 AI 会话执行。

## 检查自身的保护

- 不得为了消除失败而删除或放宽既有断言、加 `.skip` / `.only` / `test.fixme`，也不得增加仅测试可见的产品分支。
- 不得用 `sleep`、`waitForTimeout` 或调大重试、超时掩盖偶发失败；等待真实状态，修复竞态根因。
- 可以新增回归测试。需求确实改变旧行为时，先说明哪些既有断言需要调整及原因，得到用户同意后再改。
- 脚本检测到测试、配置、验证规则或验证脚本本身被修改时仅打印提醒，不是硬性拦截；最终报告需单独说明这些改动，不能以修改后的检查通过作为唯一证据。
- 用户发现漏检时，先补能复现问题的失败用例，再修复；流程类漏检修订此文件，统一维护规则。

## 环境约束

- 不手工 export 或硬编码 `NODE_ENV`；验证脚本在子进程中移除继承值，由 Next、Jest、Vitest 管理。业务环境使用 `APP_ENV` / `NEXT_PUBLIC_APP_ENV`。
- Playwright 使用 3100/3101 和独立库 `apps/api/dev.e2e.db`，Jest 使用 `apps/api/dev.test.db`，不得替换成开发库 `dev.db`。
- 端口占用时先检查所属进程，不擅自终止用户服务或改端口绕过。
- E2E 的 `nest build` 会清空 `apps/api/dist`，可能打断 `dev:api`；执行前告知副作用，发现开发 API 停止时提示重启。
- E2E 以 3101 的接口地址重建 `apps/web/.next`；之后默认端口运行 `next start` 前先 `pnpm build`。
- antd 两字中文按钮会插空格，选择器用 `/登\s*录/` 等正则；登录受控输入参考 E2E 中的 `fillField`，避免默认值叠加。
- 不自动添加 CI、Git hook、提交或推送；这些操作需用户另行要求。
