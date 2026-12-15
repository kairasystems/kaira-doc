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

/** Extract ATX Markdown heading text linearly (without backtracking on trailing whitespace/#). */
export function extractAtxHeading(rawLine) {
  if (typeof rawLine !== 'string') return null;
  let i = 0;
  while (i < rawLine.length && i < 6 && rawLine[i] === '#') {
    i++;
  }
  if (i === 0 || i >= rawLine.length || (rawLine[i] !== ' ' && rawLine[i] !== '\t')) {
    return null;
  }
  while (i < rawLine.length && /\s/.test(rawLine[i])) i++;
  let end = rawLine.length;
  while (end > i && /\s/.test(rawLine[end - 1])) end--;
  while (end > i && rawLine[end - 1] === '#') end--;
  while (end > i && /\s/.test(rawLine[end - 1])) end--;
  return end > i ? rawLine.slice(i, end) : null;
}

/**
 * Resolve targetPath relative to baseDir (or rootDir) and return null if the
 * resolved path escapes rootDir lexically or via symlinks.
 */
export function resolveContainedPath(rootDir, targetPath, baseDir = rootDir) {
  if (typeof targetPath !== 'string' || targetPath.includes('\0')) {
    return null;
  }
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
    if (err && (err.code === 'ENOTDIR' || err.code === 'ENAMETOOLONG')) {
      return null;
    }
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
      if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR' || err.code === 'ENAMETOOLONG')) {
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
export function readTextFileIfPresent(filePath, rootDir = null) {
  const safePath = rootDir ? assertContainedRealpath(rootDir, filePath) : filePath;
  if (!safePath || !fs.existsSync(safePath) || !fs.statSync(safePath).isFile()) {
    return null;
  }
  return fs.readFileSync(safePath, 'utf8').replace(/^\uFEFF/, '');
}

/** Resolve relPath inside rootDir and read its UTF-8 content without BOM, or return null. */
export function readContainedTextFile(rootDir, relPath) {
  const safePath = resolveContainedPath(rootDir, relPath);
  if (!safePath || !fs.existsSync(safePath) || !fs.statSync(safePath).isFile()) {
    return null;
  }
  return fs.readFileSync(safePath, 'utf8').replace(/^\uFEFF/, '');
}

/** Escape special regular-expression metacharacters in literal user text. */
export function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const LOCAL_BIN_SUBDIRS = ['node_modules/.bin', '.venv/bin', '.venv/Scripts'];

function isContainedReal(realTarget, realRoot) {
  const normTarget = process.platform === 'win32' ? realTarget.toLowerCase() : realTarget;
  const normRoot = process.platform === 'win32' ? realRoot.toLowerCase() : realRoot;
  return normTarget === normRoot || normTarget.startsWith(`${normRoot}${path.sep}`);
}

/**
 * Inspect a Windows npm .cmd/.bat shim and return its contained JS entrypoint path if present.
 */
export function resolveWindowsCmdShim(shimPath, allowedRoot = null) {
  if (typeof shimPath !== 'string' || !/\.(?:cmd|bat)$/i.test(shimPath)) {
    return null;
  }
  let content;
  try {
    content = fs.readFileSync(shimPath, 'utf8');
  } catch {
    return null;
  }
  const shimDir = path.dirname(path.resolve(shimPath));
  const m = content.match(/%dp0%\\([^"\r\n]+?\.(?:m?js|cjs))"/i) ?? content.match(/"\$basedir\/([^"\r\n]+?\.(?:m?js|cjs))"/i);
  if (!m) {
    return null;
  }
  const relJs = m[1].replace(/\\/g, path.sep);
  const candidate = path.resolve(shimDir, relJs);
  try {
    const shimRealDir = fs.realpathSync(shimDir);
    const defaultRoot =
      path.basename(shimRealDir).toLowerCase() === '.bin'
        ? path.dirname(shimRealDir)
        : shimRealDir;
    const st = fs.statSync(candidate);
    if (!st.isFile()) return null;
    const realTarget = fs.realpathSync(candidate);
    if (!isContainedReal(realTarget, defaultRoot)) {
      return null;
    }
    if (allowedRoot !== null) {
      const realAllowed = fs.realpathSync(allowedRoot);
      if (!isContainedReal(realTarget, realAllowed)) {
        return null;
      }
    }
    return realTarget;
  } catch {
    return null;
  }
}

/**
 * Resolve a bare binary name strictly from PATH directories outside cwd/process.cwd()
 * (plus trusted node_modules/.bin and .venv/bin subdirs ONLY when allowLocalBins=true),
 * verifying realpaths so repo-root executables cannot hijack execution.
 */
export function resolveSafeExecutable(binary, cwd = process.cwd(), { allowLocalBins = false } = {}) {
  if (typeof binary !== 'string' || !binary.trim()) return null;
  if (
    binary === '.' ||
    binary === '..' ||
    path.isAbsolute(binary) ||
    binary.includes('/') ||
    binary.includes('\\')
  ) {
    return null;
  }

  const exts =
    process.platform === 'win32'
      ? path.extname(binary)
        ? ['']
        : ['.exe', '.com', '.cmd', '.bat']
      : [''];

  if (allowLocalBins) {
    for (const sub of LOCAL_BIN_SUBDIRS) {
      const subAbs = resolveContainedPath(cwd, sub);
      if (!subAbs || !fs.existsSync(subAbs)) continue;
      const subTopDir = sub.split('/')[0];
      let trustedRootReal;
      try {
        trustedRootReal = fs.realpathSync(path.join(cwd, subTopDir));
      } catch {
        continue;
      }
      for (const ext of exts) {
        const candidatePath = path.join(subAbs, `${binary}${ext}`);
        try {
          fs.lstatSync(candidatePath);
          const realCandidate = fs.realpathSync(candidatePath);
          const st = fs.statSync(realCandidate);
          if (!st.isFile()) continue;
          if (!isContainedReal(realCandidate, trustedRootReal)) continue;
          if (process.platform !== 'win32') {
            fs.accessSync(realCandidate, fs.constants.X_OK);
          }
          return realCandidate;
        } catch {
          continue;
        }
      }
    }
  }

  const normalizeForCompare = (p) => {
    const resolved = path.resolve(p);
    let real = resolved;
    try {
      real = fs.realpathSync(resolved);
    } catch (err) {
      if (!err || err.code !== 'ENOENT') throw err;
    }
    return process.platform === 'win32'
      ? { raw: resolved.toLowerCase(), real: real.toLowerCase() }
      : { raw: resolved, real };
  };

  const isInsideOrEqual = (candidateNorm, blockedNorm) => {
    for (const root of [blockedNorm.raw, blockedNorm.real]) {
      for (const cand of [candidateNorm.raw, candidateNorm.real]) {
        if (cand === root || cand.startsWith(`${root}${path.sep}`)) {
          return true;
        }
      }
    }
    return false;
  };

  const blockedCwd = normalizeForCompare(cwd);
  const blockedProc = normalizeForCompare(process.cwd());
  const rawPath = process.env.PATH ?? process.env.Path ?? '';
  const dirs = rawPath.split(path.delimiter).filter(Boolean);

  for (const rawDir of dirs) {
    const trimmed = rawDir.trim();
    if (!trimmed || trimmed === '.') continue;
    const dirNorm = normalizeForCompare(trimmed);
    if (isInsideOrEqual(dirNorm, blockedCwd) || isInsideOrEqual(dirNorm, blockedProc)) {
      continue;
    }

    for (const ext of exts) {
      const candidate = path.join(path.resolve(trimmed), `${binary}${ext}`);
      let st;
      try {
        st = fs.lstatSync(candidate);
      } catch (err) {
        if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) continue;
        throw err;
      }
      if (!st.isFile() && !st.isSymbolicLink()) continue;
      let realCandidate;
      try {
        const realStat = fs.statSync(candidate);
        if (!realStat.isFile()) continue;
        realCandidate = fs.realpathSync(candidate);
      } catch (err) {
        if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) continue;
        throw err;
      }
      const candNorm = normalizeForCompare(realCandidate);
      if (isInsideOrEqual(candNorm, blockedCwd) || isInsideOrEqual(candNorm, blockedProc)) {
        continue;
      }
      if (process.platform !== 'win32') {
        try {
          fs.accessSync(realCandidate, fs.constants.X_OK);
        } catch {
          continue;
        }
      }
      return realCandidate;
    }
  }
  return null;
}

/**
 * Run git synchronously, returning stdout on exit 0, null when git exits
 * non-zero, and throwing OperationalError on spawn/system failures.
 */
export function runGitCommand(args, cwd) {
  const safeGit = resolveSafeExecutable('git', cwd);
  if (!safeGit) {
    throw new OperationalError('git executable not found on safe PATH outside repository root.');
  }
  try {
    return execFileSync(safeGit, args, {
      cwd,
      env: { ...process.env, NoDefaultCurrentDirectoryInExePath: '1' },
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
