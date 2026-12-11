import fs from 'node:fs';
import path from 'node:path';
import { createFinding, toPosixPath } from '../findings.mjs';
import { parseFrontmatter } from '../parsers/frontmatter.mjs';
import { BINARY_EXTENSIONS } from '../utils.mjs';

const SKIP_LEAK_FILES = new Set(['.doc-guard.json', '.docguardignore']);
const TOP_LEVEL_PUBLIC_DOCS = new Set([
  'README.md',
  'CHANGELOG.md',
  'CONTRIBUTING.md',
  'SECURITY.md',
  'SUPPORT.md',
]);
const INTERNAL_EXCLUDED_DIRS = [
  'docs/runbooks/',
  'docs/security/',
  'docs/postmortems/',
  'docs/compliance/',
  'docs/adr/',
];
const INTERNAL_HOSTNAME_RX =
  /\b(?:[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:internal|corp|local|lan)|intranet\.[a-z0-9.-]+)\b/i;
const PLACEHOLDER_USERS = new Set([
  'user',
  'username',
  'your-user',
  'your-username',
  'yourname',
  'your_name',
  'name',
  'you',
  'alice',
  'bob',
  'example',
  'runner',
  'ubuntu',
  'root',
  'public',
  'default',
  'default user',
  'all users',
  'git',
  'node',
  'vscode',
  'codespace',
  'containeruser',
  'administrator',
  'admin',
  'dev',
  'developer',
  'test',
]);
const WIN_USER_PATH_RX = /[A-Za-z]:(?:\\\\|\\|\/)[Uu]sers(?:\\\\|\\|\/)([A-Za-z0-9._-]+)(?:\\\\|\\|\/)/g;
const POSIX_USER_PATH_RX = /(?:^|[\s"'`([=]|file:\/\/)\/(?:Users|home)\/([A-Za-z0-9._-]+)\//g;

function hasHardcodedUserPath(text) {
  for (const m of text.matchAll(WIN_USER_PATH_RX)) {
    if (!PLACEHOLDER_USERS.has(m[1].toLowerCase())) return true;
  }
  for (const m of text.matchAll(POSIX_USER_PATH_RX)) {
    if (!PLACEHOLDER_USERS.has(m[1].toLowerCase())) return true;
  }
  return false;
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildTicketRegexes(prefixes) {
  if (!Array.isArray(prefixes)) return [];
  const regexes = [];
  for (const rawPrefix of prefixes) {
    if (typeof rawPrefix !== 'string' || !rawPrefix.trim()) continue;
    const prefix = rawPrefix.trim();
    const pattern = prefix.endsWith('-')
      ? `\\b${escapeRegExp(prefix)}\\d+\\b`
      : `\\b${escapeRegExp(prefix)}-\\d+\\b`;
    regexes.push({ prefix, rx: new RegExp(pattern) });
  }
  return regexes;
}

function isPublicPlaneDoc(posix, rawContent) {
  if (!posix.endsWith('.md')) return false;
  if (TOP_LEVEL_PUBLIC_DOCS.has(posix)) return true;
  if (INTERNAL_EXCLUDED_DIRS.some((dir) => posix.startsWith(dir))) {
    return false;
  }

  const parsed = parseFrontmatter(rawContent);
  if (parsed.hasFrontmatter && parsed.data) {
    if (parsed.data.audience === 'internal') return false;
    if (parsed.data.audience === 'public' || parsed.data.audience === 'customer') {
      return true;
    }
  }

  return posix.startsWith('docs/release-notes/');
}

/** Scan target files for bannedTerms and public-plane internal hostname/ticket leaks. */
export function checkLeaks({ cwd, config, targetFiles }) {
  const findings = [];
  const bannedTerms = (config?.bannedTerms ?? [])
    .filter((t) => typeof t === 'string' && t.length > 0)
    .map((t) => ({ raw: t, lower: t.toLowerCase() }));
  const stalePatterns = (config?.rules?.stalePatterns ?? [])
    .filter((t) => typeof t === 'string' && t.trim().length > 0)
    .map((t) => ({ raw: t, lower: t.toLowerCase() }));

  const checkPublicPlanes = config?.mode === 'commercial' || config?.mode === 'open-core';
  const ticketRegexes = checkPublicPlanes
    ? buildTicketRegexes(config?.rules?.internalTicketPrefixes)
    : [];

  for (const relFile of targetFiles) {
    const posix = toPosixPath(relFile);
    if (SKIP_LEAK_FILES.has(posix)) continue;
    const ext = path.extname(posix).toLowerCase();
    if (BINARY_EXTENSIONS.has(ext)) continue;

    const absPath = path.join(cwd, posix);
    if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) continue;

    const raw = fs.readFileSync(absPath, 'utf8').replace(/\r\n/g, '\n');
    const isPublic = checkPublicPlanes && isPublicPlaneDoc(posix, raw);

    const lines = raw.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const lineNumber = i + 1;
      const line = lines[i];
      const lowerLine = line.toLowerCase();

      for (const term of bannedTerms) {
        if (lowerLine.includes(term.lower)) {
          findings.push(
            createFinding({
              ruleId: 'leaks/banned-term',
              severity: 'error',
              message: `Configured banned term "${term.raw}" detected.`,
              file: posix,
              line: lineNumber,
              remediation: `Remove or redact "${term.raw}" from ${posix}.`,
            }),
          );
        }
      }

      for (const pat of stalePatterns) {
        if (lowerLine.includes(pat.lower)) {
          findings.push(
            createFinding({
              ruleId: 'leaks/stale-pattern',
              severity: 'warning',
              message: `Stale pattern "${pat.raw}" detected.`,
              file: posix,
              line: lineNumber,
              remediation: `Update or remove stale reference "${pat.raw}" in ${posix}.`,
            }),
          );
        }
      }

      if (hasHardcodedUserPath(line)) {
        findings.push(
          createFinding({
            ruleId: 'leaks/local-user-path',
            severity: 'error',
            message: 'Hardcoded local user home path detected (use repo-relative paths, $HOME, ~, or <user> placeholders).',
            file: posix,
            line: lineNumber,
            remediation: `Replace the local user home path in ${posix} with a relative path or generic <user> placeholder.`,
          }),
        );
      }

      if (!isPublic) continue;

      if (INTERNAL_HOSTNAME_RX.test(line)) {
        findings.push(
          createFinding({
            ruleId: 'leaks/internal-hostname',
            severity: 'error',
            message: 'Internal-only hostname pattern (.internal/.corp/.local/.lan/intranet.) detected on public doc plane.',
            file: posix,
            line: lineNumber,
            remediation: 'Redact internal hostnames from public or customer-facing documentation.',
          }),
        );
      }

      for (const { prefix, rx } of ticketRegexes) {
        if (rx.test(line)) {
          findings.push(
            createFinding({
              ruleId: 'leaks/internal-ticket',
              severity: 'error',
              message: `Internal ticket reference matching "${prefix}" detected on public doc plane.`,
              file: posix,
              line: lineNumber,
              remediation: 'Strip internal ticket IDs from public or customer-facing documentation.',
            }),
          );
        }
      }
    }
  }

  return findings;
}
