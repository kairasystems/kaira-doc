import fs from 'node:fs';
import path from 'node:path';
import { OperationalError, toPosixPath } from './findings.mjs';
import { matchGlobLinear, resolveContainedPath } from './utils.mjs';

export const VALID_MODES = ['oss', 'commercial', 'open-core'];
export const VALID_TIERS = [1, 2, 3];
export const VALID_COMPLIANCE_PACKS = ['cra', 'soc2'];
export const CONFIG_FILENAME = '.doc-guard.json';
export const IGNORE_FILENAME = '.docguardignore';
export const CONSTRAINTS_FILENAME = 'CONSTRAINTS.md';

export const DEFAULT_CONFIG = Object.freeze({
  mode: 'oss',
  tier: 1,
  languages: [],
  compliance: [],
  require: [],
  rules: {},
  bannedTerms: [],
});

/** Error thrown when .doc-guard.json or CLI config overrides fail validation. */
export class ConfigError extends OperationalError {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
  }
}

function assertStringArray(value, fieldName) {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new ConfigError(`Config field "${fieldName}" must be an array of strings.`);
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validateLicenseRules(licenseRules) {
  if (licenseRules === undefined) {
    return;
  }
  if (!isPlainObject(licenseRules)) {
    throw new ConfigError('Config field "rules.license" must be a plain object.');
  }

  for (const flag of ['allowNonOsiInOss', 'requireNotice', 'manifestParity']) {
    if (licenseRules[flag] !== undefined && typeof licenseRules[flag] !== 'boolean') {
      throw new ConfigError(`Config field "rules.license.${flag}" must be a boolean.`);
    }
  }

  if (
    licenseRules.expected !== undefined &&
    (typeof licenseRules.expected !== 'string' || !licenseRules.expected.trim())
  ) {
    throw new ConfigError('Config field "rules.license.expected" must be a non-empty string.');
  }

  if (licenseRules.multiArtifactPaths !== undefined) {
    if (!isPlainObject(licenseRules.multiArtifactPaths)) {
      throw new ConfigError('Config field "rules.license.multiArtifactPaths" must be a plain object.');
    }
    for (const [prefix, expr] of Object.entries(licenseRules.multiArtifactPaths)) {
      if (!prefix.trim() || typeof expr !== 'string' || !expr.trim()) {
        throw new ConfigError(
          'Config field "rules.license.multiArtifactPaths" must map non-empty directory prefixes to non-empty SPDX expressions.',
        );
      }
    }
  }
}

function validateBrandRules(brandRules) {
  if (brandRules === undefined) {
    return;
  }
  if (!isPlainObject(brandRules)) {
    throw new ConfigError('Config field "rules.brand" must be a plain object.');
  }
  if (brandRules.forbiddenHex !== undefined) {
    assertStringArray(brandRules.forbiddenHex, 'rules.brand.forbiddenHex');
    for (const hex of brandRules.forbiddenHex) {
      if (!/^#?[0-9a-f]{3,8}$/i.test(hex.trim())) {
        throw new ConfigError(
          `Config field "rules.brand.forbiddenHex" contains invalid hex color "${hex}".`,
        );
      }
    }
  }
  if (brandRules.forbidRoundedRx !== undefined && typeof brandRules.forbidRoundedRx !== 'boolean') {
    throw new ConfigError('Config field "rules.brand.forbidRoundedRx" must be a boolean.');
  }
  if (brandRules.includeExtensions !== undefined) {
    assertStringArray(brandRules.includeExtensions, 'rules.brand.includeExtensions');
    for (const ext of brandRules.includeExtensions) {
      if (!ext.startsWith('.') || ext.length < 2) {
        throw new ConfigError(
          `Config field "rules.brand.includeExtensions" entries must start with "." (got "${ext}").`,
        );
      }
    }
  }
}

function validateDriftAndHygieneRules(rules) {
  if (rules.stalePatterns !== undefined) {
    assertStringArray(rules.stalePatterns, 'rules.stalePatterns');
    for (const pat of rules.stalePatterns) {
      if (!pat.trim()) {
        throw new ConfigError('Config field "rules.stalePatterns" entries must be non-empty strings.');
      }
    }
  }
  if (rules.hygiene !== undefined && typeof rules.hygiene !== 'boolean') {
    throw new ConfigError('Config field "rules.hygiene" must be a boolean.');
  }
  if (rules.adrRequiredKeys !== undefined) {
    if (!isPlainObject(rules.adrRequiredKeys)) {
      throw new ConfigError('Config field "rules.adrRequiredKeys" must be a plain object.');
    }
    for (const [adrNum, spec] of Object.entries(rules.adrRequiredKeys)) {
      if (!/^\d{4}$/.test(adrNum)) {
        throw new ConfigError(
          `Config field "rules.adrRequiredKeys" key "${adrNum}" must be a 4-digit ADR number.`,
        );
      }
      if (!isPlainObject(spec) || typeof spec.file !== 'string' || !spec.file.trim()) {
        throw new ConfigError(
          `Config field "rules.adrRequiredKeys.${adrNum}.file" must be a non-empty string.`,
        );
      }
      assertStringArray(spec.keys, `rules.adrRequiredKeys.${adrNum}.keys`);
      if (spec.keys.length === 0 || spec.keys.some((k) => !k.trim())) {
        throw new ConfigError(
          `Config field "rules.adrRequiredKeys.${adrNum}.keys" must contain non-empty key strings.`,
        );
      }
    }
  }
}

/** Validate and merge raw configuration with DEFAULT_CONFIG. */
export function validateConfig(raw) {
  if (!isPlainObject(raw)) {
    throw new ConfigError('Configuration must be a JSON object.');
  }

  const merged = {
    ...DEFAULT_CONFIG,
    ...raw,
    rules: raw.rules === undefined ? {} : raw.rules,
  };

  if (!VALID_MODES.includes(merged.mode)) {
    throw new ConfigError(
      `Invalid mode "${merged.mode}". Expected one of: ${VALID_MODES.join(', ')}.`,
    );
  }
  if (!Number.isInteger(merged.tier) || !VALID_TIERS.includes(merged.tier)) {
    throw new ConfigError(
      `Invalid tier "${merged.tier}". Expected one of: ${VALID_TIERS.join(', ')}.`,
    );
  }

  assertStringArray(merged.languages, 'languages');
  assertStringArray(merged.compliance, 'compliance');
  assertStringArray(merged.require, 'require');
  assertStringArray(merged.bannedTerms, 'bannedTerms');

  for (const pack of merged.compliance) {
    if (!VALID_COMPLIANCE_PACKS.includes(pack)) {
      throw new ConfigError(
        `Unknown compliance pack "${pack}". Expected one of: ${VALID_COMPLIANCE_PACKS.join(', ')}.`,
      );
    }
  }

  if (!isPlainObject(merged.rules)) {
    throw new ConfigError('Config field "rules" must be a plain object.');
  }

  for (const [label, val] of [
    ['rules.sbomPath', merged.rules.sbomPath],
    ['rules.compliance.sbomPath', merged.rules.compliance?.sbomPath],
  ]) {
    if (val !== undefined && (typeof val !== 'string' || !val.trim())) {
      throw new ConfigError(`Config field "${label}" must be a non-empty string.`);
    }
  }

  validateLicenseRules(merged.rules.license);
  validateBrandRules(merged.rules.brand);
  validateDriftAndHygieneRules(merged.rules);

  return {
    mode: merged.mode,
    tier: merged.tier,
    languages: [...merged.languages],
    compliance: [...merged.compliance],
    require: [...merged.require],
    rules: { ...merged.rules },
    bannedTerms: [...merged.bannedTerms],
  };
}

/** Load and validate .doc-guard.json from cwd, falling back to DEFAULT_CONFIG if absent. */
export function loadConfig(cwd) {
  const configPath = resolveContainedPath(cwd, CONFIG_FILENAME);
  if (!configPath) {
    throw new ConfigError(
      `Refusing to read ${CONFIG_FILENAME} through symbolic link or outside repository root.`,
    );
  }
  let stat;
  try {
    stat = fs.lstatSync(configPath);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return {
        exists: false,
        path: configPath,
        config: validateConfig({}),
      };
    }
    throw err;
  }
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new ConfigError(`Refusing non-regular or symlinked ${CONFIG_FILENAME}.`);
  }

  const rawText = fs.readFileSync(configPath, 'utf8').replace(/^\uFEFF/, '');
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    throw new ConfigError(`Malformed ${CONFIG_FILENAME}: ${err.message}`);
  }

  return {
    exists: true,
    path: configPath,
    config: validateConfig(parsed),
  };
}

function createIgnoreMatcher(pattern) {
  const normalized = toPosixPath(pattern).replace(/^\//, '');
  const isDirPrefix = normalized.endsWith('/');
  const core = isDirPrefix ? normalized.slice(0, -1) : normalized;
  if (!core) return () => false;

  if (isDirPrefix) {
    return (rel) =>
      matchGlobLinear(core, rel) ||
      matchGlobLinear(`${core}/**`, rel) ||
      matchGlobLinear(`**/${core}`, rel) ||
      matchGlobLinear(`**/${core}/**`, rel);
  }
  if (!core.includes('/')) {
    return (rel) => matchGlobLinear(core, rel) || matchGlobLinear(`**/${core}`, rel);
  }
  return (rel) => matchGlobLinear(core, rel);
}

/** Load .docguardignore patterns and return a relative-path predicate. */
export function loadIgnoreMatchers(cwd) {
  const ignorePath = resolveContainedPath(cwd, IGNORE_FILENAME);
  if (!ignorePath) {
    return () => false;
  }
  let st;
  try {
    st = fs.lstatSync(ignorePath);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return () => false;
    }
    throw err;
  }
  if (st.isSymbolicLink() || !st.isFile()) {
    return () => false;
  }

  const lines = fs.readFileSync(ignorePath, 'utf8').split(/\r?\n/);
  const matchers = [];
  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    matchers.push(createIgnoreMatcher(trimmed));
  }

  return (relPath) => {
    const normalized = toPosixPath(relPath);
    return matchers.some((fn) => fn(normalized));
  };
}

/** Detect read-only presence of CONSTRAINTS.md without duplicating floor-guard. */
export function detectConstraintsFile(cwd) {
  const constraintsPath = path.join(cwd, CONSTRAINTS_FILENAME);
  return {
    exists: fs.existsSync(constraintsPath),
    path: constraintsPath,
  };
}
