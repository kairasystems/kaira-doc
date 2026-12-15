import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadIgnoreMatchers } from './config.mjs';
import { OperationalError, toPosixPath } from './findings.mjs';
import { parseFrontmatter } from './parsers/frontmatter.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const DEFAULT_REFERENCES_DIR = path.resolve(__dirname, '../references');

export const CANONICAL_LANGUAGES = Object.freeze([
  'javascript',
  'typescript',
  'python',
  'rust',
  'go',
  'csharp',
  'java',
  'cpp',
]);

const SKIP_SCAN_DIRS = new Set([
  '.git',
  'node_modules',
  'target',
  'dist',
  'build',
  'bin',
  'obj',
  '.venv',
  'venv',
  'coverage',
  '.kaira-audit',
]);

function assertNonEmptyString(value, fieldName, fileName) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new OperationalError(
      `Language profile "${fileName}" is missing required string field "${fieldName}".`,
    );
  }
  return value.trim();
}

function assertNonEmptyStringArray(value, fieldName, fileName, { allowScalar = false } = {}) {
  const items = allowScalar && typeof value === 'string' ? [value] : value;
  if (
    !Array.isArray(items) ||
    items.length === 0 ||
    items.some((item) => typeof item !== 'string' || item.trim().length === 0)
  ) {
    throw new OperationalError(
      `Language profile "${fileName}" field "${fieldName}" must be a non-empty list of strings.`,
    );
  }
  return items.map((item) => item.trim());
}

/**
 * Load and validate all `lang-*.md` SSoT profiles from `referencesDir`.
 * Throws OperationalError on missing directory, malformed YAML frontmatter,
 * missing required fields, or filename/language mismatches.
 */
export function loadLanguageProfiles(referencesDir = DEFAULT_REFERENCES_DIR) {
  if (!fs.existsSync(referencesDir)) {
    throw new OperationalError(`References directory not found: ${referencesDir}`);
  }

  const entries = fs
    .readdirSync(referencesDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^lang-[a-z0-9-]+\.md$/.test(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  if (entries.length === 0) {
    throw new OperationalError(`No language profile files (lang-*.md) found in ${referencesDir}.`);
  }

  const profiles = [];
  const seenLanguages = new Set();

  for (const entry of entries) {
    const filePath = path.join(referencesDir, entry.name);
    const expectedLang = entry.name.slice('lang-'.length, -'.md'.length);
    const rawText = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    const parsed = parseFrontmatter(rawText);

    if (!parsed.hasFrontmatter || parsed.error || !parsed.data) {
      throw new OperationalError(
        `Invalid frontmatter in language profile "${entry.name}": ${parsed.error ?? 'missing YAML frontmatter'}.`,
      );
    }

    const data = parsed.data;
    const language = assertNonEmptyString(data.language, 'language', entry.name);
    if (language !== expectedLang) {
      throw new OperationalError(
        `Language profile "${entry.name}" declares language "${language}", expected "${expectedLang}".`,
      );
    }
    if (seenLanguages.has(language)) {
      throw new OperationalError(`Duplicate language profile "${language}" in ${referencesDir}.`);
    }
    seenLanguages.add(language);

    const manifests = assertNonEmptyStringArray(data.manifests, 'manifests', entry.name);
    const doctestCmd = assertNonEmptyStringArray(data.doctest_cmd, 'doctest_cmd', entry.name, {
      allowScalar: true,
    });
    const apiDiffTool = assertNonEmptyString(data.api_diff_tool, 'api_diff_tool', entry.name);
    const sbomTool = assertNonEmptyString(data.sbom_tool, 'sbom_tool', entry.name);
    const oidcRegistry = assertNonEmptyString(data.oidc_registry, 'oidc_registry', entry.name);

    profiles.push({
      language,
      manifests,
      doctestCmd,
      apiDiffTool,
      sbomTool,
      oidcRegistry,
      filePath,
    });
  }

  return profiles;
}

/** Look up a loaded profile by canonical language identifier. */
export function getProfileByLanguage(language, profiles = loadLanguageProfiles()) {
  return profiles.find((p) => p.language === language) ?? null;
}

/** Match a repository-relative path against a manifest filename or glob pattern. */
export function matchManifestGlob(relPath, pattern) {
  const posix = toPosixPath(relPath);
  const base = path.posix.basename(posix);
  const normPattern = toPosixPath(pattern).replace(/^\.\//, '');

  const escapeRegex = (str) =>
    str
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '[^/]*')
      .replace(/\?/g, '[^/]');

  const rx = new RegExp(`^${escapeRegex(normPattern)}$`);
  if (normPattern.includes('/')) {
    return rx.test(posix);
  }
  return rx.test(base);
}

/**
 * Parse a command string into `{ binary, args }` supporting single/double quotes
 * without invoking a shell.
 */
export function parseCommandString(commandStr) {
  if (typeof commandStr !== 'string') {
    throw new OperationalError('Command string must be a string.');
  }

  const tokens = [];
  let current = '';
  let quote = null;
  let hasToken = false;

  for (let i = 0; i < commandStr.length; i++) {
    const ch = commandStr[i];
    if (quote) {
      if (ch === '\\' && quote === '"' && i + 1 < commandStr.length) {
        current += commandStr[++i];
      } else if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      hasToken = true;
      continue;
    }

    if (/\s/.test(ch)) {
      if (hasToken) {
        tokens.push(current);
        current = '';
        hasToken = false;
      }
      continue;
    }

    current += ch;
    hasToken = true;
  }

  if (quote) {
    throw new OperationalError(`Unterminated quote in command string: ${commandStr}`);
  }
  if (hasToken) {
    tokens.push(current);
  }
  if (tokens.length === 0) {
    throw new OperationalError('Command string cannot be empty.');
  }

  return {
    binary: tokens[0],
    args: tokens.slice(1),
  };
}

function collectCandidateFiles(cwd, maxDepth, isIgnored) {
  const files = [];

  function visit(currentDir, depth) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (depth >= maxDepth || SKIP_SCAN_DIRS.has(entry.name)) {
          continue;
        }
        const absDir = path.join(currentDir, entry.name);
        const relDir = toPosixPath(path.relative(cwd, absDir));
        if (isIgnored(`${relDir}/`) || isIgnored(relDir)) {
          continue;
        }
        visit(absDir, depth + 1);
      } else if (entry.isFile()) {
        const absFile = path.join(currentDir, entry.name);
        const relFile = toPosixPath(path.relative(cwd, absFile));
        if (!isIgnored(relFile)) {
          files.push(relFile);
        }
      }
    }
  }

  visit(cwd, 0);
  files.sort();
  return files;
}

/**
 * Auto-detect repository languages from manifest globs in `references/lang-*.md`.
 * Scans root and subdirectories up to `maxDepth` (default 2).
 */
export function detectLanguages(
  cwd,
  { referencesDir = DEFAULT_REFERENCES_DIR, maxDepth = 2, isIgnored } = {},
) {
  const profiles = loadLanguageProfiles(referencesDir);
  const ignoreFn = isIgnored ?? loadIgnoreMatchers(cwd);
  const files = collectCandidateFiles(cwd, maxDepth, ignoreFn);

  const detectedSet = new Set();
  const matches = [];

  for (const relFile of files) {
    for (const profile of profiles) {
      for (const pattern of profile.manifests) {
        if (matchManifestGlob(relFile, pattern)) {
          detectedSet.add(profile.language);
          matches.push({
            language: profile.language,
            manifest: pattern,
            file: relFile,
          });
          break;
        }
      }
    }
  }

  if (detectedSet.has('typescript') && detectedSet.has('javascript')) {
    detectedSet.delete('javascript');
  }

  return {
    languages: [...detectedSet].sort(),
    matches,
  };
}
