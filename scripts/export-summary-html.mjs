#!/usr/bin/env node
// 用法：pnpm docs:html
// 把 docs/ai-development-summary.md 导出为单文件 HTML：本地 SVG 图片与 webm 录像内嵌为 data URI，方便单独发送。
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const docsDir = join(root, 'docs');
const inputPath = join(docsDir, 'ai-development-summary.md');
const outputPath = join(docsDir, 'dist', 'ai-development-summary.html');

const MIME_BY_EXT = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
};

const mediaCache = new Map();

function dataUri(url) {
  if (mediaCache.has(url)) return mediaCache.get(url);
  const abs = resolve(docsDir, url);
  if (!existsSync(abs)) {
    throw new Error(`找不到 markdown 引用的本地资源：${url}（解析为 ${abs}）`);
  }
  const mime = MIME_BY_EXT[extname(abs).toLowerCase()] ?? 'application/octet-stream';
  const uri = `data:${mime};base64,${readFileSync(abs).toString('base64')}`;
  mediaCache.set(url, uri);
  return uri;
}

function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatLabel(text) {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

function renderLink(label, url) {
  const text = formatLabel(label);
  if (/^(https?:|mailto:|#)/.test(url)) {
    const target = url.startsWith('#') ? '' : ' target="_blank" rel="noreferrer"';
    return `<a href="${escapeHtml(url)}"${target}>${text}</a>`;
  }
  const abs = resolve(docsDir, url);
  if (!existsSync(abs)) {
    return `<span class="file-ref" title="仓库内文件（导出时未找到）：${escapeHtml(url)}">${text}</span>`;
  }
  if (['.webm', '.mp4'].includes(extname(abs).toLowerCase())) {
    // 非列表位置出现的视频链接：内嵌为 data URI 并提供下载，避免单文件 HTML 里出现失效相对链接
    return `<a href="${dataUri(url)}" download="${escapeHtml(abs.split('/').pop())}">${text}</a>`;
  }
  // 单文件 HTML 不含仓库目录结构，仓库内文档/源码链接改为带路径提示的文本，避免死链
  return `<span class="file-ref" title="仓库内文件：${escapeHtml(url)}">${text}</span>`;
}

function renderInline(raw) {
  const tokens = [];
  const stash = (html) => {
    const index = tokens.length;
    tokens.push(html);
    return `\u0000${index}\u0000`;
  };

  let text = raw;
  text = text.replace(/`([^`\n]+)`/g, (_, code) => stash(`<code>${escapeHtml(code)}</code>`));
  text = text.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, url) => stash(
    `<img class="doc-image" alt="${escapeHtml(alt)}" src="${dataUri(url)}">`,
  ));
  text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => stash(renderLink(label, url)));
  text = escapeHtml(text).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  return text.replace(/\u0000(\d+)\u0000/g, (_, index) => tokens[Number(index)]);
}

function splitTableRow(line) {
  let row = line.trim();
  if (row.startsWith('|')) row = row.slice(1);
  if (row.endsWith('|')) row = row.slice(0, -1);
  return row.split('|').map((cell) => cell.trim());
}

function isTableSeparator(line) {
  return /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(line) && /-/.test(line);
}

function isBlockStart(line) {
  return /^```/.test(line)
    || /^#{1,6}\s+/.test(line)
    || /^>\s?/.test(line)
    || /^\s*\|/.test(line)
    || /^(\s*)([-*]|\d+\.)\s+/.test(line)
    || /^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line);
}

function renderListItem(content, nested) {
  const video = content.match(/^\[([^\]]+)\]\(([^)\s]+\.(?:webm|mp4))\)$/);
  if (video) {
    const [, label, url] = video;
    return `<li class="video-item"><div class="video-title">${formatLabel(label)}</div>`
      + `<video controls preload="metadata" playsinline src="${dataUri(url)}"></video></li>`;
  }
  return `<li>${renderInline(content)}${nested}</li>`;
}

function parseList(lines, start, baseIndent, ordered) {
  let i = start;
  const tag = ordered ? 'ol' : 'ul';
  let html = `<${tag}>`;
  while (i < lines.length) {
    const match = lines[i].match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
    if (!match) break;
    const indent = match[1].length;
    const itemOrdered = /^\d+\./.test(match[2]);
    if (indent !== baseIndent || itemOrdered !== ordered) break;
    const content = match[3].trim();
    i++;
    let nested = '';
    while (i < lines.length) {
      const nestedMatch = lines[i].match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
      if (!nestedMatch) break;
      const nestedIndent = nestedMatch[1].length;
      if (nestedIndent <= indent) break;
      const child = parseList(lines, i, nestedIndent, /^\d+\./.test(nestedMatch[2]));
      nested += child.html;
      i = child.next;
    }
    html += renderListItem(content, nested);
  }
  html += `</${tag}>`;
  return { html, next: i };
}

function renderMarkdown(markdown) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }

    if (/^```/.test(line)) {
      const lang = line.slice(3).trim();
      const codeLines = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      out.push(`<pre><code${lang ? ` class="language-${escapeHtml(lang)}"` : ''}>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      out.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
      i++;
      continue;
    }

    if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
      out.push('<hr>');
      i++;
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^>\s?/, ''));
        i++;
      }
      const paragraphs = [];
      let current = [];
      for (const quoteLine of quoteLines) {
        if (!quoteLine.trim()) {
          if (current.length) {
            paragraphs.push(current.join(' '));
            current = [];
          }
        } else {
          current.push(quoteLine);
        }
      }
      if (current.length) paragraphs.push(current.join(' '));
      out.push(`<blockquote>${paragraphs.map((paragraph) => `<p>${renderInline(paragraph)}</p>`).join('')}</blockquote>`);
      continue;
    }

    if (/^\s*\|/.test(line) && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const header = splitTableRow(line);
      const alignments = splitTableRow(lines[i + 1]).map((cell) => {
        if (/^:.*:$/.test(cell)) return ' class="center"';
        if (/:$/.test(cell)) return ' class="right"';
        return '';
      });
      i += 2;
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      const headHtml = header.map((cell, index) => `<th${alignments[index] ?? ''}>${renderInline(cell)}</th>`).join('');
      const bodyHtml = rows.map((row) => `<tr>${header.map((_, index) => `<td${alignments[index] ?? ''}>${renderInline(row[index] ?? '')}</td>`).join('')}</tr>`).join('\n');
      out.push(`<div class="table-wrap"><table><thead><tr>${headHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></div>`);
      continue;
    }

    const listMatch = line.match(/^(\s*)([-*]|\d+\.)\s+/);
    if (listMatch) {
      const result = parseList(lines, i, listMatch[1].length, /^\d+\./.test(listMatch[2]));
      out.push(result.html);
      i = result.next;
      continue;
    }

    const paragraph = [line];
    i++;
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) {
      paragraph.push(lines[i]);
      i++;
    }
    out.push(`<p>${renderInline(paragraph.join(' '))}</p>`);
  }
  return out.join('\n');
}

function plainTitle(markdown) {
  const match = markdown.match(/^#\s+(.+)$/m);
  return match ? match[1].replace(/[`*]/g, '').trim() : 'Admin Lab 开发复盘';
}

const CSS = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
body {
  margin: 0;
  background: #f8fafc;
  color: #0f172a;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif;
  font-size: 15px;
  line-height: 1.75;
}
main.doc {
  max-width: 980px;
  margin: 0 auto;
  padding: 40px 28px 64px;
  background: #ffffff;
  min-height: 100vh;
  box-shadow: 0 0 0 1px #e2e8f0;
}
h1 { font-size: 30px; line-height: 1.3; margin: 0 0 18px; letter-spacing: -0.01em; }
h2 { font-size: 22px; line-height: 1.35; margin: 36px 0 14px; padding-top: 18px; border-top: 1px solid #e2e8f0; }
h3 { font-size: 17px; margin: 26px 0 10px; }
p { margin: 10px 0; }
a { color: #1e40af; text-decoration: none; }
a:hover { text-decoration: underline; }
strong { font-weight: 650; color: #0f172a; }
code {
  font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  font-size: 0.9em;
  background: #f1f5f9;
  border-radius: 4px;
  padding: 1px 5px;
  color: #0f172a;
}
pre {
  background: #0f172a;
  color: #e2e8f0;
  padding: 16px 18px;
  border-radius: 10px;
  overflow-x: auto;
  line-height: 1.6;
}
pre code { background: transparent; color: inherit; padding: 0; font-size: 13px; }
blockquote {
  margin: 14px 0;
  padding: 10px 16px;
  border-left: 4px solid #3b82f6;
  background: #eff6ff;
  color: #334155;
  border-radius: 0 8px 8px 0;
}
blockquote p { margin: 6px 0; }
ul, ol { padding-left: 24px; margin: 10px 0; }
li { margin: 6px 0; }
li > ul, li > ol { margin: 6px 0; }
hr { border: none; border-top: 1px solid #e2e8f0; margin: 28px 0; }
.table-wrap { overflow-x: auto; margin: 14px 0; }
table { width: 100%; border-collapse: collapse; font-size: 14px; }
th, td { border: 1px solid #e2e8f0; padding: 9px 11px; text-align: left; vertical-align: top; }
th { background: #f1f5f9; font-weight: 650; }
td.center, th.center { text-align: center; }
td.right, th.right { text-align: right; }
.doc-image {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 18px auto;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  background: #ffffff;
}
.file-ref {
  color: #334155;
  border-bottom: 1px dashed #94a3b8;
  cursor: help;
}
.video-item {
  list-style: none;
  margin: 16px 0;
  padding: 16px;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  background: #f8fafc;
}
.video-title { font-weight: 600; margin-bottom: 10px; }
.video-item video {
  display: block;
  width: 100%;
  max-width: 720px;
  border-radius: 8px;
  background: #0f172a;
}
footer {
  max-width: 980px;
  margin: 0 auto;
  padding: 16px 28px 32px;
  color: #64748b;
  font-size: 12px;
}
@media (max-width: 640px) {
  main.doc { padding: 24px 16px 40px; }
  h1 { font-size: 24px; }
  h2 { font-size: 19px; }
  footer { padding: 12px 16px 24px; }
}
`;

async function main() {
  const markdown = readFileSync(inputPath, 'utf8');
  const body = renderMarkdown(markdown);
  const title = plainTitle(markdown);
  const videoCount = (body.match(/<video /g) ?? []).length;
  const imageCount = (body.match(/<img /g) ?? []).length;
  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${CSS}</style>
</head>
<body>
<main class="doc">
${body}
</main>
<footer>由 docs/ai-development-summary.md 导出的自包含单文件 HTML · 已内嵌 ${imageCount} 张 SVG 与 ${videoCount} 段 E2E 录像（webm）</footer>
</body>
</html>
`;

  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, html);
  const size = (Buffer.byteLength(html) / 1024 / 1024).toFixed(2);
  console.log(`已生成单文件 HTML：${outputPath}（${size} MB，内嵌 ${imageCount} 张 SVG、${videoCount} 段录像）`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
