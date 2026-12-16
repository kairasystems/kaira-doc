import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXIT_CLEAN, EXIT_VIOLATION, OperationalError } from '../findings.mjs';
import { readContainedTextFile, resolveContainedPath } from '../utils.mjs';

const NODE_LANGS = new Set(['js', 'mjs', 'javascript', 'node']);
const SHELL_LANGS = new Set(['sh', 'bash']);

/** Extract fenced code blocks tagged with `doc-guard:run` from Markdown content. */
export function extractRunnableExamples(markdown, fileRel) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let inFence = false;
  let fenceChar = '`';
  let fenceLen = 3;
  let lang = '';
  let runnable = false;
  let startLine = 0;
  let buf = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!inFence) {
      const m = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
      if (m) {
        inFence = true;
        fenceChar = m[1][0];
        fenceLen = m[1].length;
        const infoTokens = m[2].trim().split(/\s+/).filter(Boolean);
        lang = (infoTokens[0] || '').toLowerCase();
        runnable = infoTokens.includes('doc-guard:run');
        startLine = i + 1;
        buf = [];
      }
      continue;
    }
    const closeRx = new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`);
    if (closeRx.test(line)) {
      if (runnable) {
        blocks.push({ file: fileRel, line: startLine, lang, code: buf.join('\n') });
      }
      inFence = false;
      continue;
    }
    buf.push(line);
  }
  return blocks;
}

function buildSandboxEnv(sandboxDir, repoRoot) {
  const env = {
    PATH: process.env.PATH || process.env.Path || '',
    HOME: sandboxDir,
    USERPROFILE: sandboxDir,
    TMPDIR: sandboxDir,
    TEMP: sandboxDir,
    TMP: sandboxDir,
    KAIRA_REPO_ROOT: repoRoot,
  };
  if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
  if (process.env.WINDIR) env.WINDIR = process.env.WINDIR;
  if (process.env.LANG) env.LANG = process.env.LANG;
  return env;
}

function executeBlock(block, { repoRoot, timeoutMs }) {
  const sandboxDir = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-guard-ex-'));
  try {
    const env = buildSandboxEnv(sandboxDir, repoRoot);
    if (NODE_LANGS.has(block.lang)) {
      const scriptPath = path.join(sandboxDir, 'snippet.mjs');
      fs.writeFileSync(scriptPath, `${block.code}\n`, 'utf8');
      execFileSync(process.execPath, [scriptPath], {
        cwd: sandboxDir,
        env,
        timeout: timeoutMs,
        encoding: 'utf8',
        maxBuffer: 2 * 1024 * 1024,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      return { ...block, status: 'pass', error: null };
    }
    if (SHELL_LANGS.has(block.lang)) {
      const scriptPath = path.join(sandboxDir, 'snippet.sh');
      fs.writeFileSync(scriptPath, `${block.code}\n`, 'utf8');
      execFileSync('sh', ['-e', scriptPath], {
        cwd: sandboxDir,
        env,
        timeout: timeoutMs,
        encoding: 'utf8',
        maxBuffer: 2 * 1024 * 1024,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      return { ...block, status: 'pass', error: null };
    }
    return { ...block, status: 'fail', error: `Unsupported doc-guard:run language "${block.lang || 'none'}"` };
  } catch (err) {
    const detail = String(err?.stderr || err?.message || err).trim().slice(0, 300);
    return { ...block, status: 'fail', error: detail };
  } finally {
    fs.rmSync(sandboxDir, { recursive: true, force: true });
  }
}

/** Run `doc-guard verify-examples [file...] [--timeout <ms>] [--dry-run] [--format <text|json>]`. */
export function runVerifyExamplesCommand(rest, options, { cwd, stdout }) {
  const format = options.format ?? 'text';
  if (format !== 'text' && format !== 'json') {
    throw new OperationalError(`Unsupported verify-examples format "${format}". Expected text or json.`);
  }
  let timeoutMs = 10000;
  if (options.timeout !== undefined) {
    const parsed = Number(options.timeout);
    if (!Number.isInteger(parsed) || parsed < 1000 || parsed > 60000) {
      throw new OperationalError(`Invalid --timeout "${options.timeout}": expected integer 1000..60000.`);
    }
    timeoutMs = parsed;
  }

  const targets = rest.length > 0 ? rest : ['README.md'];
  const blocks = [];
  for (const rel of targets) {
    const abs = resolveContainedPath(cwd, rel);
    if (!abs) {
      throw new OperationalError(`Refusing file outside repository root or through symlink: ${rel}`);
    }
    const raw = readContainedTextFile(cwd, rel);
    if (raw === null) {
      if (rest.length > 0) throw new OperationalError(`File not found: ${rel}`);
      continue;
    }
    blocks.push(...extractRunnableExamples(raw, rel));
  }

  const dryRun = Boolean(options['dry-run']);
  const results = dryRun
    ? blocks.map((b) => ({ file: b.file, line: b.line, lang: b.lang, status: 'dry-run', error: null }))
    : blocks.map((b) => {
        const res = executeBlock(b, { repoRoot: path.resolve(cwd), timeoutMs });
        return { file: res.file, line: res.line, lang: res.lang, status: res.status, error: res.error };
      });

  const failed = results.filter((r) => r.status === 'fail');
  if (format === 'json') {
    stdout(`${JSON.stringify({ dryRun, timeoutMs, total: results.length, failed: failed.length, results }, null, 2)}\n`);
  } else {
    const lines = [`doc-guard verify-examples: ${results.length} block(s), ${failed.length} failed${dryRun ? ' (dry-run)' : ''}`];
    for (const r of results) {
      lines.push(`  [${r.status.toUpperCase()}] ${r.file}:${r.line} (${r.lang || 'none'})${r.error ? ` — ${r.error}` : ''}`);
    }
    stdout(`${lines.join('\n')}\n`);
  }

  return failed.length > 0 ? EXIT_VIOLATION : EXIT_CLEAN;
}
