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

function artifactExists(cwd, spec) {
  for (const relPath of spec.paths) {
    const absPath = resolveContainedPath(cwd, relPath);
    if (!absPath || !fs.existsSync(absPath)) continue;
    const stat = fs.statSync(absPath);
    if (spec.kind === 'dir' && stat.isDirectory()) return true;
    if (spec.kind === 'file' && stat.isFile()) return true;
  }
  return false;
}

/** Verify Tier x Mode artifact presence across the repository root. */
export function checkMatrix({ cwd, config, configExists = true }) {
  const mode = config?.mode ?? 'oss';
  const tier = config?.tier ?? 1;
  const required = getRequiredArtifacts(mode, tier);
  const severity = configExists ? 'error' : 'warning';
  const findings = [];

  for (const spec of required) {
    if (artifactExists(cwd, spec)) continue;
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
