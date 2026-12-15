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
  computeFindingFingerprint,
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
import { BINARY_EXTENSIONS, parseCsvList, resolveContainedPath, resolveGitMergeBase, runGitCommand } from '../utils.mjs';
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
import {
  checkCliFlagParity,
  checkGhostReferences,
  checkManifestVersionParity,
  checkReadmeTrust,
} from '../checks/drift.mjs';

const SKIP_DIRS = new Set(['.git', 'node_modules', '.kaira-audit', '.agent-memory', 'coverage']);

function isSkippedRelDir(relDir) {
  return relDir === '.kaira/reports' || relDir.startsWith('.kaira/reports/');
}

function matchesExcludedRule(ruleId, excludedPatterns) {
  for (const pat of excludedPatterns) {
    if (pat === ruleId) return true;
    if (pat.endsWith('/*') && ruleId.startsWith(pat.slice(0, -1))) return true;
  }
  return false;
}

function loadBaselineFingerprints(cwd, baselineRel) {
  const absPath = resolveContainedPath(cwd, baselineRel);
  if (!absPath) {
    throw new OperationalError(`Refusing baseline path outside repository root or through symlink: ${baselineRel}`);
  }
  if (!fs.existsSync(absPath)) {
    return new Set();
  }
  const st = fs.lstatSync(absPath);
  if (st.isSymbolicLink() || !st.isFile()) {
    throw new OperationalError(`Refusing non-regular or symlinked baseline file: ${baselineRel}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(absPath, 'utf8').replace(/^\uFEFF/, ''));
  } catch (err) {
    throw new OperationalError(`Malformed baseline file "${baselineRel}": ${err.message}`);
  }
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    Array.isArray(parsed) ||
    !parsed.fingerprints ||
    typeof parsed.fingerprints !== 'object' ||
    Array.isArray(parsed.fingerprints)
  ) {
    throw new OperationalError(`Invalid baseline schema in "${baselineRel}".`);
  }
  return new Set(Object.keys(parsed.fingerprints));
}

function writeBaselineFile(cwd, baselineRel, findings) {
  const absPath = resolveContainedPath(cwd, baselineRel);
  if (!absPath) {
    throw new OperationalError(`Refusing baseline write outside repository root or through symlink: ${baselineRel}`);
  }
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  const fingerprints = {};
  for (const f of findings) {
    if (f.status === 'skipped') continue;
    const fp = computeFindingFingerprint(f);
    fingerprints[fp] = { ruleId: f.ruleId, file: f.file, line: f.line };
  }
  const payload = `${JSON.stringify({ schemaVersion: 1, fingerprints }, null, 2)}\n`;
  fs.writeFileSync(absPath, payload, 'utf8');
}

function walkFiles(cwd, isIgnored) {
  const results = [];
  function visit(currentDir) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        const absDir = path.join(currentDir, entry.name);
        const relDir = toPosixPath(path.relative(cwd, absDir));
        if (isSkippedRelDir(relDir) || isIgnored(`${relDir}/`) || isIgnored(relDir)) continue;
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
    const safeAbs = resolveContainedPath(cwd, rel);
    if (!safeAbs) continue;
    let st;
    try {
      st = fs.lstatSync(safeAbs);
    } catch (err) {
      if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) continue;
      throw err;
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
    const absPath = resolveContainedPath(cwd, relFile);
    if (!absPath || !fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) continue;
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
    version = '0.3.0',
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
      checkGhostReferences,
    ],
    repoChecks = [
      checkMatrix,
      checkLicense,
      checkDiataxisFolders,
      checkAdr,
      checkCodeowners,
      checkCompliance,
      checkRepoHygiene,
      checkManifestVersionParity,
      checkCliFlagParity,
      checkReadmeTrust,
    ],
  },
) {
  const format = options.format ?? 'text';
  if (!VALID_FORMATS.has(format)) {
    throw new OperationalError(
      `Unsupported format: ${format}. Expected ${[...VALID_FORMATS].join(', ')}.`,
    );
  }

  const { exists: configExists, source: configSource, config: loadedConfig } = loadConfig(cwd);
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
  const unignoredTargetFiles = diffScoped
    ? getChangedFiles(cwd, options.base ?? null, () => false)
    : walkFiles(cwd, () => false);
  const targetFiles = unignoredTargetFiles.filter((f) => !isIgnored(f));

  const securityChecks = new Set([checkWorkflows, checkAdvisory, checkLeaks, checkCodeowners, checkAdr, checkCompliance]);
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
  const securityContext = {
    ...context,
    targetFiles: unignoredTargetFiles,
    isIgnored: () => false,
  };

  const findings = [];
  for (const checkFn of fileChecks) {
    const result = await checkFn(securityChecks.has(checkFn) ? securityContext : context);
    if (Array.isArray(result)) findings.push(...result);
  }

  if (!options['changed-only']) {
    for (const checkFn of repoChecks) {
      const result = await checkFn(securityChecks.has(checkFn) ? securityContext : context);
      if (Array.isArray(result)) findings.push(...result);
    }
  } else if (options.compliance) {
    const result = await checkCompliance(securityContext);
    if (Array.isArray(result)) findings.push(...result);
  }

  const adapterTargetFiles = [
    ...new Set([
      ...targetFiles,
      ...unignoredTargetFiles.filter((f) => /^\.(?:github|forgejo)\/workflows\/[^/]+\.ya?ml$/i.test(toPosixPath(f))),
    ]),
  ];

  findings.push(
    ...runAdapters({
      cwd,
      config: effectiveConfig,
      targetFiles: adapterTargetFiles,
      options,
      probeCommand,
      execAdapter,
      referencesDir,
    }),
  );

  const excludedPatterns = options['exclude-rules'] ? parseCsvList(options['exclude-rules']) : [];
  let finalFindings =
    excludedPatterns.length > 0
      ? findings.filter((f) => !matchesExcludedRule(f.ruleId, excludedPatterns))
      : findings;

  const baselineRel =
    typeof options.baseline === 'string' && options.baseline.trim()
      ? options.baseline.trim()
      : effectiveConfig.rules?.baselinePath ?? null;

  if (options['update-baseline']) {
    const targetBaseline = baselineRel ?? '.kaira/doc-baseline.json';
    writeBaselineFile(cwd, targetBaseline, finalFindings);
  } else if (baselineRel) {
    const knownFps = loadBaselineFingerprints(cwd, baselineRel);
    if (knownFps.size > 0) {
      finalFindings = finalFindings.map((f) => {
        if (f.status === 'skipped') return f;
        const fp = computeFindingFingerprint(f);
        if (!knownFps.has(fp)) return f;
        return {
          ...f,
          severity: 'note',
          message: `[baselined] ${f.message}`,
        };
      });
    }
  }

  const fallbackFile =
    configSource ?? (fs.existsSync(path.join(cwd, 'README.md')) ? 'README.md' : '.doc-guard.json');

  const output = formatFindings(finalFindings, {
    format,
    version,
    quietSkipped: Boolean(options['quiet-skipped']),
    fallbackFile,
  });

  if (options.out) {
    const outAbs = resolveContainedPath(cwd, options.out);
    if (!outAbs) {
      throw new OperationalError(`Refusing --out path outside repository root or through symlink: ${options.out}`);
    }
    fs.mkdirSync(path.dirname(outAbs), { recursive: true });
    fs.writeFileSync(outAbs, `${output}\n`, 'utf8');
  } else {
    stdout(`${output}\n`);
  }
  return resolveExitCode(finalFindings);
}
