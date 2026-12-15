import fs from 'node:fs';
import path from 'node:path';
import { OperationalError, toPosixPath } from './findings.mjs';
import { matchGlobLinear, resolveContainedPath } from './utils.mjs';

export const VALID_MODES = ['oss', 'commercial', 'open-core'];
export const VALID_TIERS = [1, 2, 3];
export const VALID_COMPLIANCE_PACKS = ['cra', 'soc2', 'osps'];
export const CONFIG_FILENAME = '.doc-guard.json';
export const KAIRA_CONFIG_FILENAME = '.kaira.json';
export const IGNORE_FILENAME = '.docguardignore';
export const KAIRA_IGNORE_FILENAME = '.kaira/ignore';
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

function validateEcosystemRules(rules) {
  if (rules.orgHealth !== undefined) {
    if (!isPlainObject(rules.orgHealth)) {
      throw new ConfigError('Config field "rules.orgHealth" must be a plain object.');
    }
    if (rules.orgHealth.enabled !== undefined && typeof rules.orgHealth.enabled !== 'boolean') {
      throw new ConfigError('Config field "rules.orgHealth.enabled" must be a boolean.');
    }
    if (
      rules.orgHealth.lockFile !== undefined &&
      (typeof rules.orgHealth.lockFile !== 'string' || !rules.orgHealth.lockFile.trim())
    ) {
      throw new ConfigError('Config field "rules.orgHealth.lockFile" must be a non-empty string.');
    }
    if (rules.orgHealth.inherited !== undefined) {
      assertStringArray(rules.orgHealth.inherited, 'rules.orgHealth.inherited');
    }
  }
  if (rules.cliReflection !== undefined) {
    if (!isPlainObject(rules.cliReflection)) {
      throw new ConfigError('Config field "rules.cliReflection" must be a plain object.');
    }
    if (rules.cliReflection.enabled !== undefined && typeof rules.cliReflection.enabled !== 'boolean') {
      throw new ConfigError('Config field "rules.cliReflection.enabled" must be a boolean.');
    }
    if (
      rules.cliReflection.command !== undefined &&
      (typeof rules.cliReflection.command !== 'string' || !rules.cliReflection.command.trim())
    ) {
      throw new ConfigError('Config field "rules.cliReflection.command" must be a non-empty string.');
    }
    if (rules.cliReflection.docFiles !== undefined) {
      assertStringArray(rules.cliReflection.docFiles, 'rules.cliReflection.docFiles');
    }
  }
  for (const field of ['manifestVersionParity', 'ghostRefs']) {
    const val = rules[field];
    if (val !== undefined && typeof val !== 'boolean' && val !== 'strict') {
      throw new ConfigError(`Config field "rules.${field}" must be a boolean or "strict".`);
    }
  }
  for (const field of ['diataxisPurity', 'nonInferability', 'readmeTrust']) {
    if (rules[field] !== undefined && typeof rules[field] !== 'boolean') {
      throw new ConfigError(`Config field "rules.${field}" must be a boolean.`);
    }
  }
  if (
    rules.baselinePath !== undefined &&
    (typeof rules.baselinePath !== 'string' || !rules.baselinePath.trim())
  ) {
    throw new ConfigError('Config field "rules.baselinePath" must be a non-empty string.');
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
  validateEcosystemRules(merged.rules);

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

function readJsonConfigFile(cwd, filename) {
  const configPath = resolveContainedPath(cwd, filename);
  if (!configPath) {
    throw new ConfigError(
      `Refusing to read ${filename} through symbolic link or outside repository root.`,
    );
  }
  let stat;
  try {
    stat = fs.lstatSync(configPath);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return { found: false, path: configPath, data: null };
    }
    throw err;
  }
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new ConfigError(`Refusing non-regular or symlinked ${filename}.`);
  }

  const rawText = fs.readFileSync(configPath, 'utf8').replace(/^\uFEFF/, '');
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    throw new ConfigError(`Malformed ${filename}: ${err.message}`);
  }
  return { found: true, path: configPath, data: parsed };
}

/** Load and validate .doc-guard.json (or .kaira.json#doc fallback) from cwd. */
export function loadConfig(cwd) {
  const standalone = readJsonConfigFile(cwd, CONFIG_FILENAME);
  if (standalone.found) {
    return {
      exists: true,
      path: standalone.path,
      source: CONFIG_FILENAME,
      config: validateConfig(standalone.data),
    };
  }

  const unified = readJsonConfigFile(cwd, KAIRA_CONFIG_FILENAME);
  if (unified.found) {
    if (!isPlainObject(unified.data)) {
      throw new ConfigError('Invalid .kaira.json: top-level value must be a JSON object.');
    }
    if (unified.data.doc !== undefined) {
      if (!isPlainObject(unified.data.doc)) {
        throw new ConfigError('Invalid .kaira.json: "doc" section must be a JSON object.');
      }
      return {
        exists: true,
        path: unified.path,
        source: KAIRA_CONFIG_FILENAME,
        config: validateConfig(unified.data.doc),
      };
    }
  }

  return {
    exists: false,
    path: standalone.path,
    source: null,
    config: validateConfig({}),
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

function readIgnoreMatchersFromFile(cwd, filename) {
  const ignorePath = resolveContainedPath(cwd, filename);
  if (!ignorePath) {
    return [];
  }
  let st;
  try {
    st = fs.lstatSync(ignorePath);
  } catch (err) {
    if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) {
      return [];
    }
    throw err;
  }
  if (st.isSymbolicLink() || !st.isFile()) {
    return [];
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
  return matchers;
}

/** Load .docguardignore and .kaira/ignore patterns and return a relative-path predicate. */
export function loadIgnoreMatchers(cwd) {
  const matchers = [
    ...readIgnoreMatchersFromFile(cwd, IGNORE_FILENAME),
    ...readIgnoreMatchersFromFile(cwd, KAIRA_IGNORE_FILENAME),
  ];
  if (matchers.length === 0) {
    return () => false;
  }

  return (relPath) => {
    const normalized = toPosixPath(relPath);
    return matchers.some((fn) => fn(normalized));
  };
}

/** Detect read-only presence of CONSTRAINTS.md without duplicating floor-guard. */
export function detectConstraintsFile(cwd) {
  const constraintsPath = resolveContainedPath(cwd, CONSTRAINTS_FILENAME);
  return {
    exists: Boolean(constraintsPath && fs.existsSync(constraintsPath)),
    path: constraintsPath ?? path.join(cwd, CONSTRAINTS_FILENAME),
  };
}
