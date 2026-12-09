import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { OperationalError } from './findings.mjs';

export const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.pdf',
  '.wasm',
  '.woff',
  '.woff2',
]);

/** Split a comma-separated CLI option string into trimmed non-empty entries. */
export function parseCsvList(raw) {
  if (!raw) return [];
  return String(raw)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * Resolve targetPath relative to baseDir (or rootDir) and return null if the
 * resolved path escapes rootDir lexically or via symlinks.
 */
export function resolveContainedPath(rootDir, targetPath, baseDir = rootDir) {
  const absRoot = path.resolve(rootDir);
  const absTarget = path.resolve(baseDir, targetPath);
  const rel = path.relative(absRoot, absTarget);
  if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    return null;
  }
  return assertContainedRealpath(absRoot, absTarget);
}

/**
 * Verify every existing component between rootDir and targetPath is free of
 * symlink escapes (including dangling symlinks via lstatSync). Returns absTarget or null.
 */
export function assertContainedRealpath(rootDir, targetPath) {
  const absRoot = path.resolve(rootDir);
  const absTarget = path.resolve(targetPath);
  const rel = path.relative(absRoot, absTarget);
  if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    return null;
  }

  let realRoot;
  try {
    const rootStat = fs.lstatSync(absRoot);
    if (rootStat.isSymbolicLink()) return null;
    realRoot = fs.realpathSync(absRoot);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return absTarget;
    }
    throw err;
  }

  if (!rel) return absTarget;

  const segments = rel.split(path.sep).filter(Boolean);
  let cur = absRoot;
  for (const seg of segments) {
    cur = path.join(cur, seg);
    let st;
    try {
      st = fs.lstatSync(cur);
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        break;
      }
      throw err;
    }
    if (st.isSymbolicLink()) {
      return null;
    }
    const realCur = fs.realpathSync(cur);
    if (realCur !== realRoot && !realCur.startsWith(`${realRoot}${path.sep}`)) {
      return null;
    }
  }
  return absTarget;
}

/**
 * Validate a git base ref without option injection and resolve its merge-base commit SHA.
 * Returns null if outside a git repo or ref cannot be resolved cleanly.
 */
export function resolveGitMergeBase(cwd, baseRef) {
  if (typeof baseRef !== 'string') return null;
  const trimmed = baseRef.trim();
  if (!trimmed || trimmed.startsWith('-')) {
    return null;
  }
  const resolved = runGitCommand(
    ['rev-parse', '--verify', '--end-of-options', `${trimmed}^{commit}`],
    cwd,
  )?.trim();
  if (!resolved || !/^[0-9a-f]{40,64}$/i.test(resolved)) {
    return null;
  }
  const mergeBase = runGitCommand(['merge-base', resolved, 'HEAD'], cwd)?.trim();
  if (mergeBase && /^[0-9a-f]{40,64}$/i.test(mergeBase)) {
    return mergeBase;
  }
  return resolved;
}

function tokenizeGlob(pattern) {
  const collapsed = pattern.replace(/\*{3,}/g, '**');
  const tokens = [];
  for (let i = 0; i < collapsed.length; i++) {
    const ch = collapsed[i];
    if (ch === '*') {
      if (collapsed[i + 1] === '*') {
        tokens.push({ type: 'globstar' });
        i++;
      } else {
        tokens.push({ type: 'star' });
      }
    } else if (ch === '?') {
      tokens.push({ type: 'qmark' });
    } else {
      tokens.push({ type: 'lit', ch });
    }
  }
  return tokens;
}

/**
 * Linear-time O(P * T) glob matcher supporting '**', '*', and '?' without regex backtracking.
 */
export function matchGlobLinear(pattern, text) {
  const tokens = tokenizeGlob(pattern);
  const n = text.length;
  let prev = new Uint8Array(n + 1);
  prev[0] = 1;

  for (const tok of tokens) {
    const curr = new Uint8Array(n + 1);
    if (tok.type === 'globstar') {
      let seen = 0;
      for (let j = 0; j <= n; j++) {
        if (prev[j]) seen = 1;
        curr[j] = seen;
      }
    } else if (tok.type === 'star') {
      for (let j = 0; j <= n; j++) {
        if (prev[j]) curr[j] = 1;
        if (j > 0 && curr[j - 1] && text[j - 1] !== '/') {
          curr[j] = 1;
        }
      }
    } else if (tok.type === 'qmark') {
      for (let j = 1; j <= n; j++) {
        if (prev[j - 1] && text[j - 1] !== '/') {
          curr[j] = 1;
        }
      }
    } else {
      for (let j = 1; j <= n; j++) {
        if (prev[j - 1] && text[j - 1] === tok.ch) {
          curr[j] = 1;
        }
      }
    }
    prev = curr;
  }

  return prev[n] === 1;
}

/** Parse a YYYY-MM-DD calendar date or Date into a UTC midnight Date. */
export function resolveNowUtc(now) {
  if (typeof now === 'string') {
    const match = now.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const candidate = new Date(Date.UTC(year, month - 1, day));
      if (
        candidate.getUTCFullYear() === year &&
        candidate.getUTCMonth() === month - 1 &&
        candidate.getUTCDate() === day
      ) {
        return candidate;
      }
    }
  }
  const source = now instanceof Date ? now : new Date();
  return new Date(Date.UTC(source.getUTCFullYear(), source.getUTCMonth(), source.getUTCDate()));
}

/** Read a regular UTF-8 text file if present and strip any leading BOM, or return null. */
export function readTextFileIfPresent(filePath) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    return null;
  }
  return fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
}

/**
 * Run git synchronously, returning stdout on exit 0, null when git exits
 * non-zero, and throwing OperationalError on spawn/system failures.
 */
export function runGitCommand(args, cwd) {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    if (err && typeof err.status === 'number') {
      return null;
    }
    throw new OperationalError(
      `Failed to execute git ${args.join(' ')}: ${err?.message ?? String(err)}`,
    );
  }
}
