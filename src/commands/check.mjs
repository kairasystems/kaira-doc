import fs from 'node:fs';
import path from 'node:path';
import {
  loadConfig,
  loadIgnoreMatchers,
  validateConfig,
} from '../config.mjs';
import {
  OperationalError,
  VALID_FORMATS,
  createFinding,
  formatFindings,
  resolveExitCode,
  toPosixPath,
} from '../findings.mjs';
import {
  defaultExecAdapter,
  defaultProbeCommand,
  runAdapters,
} from '../adapters/runner.mjs';
import { DEFAULT_REFERENCES_DIR } from '../profiles.mjs';
import { BINARY_EXTENSIONS, parseCsvList, resolveGitMergeBase, runGitCommand } from '../utils.mjs';
import { checkFrontmatter, checkDiataxisFolders } from '../checks/frontmatter.mjs';
import { checkFreshness } from '../checks/freshness.mjs';
import { checkLinks } from '../checks/links.mjs';
import { checkMatrix } from '../checks/matrix.mjs';
import { checkLicense } from '../checks/license.mjs';
import { checkAdr } from '../checks/adr.mjs';
import { checkAdvisory } from '../checks/advisory.mjs';
import { checkCodeowners } from '../checks/codeowners.mjs';
import { checkWorkflows } from '../checks/workflows.mjs';
import { checkLeaks } from '../checks/leaks.mjs';
import { checkBrandContract } from '../checks/brand.mjs';
import { checkRepoHygiene } from '../checks/hygiene.mjs';
import { checkCompliance } from '../checks/compliance.mjs';

const SKIP_DIRS = new Set(['.git', 'node_modules', '.kaira-audit', '.agent-memory', 'coverage']);

function walkFiles(cwd, isIgnored) {
  const results = [];
  function visit(currentDir) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        const absDir = path.join(currentDir, entry.name);
        const relDir = toPosixPath(path.relative(cwd, absDir));
        if (isIgnored(`${relDir}/`) || isIgnored(relDir)) continue;
        visit(absDir);
      } else if (entry.isFile()) {
        const absFile = path.join(currentDir, entry.name);
        const relFile = toPosixPath(path.relative(cwd, absFile));
        if (!isIgnored(relFile)) {
          results.push(relFile);
        }
      }
    }
  }
  visit(cwd);
  results.sort();
  return results;
}

function getChangedFiles(cwd, baseRef, isIgnored) {
  const top = runGitCommand(['rev-parse', '--show-toplevel'], cwd);
  if (top === null) {
    throw new OperationalError('Cannot resolve --base or --changed-only outside a git work tree.');
  }

  let diffOutput = '';
  if (baseRef) {
    const mergeBase = resolveGitMergeBase(cwd, baseRef);
    if (!mergeBase) {
      throw new OperationalError(`Base git ref not found or invalid: ${baseRef}`);
    }
    const tracked = runGitCommand(['diff', '--name-only', '-z', mergeBase, '--'], cwd);
    if (tracked === null) {
      throw new OperationalError(`Could not compute git diff against ${baseRef}.`);
    }
    diffOutput = tracked;
  } else {
    const tracked = runGitCommand(['diff', '--name-only', '-z', 'HEAD', '--'], cwd);
    if (tracked === null) {
      throw new OperationalError('Could not compute git diff against HEAD.');
    }
    diffOutput = tracked;
  }

  const untracked = runGitCommand(['ls-files', '--others', '--exclude-standard', '-z'], cwd) ?? '';
  const candidates = new Set();

  for (const raw of `${diffOutput}\0${untracked}`.split('\0')) {
    if (!raw) continue;
    const rel = toPosixPath(raw);
    if (!rel || isIgnored(rel)) continue;
    const abs = path.join(cwd, rel);
    let st;
    try {
      st = fs.lstatSync(abs);
    } catch {
      continue;
    }
    if (!st.isSymbolicLink() && st.isFile()) {
      candidates.add(rel);
    }
  }

  return [...candidates].sort();
}

function hasUtf8Bom(filePath) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(3);
    const bytesRead = fs.readSync(fd, buf, 0, 3, 0);
    return bytesRead === 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
  } finally {
    fs.closeSync(fd);
  }
}

/** Built-in file-scoped check ensuring UTF-8 files do not contain a BOM. */
export function checkNoUtf8Bom({ cwd, targetFiles }) {
  const findings = [];
  for (const relFile of targetFiles) {
    const ext = path.extname(relFile).toLowerCase();
    if (BINARY_EXTENSIONS.has(ext)) continue;
    const absPath = path.join(cwd, relFile);
    if (hasUtf8Bom(absPath)) {
      findings.push(
        createFinding({
          ruleId: 'core/no-utf8-bom',
          severity: 'error',
          message: 'File starts with a UTF-8 BOM (rejected by Antigravity strict plugin loader).',
          file: relFile,
          line: 1,
          remediation: 'Re-save the file as BOM-free UTF-8 with LF line endings.',
        }),
      );
    }
  }
  return findings;
}

/** Execute deterministic doc-guard checks across repo or changed files. */
export async function runCheckCommand(
  options,
  {
    cwd,
    stdout,
    version = '0.2.1',
    now,
    probeCommand = defaultProbeCommand,
    execAdapter = defaultExecAdapter,
    referencesDir = DEFAULT_REFERENCES_DIR,
    fileChecks = [
      checkNoUtf8Bom,
      checkFrontmatter,
      checkFreshness,
      checkLinks,
      checkAdvisory,
      checkWorkflows,
      checkLeaks,
      checkBrandContract,
    ],
    repoChecks = [checkMatrix, checkLicense, checkDiataxisFolders, checkAdr, checkCodeowners, checkCompliance, checkRepoHygiene],
  },
) {
  const format = options.format ?? 'text';
  if (!VALID_FORMATS.has(format)) {
    throw new OperationalError(
      `Unsupported format: ${format}. Expected text, json, or sarif.`,
    );
  }

  const { exists: configExists, config: loadedConfig } = loadConfig(cwd);
  const complianceOverride = options.compliance
    ? parseCsvList(options.compliance)
    : loadedConfig.compliance;
  const requireTools = [
    ...new Set([
      ...loadedConfig.require,
      ...(options.require ? parseCsvList(options.require) : []),
    ]),
  ];

  const effectiveConfig = validateConfig({
    ...loadedConfig,
    compliance: complianceOverride,
    require: requireTools,
  });

  const isIgnored = loadIgnoreMatchers(cwd);
  const diffScoped = Boolean(options.base || options['changed-only']);
  const targetFiles = diffScoped
    ? getChangedFiles(cwd, options.base ?? null, isIgnored)
    : walkFiles(cwd, isIgnored);

  const context = {
    cwd,
    config: effectiveConfig,
    configExists,
    targetFiles,
    diffScoped,
    isIgnored,
    options,
    now,
  };

  const findings = [];
  for (const checkFn of fileChecks) {
    const result = await checkFn(context);
    if (Array.isArray(result)) findings.push(...result);
  }

  if (!options['changed-only']) {
    for (const checkFn of repoChecks) {
      const result = await checkFn(context);
      if (Array.isArray(result)) findings.push(...result);
    }
  } else if (options.compliance) {
    const result = await checkCompliance(context);
    if (Array.isArray(result)) findings.push(...result);
  }

  findings.push(
    ...runAdapters({
      cwd,
      config: effectiveConfig,
      targetFiles,
      options,
      probeCommand,
      execAdapter,
      referencesDir,
    }),
  );

  const output = formatFindings(findings, { format, version });
  stdout(`${output}\n`);
  return resolveExitCode(findings);
}
