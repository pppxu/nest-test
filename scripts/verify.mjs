#!/usr/bin/env node
// 用法：pnpm verify [--all] [--list] [--base=<git ref>]
//   --all   忽略改动范围，跑全部检查
//   --list  只打印将要执行的检查，不执行
//   --base  与指定提交对比（默认 HEAD，即未提交的改动 + 未跟踪文件）
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));

const args = process.argv.slice(2);
const runAll = args.includes('--all');
const listOnly = args.includes('--list');
const base = args.find((a) => a.startsWith('--base='))?.slice('--base='.length) ?? 'HEAD';

// 由便宜到贵排列，首个失败即停
const CHECKS = {
  contract: { cmd: 'pnpm openapi:check', desc: '离线 OpenAPI 契约与前端生成类型漂移检查（只读生成物）' },
  lint: { cmd: 'pnpm lint', desc: '全部子包 TypeScript 检查' },
  'lint:e2e': { cmd: 'pnpm exec tsc -p tsconfig.json', desc: 'e2e 用例与 Playwright 配置类型检查' },
  'test:web': { cmd: 'pnpm --filter web test', desc: '前端 Vitest' },
  'test:api': { cmd: 'pnpm --filter api test', desc: '后端 Jest + Supertest' },
  e2e: { cmd: 'pnpm e2e', desc: 'Playwright 浏览器端到端' },
};
const ORDER = Object.keys(CHECKS);

// 改动路径 → 需要的检查；未命中任何规则的路径按「全部」处理
const RULES = [
  [/\.md$|^docs\/.+\.svg$|^\.gitignore$/, []],
  [/^packages\/shared\//, ['contract', 'lint', 'test:web', 'test:api', 'e2e']],
  [/^apps\/api\//, ['contract', 'lint', 'test:api', 'e2e']],
  [/^apps\/web\//, ['contract', 'lint', 'test:web', 'e2e']],
  [/^e2e\/|^playwright\.config\.ts$|^tsconfig\.json$/, ['contract', 'lint:e2e', 'e2e']],
];

// 评判改动的检查自身：被改动时必须向用户单独说明
const GUARD =
  /^apps\/api\/test\/|\.test\.tsx?$|^e2e\/|^playwright\.config\.ts$|jest\.config\.js$|vitest\.(config|setup)\.m?ts$|^scripts\/verify\.mjs$|^AGENTS\.md$/;

function gitList(gitArgs) {
  return execFileSync('git', gitArgs, { encoding: 'utf8' }).split('\0').filter(Boolean);
}

const changed = [
  ...new Set([
    ...gitList(['diff', '--name-only', '-z', base]),
    ...gitList(['ls-files', '--others', '--exclude-standard', '-z']),
  ]),
];

const selected = new Set();
if (runAll) {
  ORDER.forEach((name) => selected.add(name));
} else {
  for (const file of changed) {
    const rule = RULES.find(([pattern]) => pattern.test(file));
    (rule ? rule[1] : ORDER).forEach((name) => selected.add(name));
  }
}
const plan = ORDER.filter((name) => selected.has(name));

console.log(`改动文件（对比 ${base}）：${changed.length} 个`);
changed.slice(0, 30).forEach((file) => console.log(`  ${file}`));
if (changed.length > 30) console.log(`  …其余 ${changed.length - 30} 个省略`);

const guards = changed.filter((file) => GUARD.test(file));
if (guards.length) {
  console.log('\n注意：本次改动包含检查自身，通过结果不能单独作为证据，需向用户说明改动原因：');
  guards.forEach((file) => console.log(`  ${file}`));
}

if (!plan.length) {
  console.log('\n没有需要验证的代码改动（仅文档/配置说明）。');
  process.exit(0);
}
console.log(`\n计划：${plan.join(' → ')}`);
if (listOnly) process.exit(0);

// 继承到的 NODE_ENV 会让 next build 失败；交给 Next / Jest / Vitest 自己设置
const env = { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' };
delete env.NODE_ENV;
// pnpm -s 会把静默级别传给子进程，导致失败时没有任何输出
delete env.npm_config_loglevel;

async function devApiUp() {
  try {
    return (await fetch('http://localhost:3001/health', { signal: AbortSignal.timeout(1500) })).ok;
  } catch {
    return false;
  }
}

for (const name of plan) {
  const { cmd, desc } = CHECKS[name];
  const rebuildsApi = name === 'contract' || name === 'e2e';
  const devApiBefore = rebuildsApi && (await devApiUp());
  const started = Date.now();
  const result = spawnSync(`${cmd} 2>&1`, { shell: true, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const seconds = ((Date.now() - started) / 1000).toFixed(1);

  if (devApiBefore && !(await devApiUp())) {
    console.log(`提示：${name} 的 nest build 清空了 apps/api/dist，开发用 API(3001) 已停止，需重启 pnpm dev:api。`);
  }

  if (result.status === 0) {
    console.log(`PASS  ${name}  (${seconds}s)  ${desc}`);
    continue;
  }

  const tail = (result.stdout ?? '').trimEnd().split('\n').slice(-80).join('\n');
  console.log(`FAIL  ${name}  (${seconds}s)  ${cmd}`);
  console.log('---------- 输出末尾 80 行 ----------');
  console.log(tail);
  console.log('------------------------------------');
  if (name === 'e2e') {
    console.log('证据：test-results/<用例目录>/ 下的 error-context.md、截图 png、trace.zip');
  }
  const skipped = plan.slice(plan.indexOf(name) + 1);
  if (skipped.length) console.log(`未执行：${skipped.join('、')}`);
  process.exit(1);
}

console.log(`\n全部通过：${plan.join('、')}`);
