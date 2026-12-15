import fs from 'node:fs';
import path from 'node:path';
import { createFinding } from '../findings.mjs';
import { resolveContainedPath } from '../utils.mjs';

export const LICENSE_VARIANTS = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'COPYING'];

const fileSpec = (filePath) => ({
  label: filePath,
  kind: 'file',
  paths: [filePath],
});

const dirSpec = (dirPath) => ({
  label: dirPath,
  kind: 'dir',
  paths: [dirPath],
});

const LICENSE_SPEC = {
  label: 'LICENSE',
  kind: 'file',
  paths: LICENSE_VARIANTS,
};

const OSS_TIERS = {
  1: [
    fileSpec('README.md'),
    LICENSE_SPEC,
    fileSpec('SECURITY.md'),
    fileSpec('CHANGELOG.md'),
  ],
  2: [
    fileSpec('CONTRIBUTING.md'),
    fileSpec('CODE_OF_CONDUCT.md'),
    fileSpec('SUPPORT.md'),
    fileSpec('GOVERNANCE.md'),
    fileSpec('ARCHITECTURE.md'),
    fileSpec('.github/CODEOWNERS'),
    dirSpec('docs/adr'),
  ],
  3: [fileSpec('MAINTAINERS.md'), dirSpec('docs/rfcs')],
};

const COMMERCIAL_TIERS = {
  1: [fileSpec('README.md'), fileSpec('SECURITY.md'), fileSpec('ARCHITECTURE.md')],
  2: [
    fileSpec('CONTRIBUTING.md'),
    fileSpec('SUPPORT.md'),
    fileSpec('.github/CODEOWNERS'),
    dirSpec('docs/adr'),
    dirSpec('docs/runbooks'),
  ],
  3: [dirSpec('docs/postmortems'), dirSpec('docs/security')],
};

const MATRIX_BY_MODE = {
  oss: OSS_TIERS,
  'open-core': OSS_TIERS,
  commercial: COMMERCIAL_TIERS,
};

/** Return required repository artifact descriptors for a given mode and tier (1..3). */
export function getRequiredArtifacts(mode = 'oss', tier = 1) {
  const tiers = MATRIX_BY_MODE[mode] ?? OSS_TIERS;
  const required = [];
  for (let t = 1; t <= tier; t++) {
    if (tiers[t]) {
      required.push(...tiers[t]);
    }
  }
  return required;
}

const ORG_INHERITABLE_FILES = new Set([
  'CONTRIBUTING.md',
  'CODE_OF_CONDUCT.md',
  'SECURITY.md',
  'SUPPORT.md',
  'AI_POLICY.md',
]);

/** Load org-inherited community health files from config and optional lockfile. */
export function loadOrgInheritedFiles(cwd, config) {
  const inherited = new Set();
  const orgCfg = config?.rules?.orgHealth;
  if (orgCfg?.enabled === false) {
    return { inherited, lockError: null, lockRel: null };
  }
  if (Array.isArray(orgCfg?.inherited)) {
    for (const f of orgCfg.inherited) {
      if (ORG_INHERITABLE_FILES.has(f)) inherited.add(f);
    }
  }
  const lockRel = orgCfg?.lockFile ?? '.kaira/org-health.lock.json';
  const lockAbs = resolveContainedPath(cwd, lockRel);
  if (!lockAbs) {
    return {
      inherited,
      lockError: `Refusing org-health lock file outside repository root or through symlink: ${lockRel}`,
      lockRel,
    };
  }
  if (fs.existsSync(lockAbs)) {
    const st = fs.lstatSync(lockAbs);
    if (st.isSymbolicLink() || !st.isFile()) {
      return {
        inherited,
        lockError: `Refusing non-regular or symlinked org-health lock file: ${lockRel}`,
        lockRel,
      };
    }
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(lockAbs, 'utf8').replace(/^\uFEFF/, ''));
    } catch (err) {
      return {
        inherited,
        lockError: `Malformed org-health lock file "${lockRel}": ${err.message}`,
        lockRel,
      };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        inherited,
        lockError: `Invalid org-health lock file "${lockRel}": expected a JSON object.`,
        lockRel,
      };
    }
    const rawList = parsed.inherited !== undefined ? parsed.inherited : parsed.files;
    if (rawList !== undefined && (!Array.isArray(rawList) || rawList.some((x) => typeof x !== 'string'))) {
      return {
        inherited,
        lockError: `Invalid org-health lock file "${lockRel}": "inherited"/"files" must be an array of strings.`,
        lockRel,
      };
    }
    for (const f of rawList ?? []) {
      if (ORG_INHERITABLE_FILES.has(f)) inherited.add(f);
    }
  }
  return { inherited, lockError: null, lockRel };
}

function findArtifact(cwd, spec) {
  for (const relPath of spec.paths) {
    const absPath = resolveContainedPath(cwd, relPath);
    if (!absPath || !fs.existsSync(absPath)) continue;
    const stat = fs.statSync(absPath);
    if (spec.kind === 'dir' && stat.isDirectory()) return { exists: true, empty: false, path: relPath };
    if (spec.kind === 'file' && stat.isFile()) {
      const content = fs.readFileSync(absPath, 'utf8');
      return { exists: true, empty: content.trim().length === 0, path: relPath };
    }
  }
  return { exists: false, empty: false, path: spec.paths[0] };
}

/** Verify Tier x Mode artifact presence and non-emptiness across the repository root. */
export function checkMatrix({ cwd, config, configExists = true }) {
  const mode = config?.mode ?? 'oss';
  const tier = config?.tier ?? 1;
  const required = getRequiredArtifacts(mode, tier);
  const { inherited, lockError, lockRel } = loadOrgInheritedFiles(cwd, config);
  const severity = configExists ? 'error' : 'warning';
  const findings = [];
  if (lockError) {
    findings.push(
      createFinding({
        ruleId: 'matrix/invalid-org-health-lock',
        severity: 'error',
        message: lockError,
        file: lockRel,
        line: 1,
        remediation: 'Fix or remove the malformed org-health lock JSON file.',
      }),
    );
  }

  for (const spec of required) {
    if (spec.kind === 'file' && inherited.has(spec.label)) continue;
    const found = findArtifact(cwd, spec);
    if (found.exists) {
      if (found.empty) {
        findings.push(
          createFinding({
            ruleId: 'matrix/empty-artifact',
            severity,
            message: `Required ${mode} Tier ${tier} artifact "${found.path}" is empty.`,
            file: found.path,
            line: 1,
            remediation: `Populate "${found.path}" with substantive content.`,
          }),
        );
      }
      continue;
    }
    const remediation = configExists
      ? `Add required ${spec.kind === 'dir' ? 'directory' : 'file'} "${spec.label}" for ${mode} Tier ${tier}.`
      : `Add "${spec.label}" or run "doc-guard init" to configure mode and tier explicitly.`;
    findings.push(
      createFinding({
        ruleId: 'matrix/missing-artifact',
        severity,
        message: `Missing ${mode} Tier ${tier} artifact: ${spec.label}.`,
        file: spec.paths[0],
        remediation,
      }),
    );
  }

  return findings;
}
