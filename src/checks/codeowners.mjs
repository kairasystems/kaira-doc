import fs from 'node:fs';
import path from 'node:path';
import { createFinding, toPosixPath } from '../findings.mjs';
import { parseAreasYaml, compileCodeowners } from '../parsers/areas-yaml.mjs';
import { matchGlobLinear, resolveContainedPath } from '../utils.mjs';

export const REQUIRED_CODEOWNERS_LOCKS = [
  '/.github/',
  '/.github/workflows/',
  '/AGENTS.md',
  '/CLAUDE.md',
  '/GEMINI.md',
  '/skills/',
];

const LOCK_PROBE_PATHS = Object.freeze({
  '/.github/': [
    '.github/probe.yml',
    '.github/CODEOWNERS',
    '.github/areas.yaml',
    '.github/dependabot.yml',
    '.github/PULL_REQUEST_TEMPLATE.md',
  ],
  '/.github/workflows/': [
    '.github/workflows/ci.yml',
    '.github/workflows/deploy.yaml',
  ],
  '/.forgejo/': ['.forgejo/probe.yml', '.forgejo/PULL_REQUEST_TEMPLATE.md'],
  '/.forgejo/workflows/': ['.forgejo/workflows/ci.yml', '.forgejo/workflows/deploy.yaml'],
  '/.docguardignore': ['.docguardignore'],
  '/AGENTS.md': ['AGENTS.md'],
  '/CLAUDE.md': ['CLAUDE.md'],
  '/GEMINI.md': ['GEMINI.md'],
  '/skills/': [
    'skills/probe/SKILL.md',
    'skills/probe/run.mjs',
    'skills/probe/run.sh',
    'skills/probe/tool.ts',
    'skills/probe/helper.py',
    'skills/probe/config.json',
  ],
});

const OWNER_RX =
  /^(?:@[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)?|[^\s@.]+(?:\.[^\s@.]+)*@[^\s@.]+(?:\.[^\s@.]+)+)$/;

function trimSlashes(str) {
  let start = 0;
  let end = str.length;
  while (start < end && str[start] === '/') start++;
  while (end > start && str[end - 1] === '/') end--;
  return str.slice(start, end);
}

function findInlineCommentStart(raw) {
  for (let i = 1; i < raw.length; i++) {
    if (raw[i] === '#' && /\s/.test(raw[i - 1])) {
      let j = i - 1;
      while (j > 0 && /\s/.test(raw[j])) j--;
      return j + 1;
    }
  }
  return -1;
}

function singlePatternMatches(core, anchored, dirOnly, probePath) {
  if (!core) return true;
  if (anchored) {
    if (dirOnly) {
      return matchGlobLinear(`${core}/**`, probePath);
    }
    return matchGlobLinear(core, probePath) || matchGlobLinear(`${core}/**`, probePath);
  }
  if (dirOnly) {
    return matchGlobLinear(`${core}/**`, probePath) || matchGlobLinear(`**/${core}/**`, probePath);
  }
  return (
    matchGlobLinear(core, probePath) ||
    matchGlobLinear(`${core}/**`, probePath) ||
    matchGlobLinear(`**/${core}`, probePath) ||
    matchGlobLinear(`**/${core}/**`, probePath)
  );
}

function codeownersPatternMatches(pattern, probePaths) {
  const probes = Array.isArray(probePaths) ? probePaths : [probePaths];
  if (pattern === '*' || pattern === '**' || pattern === '/**') {
    return true;
  }
  const anchored = pattern.startsWith('/');
  const dirOnly = pattern.endsWith('/');
  const core = trimSlashes(pattern);
  if (!core) return true;

  const coreVariants = [core];
  if (core.includes('/**/')) {
    const seen = new Set(coreVariants);
    for (let v = 0; v < coreVariants.length && coreVariants.length < 16; v++) {
      const cur = coreVariants[v];
      let idx = cur.indexOf('/**/');
      while (idx !== -1) {
        const collapsed = `${cur.slice(0, idx)}/${cur.slice(idx + 4)}`;
        if (!seen.has(collapsed)) {
          seen.add(collapsed);
          coreVariants.push(collapsed);
        }
        idx = cur.indexOf('/**/', idx + 1);
      }
    }
  }

  for (const probePath of probes) {
    for (const variant of coreVariants) {
      if (singlePatternMatches(variant, anchored, dirOnly, probePath)) {
        return true;
      }
      if (variant.startsWith('**/')) {
        const stripped = variant.slice(3);
        if (singlePatternMatches(stripped, false, dirOnly, probePath)) {
          return true;
        }
      }
    }
  }
  return false;
}

function collectLockProbePaths(cwd, lockPattern) {
  const staticProbes = LOCK_PROBE_PATHS[lockPattern] ?? [trimSlashes(lockPattern)];
  if (!lockPattern.endsWith('/')) {
    return staticProbes;
  }

  const relDir = trimSlashes(lockPattern);
  const absDir = resolveContainedPath(cwd, relDir);
  if (!absDir || !fs.existsSync(absDir) || !fs.statSync(absDir).isDirectory()) {
    return staticProbes;
  }

  const probes = new Set(staticProbes);
  const visit = (currentAbs, currentRel) => {
    for (const entry of fs.readdirSync(currentAbs, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const nextRel = toPosixPath(path.posix.join(currentRel, entry.name));
      const nextAbs = resolveContainedPath(cwd, nextRel);
      if (!nextAbs) continue;
      if (entry.isDirectory()) {
        visit(nextAbs, nextRel);
      } else if (entry.isFile()) {
        probes.add(nextRel);
      }
    }
  };
  visit(absDir, relDir);
  return [...probes];
}

const REQUIRED_LOCK_SET = new Set(REQUIRED_CODEOWNERS_LOCKS);

function getEffectiveRequiredLocks(cwd, areasSource) {
  const locks = [...REQUIRED_CODEOWNERS_LOCKS];
  const ignoreAbs = resolveContainedPath(cwd, '.docguardignore');
  if (ignoreAbs && fs.existsSync(ignoreAbs) && fs.statSync(ignoreAbs).isFile()) {
    locks.push('/.docguardignore');
  }
  const forgejoAbs = resolveContainedPath(cwd, '.forgejo');
  if (forgejoAbs && fs.existsSync(forgejoAbs) && fs.statSync(forgejoAbs).isDirectory()) {
    locks.push('/.forgejo/');
  }
  const forgejoWfAbs = resolveContainedPath(cwd, '.forgejo/workflows');
  if (forgejoWfAbs && fs.existsSync(forgejoWfAbs) && fs.statSync(forgejoWfAbs).isDirectory()) {
    locks.push('/.forgejo/workflows/');
  }
  if (areasSource && areasSource.rel.startsWith('.forgejo/') && !locks.includes('/.forgejo/')) {
    locks.push('/.forgejo/');
  }
  return locks;
}

function ruleTargetsLockedSubpath(rulePattern, lockPattern, effectiveLockSet) {
  if (!lockPattern.endsWith('/') || effectiveLockSet.has(rulePattern)) {
    return false;
  }
  const lockPrefix = lockPattern.slice(1);
  const normRule = trimSlashes(rulePattern);
  return normRule.startsWith(lockPrefix) && normRule !== lockPrefix.slice(0, -1);
}

function parseCodeownersRules(text) {
  const normalized = String(text).replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const rules = [];

  for (let i = 0; i < lines.length; i++) {
    const lineNumber = i + 1;
    const raw = lines[i].trim();
    if (!raw || raw.startsWith('#')) continue;

    const commentIdx = findInlineCommentStart(raw);
    const effective = (commentIdx === -1 ? raw : raw.slice(0, commentIdx)).trim();
    if (!effective) continue;

    const tokens = effective.split(/\s+/);
    const pattern = tokens[0];
    const owners = tokens.slice(1);
    rules.push({ lineNumber, pattern, owners });
  }

  return rules;
}

const AREAS_CANDIDATES = [
  '.github/areas.yaml',
  '.github/ownership/areas.yaml',
  '.github/codeowners/areas.yaml',
];

function findAreasSource(cwd, isIgnored) {
  for (const rel of AREAS_CANDIDATES) {
    if (isIgnored(rel)) continue;
    const abs = resolveContainedPath(cwd, rel);
    if (abs && fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      return { rel, abs };
    }
  }
  return null;
}

/** Validate .github/CODEOWNERS syntax, last-match governance locks, and optional areas.yaml parity. */
export function checkCodeowners({ cwd, isIgnored = () => false }) {
  const codeownersRel = '.github/CODEOWNERS';
  if (isIgnored(codeownersRel)) return [];

  const findings = [];
  const codeownersAbs = resolveContainedPath(cwd, codeownersRel);
  if (!codeownersAbs) {
    let rawExists = false;
    try {
      rawExists =
        Boolean(fs.lstatSync(path.join(cwd, '.github'))) ||
        Boolean(fs.lstatSync(path.join(cwd, '.github', 'CODEOWNERS')));
    } catch (err) {
      if (err?.code !== 'ENOENT' && err?.code !== 'ENOTDIR') {
        throw err;
      }
      rawExists = false;
    }
    if (rawExists) {
      findings.push(
        createFinding({
          ruleId: 'codeowners/symlink-disallowed',
          severity: 'error',
          message: '.github/CODEOWNERS or a parent directory is a symbolic link escaping containment.',
          file: codeownersRel,
          line: 1,
          remediation: 'Replace the symbolic link with a regular directory and file inside the repository root.',
        }),
      );
    }
    return findings;
  }

  const codeownersStat = fs.existsSync(codeownersAbs) ? fs.statSync(codeownersAbs) : null;
  const hasCodeowners = Boolean(codeownersStat && codeownersStat.isFile());
  const codeownersIsDir = Boolean(codeownersStat && codeownersStat.isDirectory());
  const areasSource = findAreasSource(cwd, isIgnored);

  if (codeownersIsDir) {
    findings.push(
      createFinding({
        ruleId: 'codeowners/areas-yaml-invalid',
        severity: 'error',
        message:
          '.github/CODEOWNERS resolves to a directory (case-insensitive collision with .github/codeowners/).',
        file: areasSource?.rel ?? '.github/codeowners/areas.yaml',
        line: 1,
        remediation:
          'Move .github/codeowners/areas.yaml to .github/areas.yaml so .github/CODEOWNERS can be written cleanly on case-insensitive filesystems.',
      }),
    );
    return findings;
  }

  if (!hasCodeowners) {
    if (areasSource) {
      findings.push(
        createFinding({
          ruleId: 'codeowners/drift',
          severity: 'error',
          message: `${areasSource.rel} exists but .github/CODEOWNERS has not been compiled.`,
          file: codeownersRel,
          line: 1,
          remediation: `Compile ${areasSource.rel} into .github/CODEOWNERS.`,
        }),
      );
    }
    return findings;
  }

  const rawCodeowners = fs.readFileSync(codeownersAbs, 'utf8');
  const rules = parseCodeownersRules(rawCodeowners);

  for (const rule of rules) {
    if (rule.owners.length === 0) {
      findings.push(
        createFinding({
          ruleId: 'codeowners/missing-owners',
          severity: 'error',
          message: `CODEOWNERS rule "${rule.pattern}" has no assigned owners.`,
          file: codeownersRel,
          line: rule.lineNumber,
          remediation: `Assign at least one @team, @user, or email owner to "${rule.pattern}".`,
        }),
      );
      continue;
    }

    for (const owner of rule.owners) {
      if (!OWNER_RX.test(owner)) {
        findings.push(
          createFinding({
            ruleId: 'codeowners/invalid-owner',
            severity: 'error',
            message: `Invalid CODEOWNERS owner "${owner}" on rule "${rule.pattern}".`,
            file: codeownersRel,
            line: rule.lineNumber,
            remediation: 'Use @username, @org/team, or user@domain.tld format.',
          }),
        );
      }
    }
  }

  const effectiveLocks = getEffectiveRequiredLocks(cwd, areasSource);
  const effectiveLockSet = new Set(effectiveLocks);
  for (const lockPattern of effectiveLocks) {
    let lockIdx = -1;
    for (let i = 0; i < rules.length; i++) {
      if (rules[i].pattern === lockPattern) {
        lockIdx = i;
      }
    }

    if (lockIdx === -1) {
      findings.push(
        createFinding({
          ruleId: 'codeowners/missing-lock',
          severity: 'error',
          message: `Missing required governance lock "${lockPattern}" in .github/CODEOWNERS.`,
          file: codeownersRel,
          line: 1,
          remediation: `Add "${lockPattern} @maintainers" near the end of .github/CODEOWNERS.`,
        }),
      );
      continue;
    }

    const probePaths = collectLockProbePaths(cwd, lockPattern);
    for (let i = lockIdx + 1; i < rules.length; i++) {
      if (effectiveLockSet.has(rules[i].pattern) && rules[i].pattern.startsWith(lockPattern)) {
        continue;
      }
      if (
        codeownersPatternMatches(rules[i].pattern, probePaths) ||
        ruleTargetsLockedSubpath(rules[i].pattern, lockPattern, effectiveLockSet)
      ) {
        findings.push(
          createFinding({
            ruleId: 'codeowners/lock-overridden',
            severity: 'error',
            message: `Governance lock "${lockPattern}" is overridden by later rule "${rules[i].pattern}" at line ${rules[i].lineNumber}.`,
            file: codeownersRel,
            line: rules[i].lineNumber,
            remediation: `Move "${lockPattern}" below "${rules[i].pattern}" so last-match wins preserves the lock.`,
          }),
        );
        break;
      }
    }
  }

  if (areasSource) {
    const parsedAreas = parseAreasYaml(fs.readFileSync(areasSource.abs, 'utf8'));
    if (!parsedAreas.valid) {
      findings.push(
        createFinding({
          ruleId: 'codeowners/areas-yaml-invalid',
          severity: 'error',
          message: `Invalid ${areasSource.rel}: ${parsedAreas.error}`,
          file: areasSource.rel,
          line: 1,
          remediation: `Fix the syntax/schema in ${areasSource.rel}.`,
        }),
      );
    } else {
      const expected = compileCodeowners({ ...parsedAreas, sourcePath: areasSource.rel });
      const actual = rawCodeowners.replace(/\r\n/g, '\n');
      if (actual !== expected) {
        findings.push(
          createFinding({
            ruleId: 'codeowners/drift',
            severity: 'error',
            message: `.github/CODEOWNERS has drifted from ${areasSource.rel}.`,
            file: codeownersRel,
            line: 1,
            remediation: 'Re-run compile-codeowners.mjs to synchronize .github/CODEOWNERS.',
          }),
        );
      }
    }
  }

  return findings;
}
