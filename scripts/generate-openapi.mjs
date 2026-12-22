#!/usr/bin/env node
// pnpm openapi:generate 更新契约；pnpm openapi:check 只比较，绝不覆盖生成物。
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import openapiTS, { astToString, COMMENT_HEADER } from 'openapi-typescript';

const root = fileURLToPath(new URL('../', import.meta.url));
const apiRoot = join(root, 'apps/api');
const args = process.argv.slice(2);
const check = args.includes('--check');
const env = { ...process.env, DATABASE_URL: 'file::memory:' };
// 不继承用户的构建模式；数据库隔离值在所有子进程加载 .env 前已存在。
delete env.NODE_ENV;
delete env.npm_config_loglevel;

function run(command, parameters, { cwd = root, capture = false } = {}) {
  const result = spawnSync(command, parameters, {
    cwd,
    env,
    shell: false,
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error([
      `${command} ${parameters.join(' ')} 失败（退出码 ${result.status}, 信号 ${result.signal ?? '无'}）`,
      result.stdout ?? '',
      result.stderr ?? '',
    ].join('\n'));
  }
  if (capture && result.stderr) process.stderr.write(result.stderr);
  return result.stdout;
}

async function main() {
  if (args.some((arg) => arg !== '--check') || args.length > 1) {
    throw new Error('用法：node scripts/generate-openapi.mjs [--check]');
  }

  // 两次构建均离线运行；Prisma generate 只生成客户端，不迁移或访问开发库。
  console.log('构建 shared/API 并离线生成 OpenAPI（不启动 API，不连接开发数据库）。');
  console.log('提示：nest build 会重写 apps/api/dist，可能需要重启正在运行的 pnpm dev:api。');
  run('pnpm', ['--filter', '@admin-lab/shared', 'build']);
  run('pnpm', ['--filter', 'api', 'build']);
  const document = JSON.parse(run(process.execPath, [join(apiRoot, 'dist/export-openapi.js')], {
    cwd: apiRoot,
    capture: true,
  }));
  const json = `${JSON.stringify(document, null, 2)}\n`;
  const types = COMMENT_HEADER + astToString(await openapiTS(document, {
    alphabetize: true,
    // DTO 有 default 不代表请求字段必填（例如创建用户的可选 role）。
    defaultNonNullable: false,
  }));
  const artifacts = [
    [join(apiRoot, 'openapi.json'), json],
    [join(root, 'apps/web/lib/generated/api.ts'), types],
  ];

  if (check) {
    const drift = [];
    for (const [path, content] of artifacts) {
      let existing;
      try {
        existing = await readFile(path, 'utf8');
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      if (existing !== content) drift.push(path);
    }
    if (drift.length) {
      throw new Error(`OpenAPI 契约漂移（未覆盖任何生成物）：\n${drift.join('\n')}\n请运行 pnpm openapi:generate，并审查生成物差异。`);
    }
    console.log('OpenAPI 契约检查通过：JSON 与前端类型均无漂移。');
    return;
  }

  // 两种内容都生成成功后再写文件，避免类型生成失败时只更新 JSON。
  for (const [path, content] of artifacts) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
    console.log(`已生成 ${path}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
