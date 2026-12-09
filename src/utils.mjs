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
 * resolved path escapes rootDir.
 */
export function resolveContainedPath(rootDir, targetPath, baseDir = rootDir) {
  const absRoot = path.resolve(rootDir);
  const absTarget = path.resolve(baseDir, targetPath);
  const rel = path.relative(absRoot, absTarget);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    return null;
  }
  return absTarget;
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
