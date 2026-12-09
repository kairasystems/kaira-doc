import fs from 'node:fs';
import path from 'node:path';
import { createFinding } from '../findings.mjs';
import { parseAreasYaml, compileCodeowners } from '../parsers/areas-yaml.mjs';
import { matchGlobLinear } from '../utils.mjs';

export const REQUIRED_CODEOWNERS_LOCKS = [
  '/.github/',
  '/.github/workflows/',
  '/AGENTS.md',
  '/CLAUDE.md',
  '/GEMINI.md',
  '/skills/',
];

const LOCK_PROBE_PATHS = Object.freeze({
  '/.github/': '.github/probe.yml',
  '/.github/workflows/': '.github/workflows/ci.yml',
  '/AGENTS.md': 'AGENTS.md',
  '/CLAUDE.md': 'CLAUDE.md',
  '/GEMINI.md': 'GEMINI.md',
  '/skills/': 'skills/probe/SKILL.md',
});

const OWNER_RX = /^(?:@[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)?|[^\s@]+@[^\s@]+\.[^\s@]+)$/;

function codeownersPatternMatches(pattern, probePath) {
  if (pattern === '*' || pattern === '**' || pattern === '/**') {
    return true;
  }
  const anchored = pattern.startsWith('/');
  const dirOnly = pattern.endsWith('/');
  const core = pattern.replace(/^\/+/, '').replace(/\/+$/, '');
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

const REQUIRED_LOCK_SET = new Set(REQUIRED_CODEOWNERS_LOCKS);

function ruleTargetsLockedSubpath(rulePattern, lockPattern) {
  if (!lockPattern.endsWith('/') || REQUIRED_LOCK_SET.has(rulePattern)) {
    return false;
  }
  const lockPrefix = lockPattern.slice(1);
  const normRule = rulePattern.replace(/^\/+/, '');
  return normRule.startsWith(lockPrefix) && normRule !== lockPrefix;
}

function parseCodeownersRules(text) {
  const normalized = String(text).replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const rules = [];

  for (let i = 0; i < lines.length; i++) {
    const lineNumber = i + 1;
    const raw = lines[i].trim();
    if (!raw || raw.startsWith('#')) continue;

    const commentIdx = raw.search(/\s+#/);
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
    const abs = path.join(cwd, rel);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      return { rel, abs };
    }
  }
  return null;
}

/** Validate .github/CODEOWNERS syntax, last-match governance locks, and optional areas.yaml parity. */
export function checkCodeowners({ cwd, isIgnored = () => false }) {
  const codeownersRel = '.github/CODEOWNERS';
  if (isIgnored(codeownersRel)) return [];

  const codeownersAbs = path.join(cwd, '.github', 'CODEOWNERS');
  const codeownersStat = fs.existsSync(codeownersAbs) ? fs.statSync(codeownersAbs) : null;
  const hasCodeowners = Boolean(codeownersStat && codeownersStat.isFile());
  const codeownersIsDir = Boolean(codeownersStat && codeownersStat.isDirectory());
  const areasSource = findAreasSource(cwd, isIgnored);

  const findings = [];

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

  for (const lockPattern of REQUIRED_CODEOWNERS_LOCKS) {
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

    const probePath = LOCK_PROBE_PATHS[lockPattern];
    for (let i = lockIdx + 1; i < rules.length; i++) {
      if (
        codeownersPatternMatches(rules[i].pattern, probePath) ||
        ruleTargetsLockedSubpath(rules[i].pattern, lockPattern)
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
