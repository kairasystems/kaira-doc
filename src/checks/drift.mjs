import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createFinding, toPosixPath } from '../findings.mjs';
import { readContainedTextFile, resolveContainedPath } from '../utils.mjs';
import { iterateNonCodeLines } from './links.mjs';

const GHOST_DOC_ROOTS = new Set(['README.md', 'ARCHITECTURE.md', 'CONTRIBUTING.md', 'AGENTS.md', 'CLAUDE.md', 'GEMINI.md']);
const BACKTICK_PATH_RX = /`((?:src|bin|scripts|templates|references|skills|docs)\/[A-Za-z0-9._/-]+\.[A-Za-z0-9]+)`/g;
const PLACEHOLDER_PATH_RX = /(?:<|>|\*|\{|\}|\.\.\.|NNNN|example|your-|\/foo|\/bar|\/demo|placeholder|\/name|\/slug|\/file\.|\/my-)/i;
const CLI_FLAG_RX = /--[a-z][a-z0-9-]*/g;

function severityFromOption(opt, defaultSev = 'warning') {
  return opt === 'strict' ? 'error' : defaultSev;
}

/** Verify package.json version parity against SECURITY.md supported versions and README.md release badges. */
export function checkManifestVersionParity({ cwd, config }) {
  const opt = config?.rules?.manifestVersionParity;
  if (opt === false) return [];
  const severity = severityFromOption(opt, 'warning');
  const findings = [];

  const pkgRaw = readContainedTextFile(cwd, 'package.json');
  if (!pkgRaw) return findings;
  let pkg;
  try {
    pkg = JSON.parse(pkgRaw);
  } catch {
    return findings;
  }
  const version = typeof pkg?.version === 'string' ? pkg.version.trim() : '';
  const semverMatch = version.match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!semverMatch) return findings;
  const major = semverMatch[1];
  const minor = semverMatch[2];
  const minorSeries = `${major}.${minor}.x`;
  const majorSeries = `${major}.x`;

  const secRaw = readContainedTextFile(cwd, 'SECURITY.md');
  if (secRaw) {
    const supportedLines = secRaw
      .split(/\r?\n/)
      .filter((l) => /^\|\s*`?v?\d+\.\d+\.x`?\s*\|/i.test(l.trim()) || /^\|\s*`?v?\d+\.x`?\s*\|/i.test(l.trim()));
    if (supportedLines.length > 0) {
      const coversCurrent = supportedLines.some((l) => {
        const isSupported = /white_check_mark|\byes\b|\bsupported\b|✓|✔/i.test(l);
        const firstCell = (l.trim().split('|')[1] ?? '').trim().replace(/^`|`$/g, '').replace(/^v/i, '');
        return isSupported && (firstCell === minorSeries || firstCell === majorSeries);
      });
      if (!coversCurrent) {
        findings.push(
          createFinding({
            ruleId: 'drift/manifest-version',
            severity,
            message: `SECURITY.md supported-versions table does not cover current package.json version ${version} (${minorSeries}).`,
            file: 'SECURITY.md',
            line: 1,
            remediation: `Update SECURITY.md supported versions table to include ${minorSeries}.`,
          }),
        );
      }
    }
  }

  const readmeRaw = readContainedTextFile(cwd, 'README.md');
  if (readmeRaw) {
    const lines = readmeRaw.replace(/\r\n/g, '\n').split('\n');
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/(?:Release-v|badge\/version-v?)(\d+\.\d+\.\d+)/i);
      if (m && m[1] !== `${major}.${minor}.${semverMatch[3]}`) {
        findings.push(
          createFinding({
            ruleId: 'drift/manifest-version',
            severity,
            message: `README.md version badge references v${m[1]} while package.json declares ${version}.`,
            file: 'README.md',
            line: i + 1,
            remediation: `Update the README.md badge to v${version}.`,
          }),
        );
      }
    }
  }

  return findings;
}

/** Verify backticked repository-relative file paths in governed Markdown files exist on disk. */
export function checkGhostReferences({ cwd, config, targetFiles }) {
  const opt = config?.rules?.ghostRefs;
  if (opt === false) return [];
  const severity = severityFromOption(opt, 'warning');
  const findings = [];

  for (const relFile of targetFiles) {
    const posix = toPosixPath(relFile);
    if (!posix.endsWith('.md')) continue;
    if (
      posix.startsWith('docs/adr/') ||
      posix.startsWith('docs/maps/') ||
      posix.startsWith('docs/research/')
    ) {
      continue;
    }
    const isSkillFile = path.posix.basename(posix) === 'SKILL.md';
    const isGoverned =
      GHOST_DOC_ROOTS.has(posix) ||
      posix.startsWith('docs/') ||
      isSkillFile;
    if (!isGoverned) continue;

    const raw = readContainedTextFile(cwd, posix);
    if (raw === null) continue;

    for (const { lineNumber, text: line } of iterateNonCodeLines(raw)) {
      BACKTICK_PATH_RX.lastIndex = 0;
      let match;
      while ((match = BACKTICK_PATH_RX.exec(line)) !== null) {
        const refPath = match[1];
        if (isSkillFile && refPath.startsWith('docs/')) continue;
        if (PLACEHOLDER_PATH_RX.test(refPath)) continue;
        const resolved = resolveContainedPath(cwd, refPath);
        if (!resolved || !fs.existsSync(resolved)) {
          findings.push(
            createFinding({
              ruleId: 'drift/ghost-reference',
              severity,
              message: `Backticked repository path "${refPath}" does not exist.`,
              file: posix,
              line: lineNumber,
              remediation: `Update or remove stale path reference "${refPath}" in ${posix}.`,
            }),
          );
        }
      }
    }
  }

  return findings;
}

/** Opt-in live CLI --help reflection verifying declared CLI flags appear in reference documentation. */
export function checkCliFlagParity({ cwd, config, options = {} }) {
  const spec = config?.rules?.cliReflection;
  if (!spec || spec.enabled !== true) return [];
  if (options['no-doctests'] || options['changed-only']) return [];

  const cmdRel = spec.command;
  const docFiles = Array.isArray(spec.docFiles) ? spec.docFiles : [];
  if (!cmdRel || docFiles.length === 0) return [];

  const cmdAbs = resolveContainedPath(cwd, cmdRel);
  if (!cmdAbs || !fs.existsSync(cmdAbs) || !fs.statSync(cmdAbs).isFile()) {
    return [
      createFinding({
        ruleId: 'drift/cli-flag-parity',
        severity: 'error',
        message: `CLI reflection command "${cmdRel}" not found or outside repository root.`,
        file: toPosixPath(cmdRel),
        line: 1,
        remediation: `Fix rules.cliReflection.command to point to an existing CLI entrypoint.`,
      }),
    ];
  }

  let helpOut = '';
  try {
    helpOut = execFileSync(process.execPath, [cmdAbs, '--help'], {
      cwd,
      encoding: 'utf8',
      timeout: 3000,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    return [
      createFinding({
        ruleId: 'drift/cli-flag-parity',
        severity: 'error',
        message: `Failed to execute CLI reflection command "${cmdRel} --help": ${err?.message ?? String(err)}`,
        file: toPosixPath(cmdRel),
        line: 1,
        remediation: `Ensure "node ${cmdRel} --help" exits 0 within 3 seconds.`,
      }),
    ];
  }

  const cliFlags = new Set(helpOut.match(CLI_FLAG_RX) ?? []);
  if (cliFlags.size === 0) return [];

  const findings = [];
  for (const docRel of docFiles) {
    const raw = readContainedTextFile(cwd, docRel);
    if (raw === null) {
      findings.push(
        createFinding({
          ruleId: 'drift/cli-flag-parity',
          severity: 'warning',
          message: `Configured CLI reflection doc file "${docRel}" does not exist.`,
          file: toPosixPath(docRel),
          line: 1,
          remediation: `Create ${docRel} or update rules.cliReflection.docFiles.`,
        }),
      );
      continue;
    }
    const docFlags = new Set(raw.match(CLI_FLAG_RX) ?? []);
    const missing = [...cliFlags].filter((flag) => !docFlags.has(flag)).sort();
    if (missing.length > 0) {
      findings.push(
        createFinding({
          ruleId: 'drift/cli-flag-parity',
          severity: 'warning',
          message: `${docRel} is missing documented CLI flag(s) exposed by --help: ${missing.join(', ')}.`,
          file: toPosixPath(docRel),
          line: 1,
          remediation: `Document ${missing.join(', ')} in ${docRel}.`,
        }),
      );
    }
  }

  return findings;
}

/** Verify 30-second README trust essentials at Tier 2+ for oss and open-core repos. */
export function checkReadmeTrust({ cwd, config }) {
  if (config?.rules?.readmeTrust === false) return [];
  const mode = config?.mode ?? 'oss';
  const tier = config?.tier ?? 1;
  if (tier < 2 || (mode !== 'oss' && mode !== 'open-core')) return [];

  const raw = readContainedTextFile(cwd, 'README.md');
  if (raw === null || !raw.trim()) return [];

  const findings = [];
  const hasH1 = /^#\s+\S/m.test(raw) || /<h1[\s>]/i.test(raw);
  if (!hasH1) {
    findings.push(
      createFinding({
        ruleId: 'github/readme-trust',
        severity: 'warning',
        message: 'README.md is missing a top-level H1 project heading.',
        file: 'README.md',
        line: 1,
        remediation: 'Add a top-level "# Project Name" heading to README.md.',
      }),
    );
  }

  const badgeCount = (raw.match(/(?:img\.shields\.io|badge\.svg)/gi) ?? []).length;
  if (badgeCount > 8) {
    findings.push(
      createFinding({
        ruleId: 'github/readme-trust',
        severity: 'warning',
        message: `README.md contains ${badgeCount} badges (exceeds recommended 30-second trust limit of <= 8).`,
        file: 'README.md',
        line: 1,
        remediation: 'Keep README.md badges focused on high-signal metrics (CI, license, runtime, release).',
      }),
    );
  }

  const hasQuickstartOrDocs = /```/.test(raw) || /\(docs\//i.test(raw);
  if (!hasQuickstartOrDocs) {
    findings.push(
      createFinding({
        ruleId: 'github/readme-trust',
        severity: 'warning',
        message: 'README.md lacks a runnable quickstart code fence or link into docs/.',
        file: 'README.md',
        line: 1,
        remediation: 'Add a concise 30-second quickstart code block or link to docs/ in README.md.',
      }),
    );
  }

  return findings;
}
