import fs from 'node:fs';
import path from 'node:path';
import { readContainedTextFile, resolveContainedPath } from '../utils.mjs';
import { loadLicenseCatalog, parseSpdxExpression } from './spdx.mjs';

const HUMAN_NAME_ALIASES = new Map([
  ['the apache software license, version 2.0', 'Apache-2.0'],
  ['the apache license, version 2.0', 'Apache-2.0'],
  ['apache license, version 2.0', 'Apache-2.0'],
  ['the mit license', 'MIT'],
  ['mit license', 'MIT'],
  ['the 3-clause bsd license', 'BSD-3-Clause'],
  ['the 2-clause bsd license', 'BSD-2-Clause'],
]);

function normalizeHumanLicenseName(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;
  const catalog = loadLicenseCatalog();
  if (parseSpdxExpression(trimmed, catalog).ok) {
    return trimmed;
  }
  const alias = HUMAN_NAME_ALIASES.get(trimmed.toLowerCase());
  if (alias) return alias;

  const byName = catalog.licenses?.find(
    (entry) => entry.name.toLowerCase() === trimmed.toLowerCase(),
  );
  if (byName) return byName.id;

  const normalized = trimmed.toLowerCase().replace(/\s+/g, ' ');
  for (const entry of catalog.licenses ?? []) {
    if (!entry.fingerprints || entry.fingerprints.length === 0) continue;
    if (entry.fingerprints.every((fp) => normalized.includes(fp.toLowerCase()))) {
      return entry.id;
    }
  }
  return trimmed;
}

function stripTomlComment(line) {
  let quote = null;
  let escaped = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (quote === '"' && ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === '"' || ch === "'") {
      if (quote === ch) quote = null;
      else if (quote === null) quote = ch;
      continue;
    }
    if (ch === '#' && quote === null) {
      return line.slice(0, i);
    }
  }
  return line;
}

function unquoteTomlString(raw) {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return null;
}

function hasUnquotedChar(text, targetChar) {
  let quote = null;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (quote === '"' && ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === '"' || ch === "'") {
      if (quote === ch) quote = null;
      else if (quote === null) quote = ch;
      continue;
    }
    if (ch === targetChar && quote === null) {
      return true;
    }
  }
  return false;
}

function parseTomlSections(content) {
  const sections = new Map();
  let current = '';
  let pendingKey = null;
  let pendingVal = '';
  const lines = content.split(/\r?\n/);

  for (let idx = 0; idx < lines.length; idx++) {
    const cleaned = stripTomlComment(lines[idx]).trim();
    if (!cleaned) continue;

    if (pendingKey !== null) {
      pendingVal += ` ${cleaned}`;
      if (hasUnquotedChar(cleaned, ']')) {
        if (!sections.has(current)) sections.set(current, new Map());
        sections.get(current).set(pendingKey, pendingVal);
        pendingKey = null;
        pendingVal = '';
      }
      continue;
    }

    const arrayHeader = cleaned.match(/^\[\[([^\]]+)\]\]$/);
    if (arrayHeader) {
      current = `[[${arrayHeader[1].trim()}]]`;
      continue;
    }

    const tableHeader = cleaned.match(/^\[([^\]]+)\]$/);
    if (tableHeader) {
      current = tableHeader[1].trim();
      continue;
    }

    const eqIdx = cleaned.indexOf('=');
    if (eqIdx === -1) continue;
    const key = cleaned.slice(0, eqIdx).trim();
    const val = cleaned.slice(eqIdx + 1).trim();

    if (val.startsWith('[') && !hasUnquotedChar(val.slice(1), ']')) {
      pendingKey = key;
      pendingVal = val;
      continue;
    }

    if (!sections.has(current)) sections.set(current, new Map());
    sections.get(current).set(key, val);
  }
  return sections;
}

function parseJsonLicense(cwd, filename, ecosystem) {
  const raw = readContainedTextFile(cwd, filename);
  if (raw === null) return null;
  try {
    const data = JSON.parse(raw);
    if (data && typeof data.license === 'string' && data.license.trim()) {
      return {
        file: filename,
        ecosystem,
        expression: data.license.trim(),
        licenseFile: null,
      };
    }
  } catch {
    return null;
  }
  return null;
}

function parseCargoManifest(cwd) {
  const raw = readContainedTextFile(cwd, 'Cargo.toml');
  if (raw === null) return null;
  const sections = parseTomlSections(raw);
  const pkg = sections.get('package');
  if (!pkg) return null;

  const expression = pkg.has('license') ? unquoteTomlString(pkg.get('license')) : null;
  const licenseFile = pkg.has('license-file') ? unquoteTomlString(pkg.get('license-file')) : null;
  if (!expression && !licenseFile) return null;

  return {
    file: 'Cargo.toml',
    ecosystem: 'rust',
    expression: expression || null,
    licenseFile: licenseFile || null,
  };
}

function parseInlineTableField(inlineText, fieldName) {
  const m = inlineText.match(new RegExp(`\\b${fieldName}\\s*=\\s*("[^"]*"|'[^']*')`));
  return m ? m[1].slice(1, -1).trim() : null;
}

function parsePyprojectManifest(cwd) {
  const raw = readContainedTextFile(cwd, 'pyproject.toml');
  if (raw === null) return null;
  const sections = parseTomlSections(raw);
  const project = sections.get('project');
  const projectLicense = sections.get('project.license');

  let expression = null;
  let licenseFile = null;
  let licenseFiles = null;

  if (project?.has('license-expression')) {
    expression = unquoteTomlString(project.get('license-expression'));
  }

  if (project?.has('license-files')) {
    const rawFiles = project.get('license-files');
    const items = rawFiles.startsWith('[')
      ? extractTomlQuotedStrings(rawFiles)
      : [unquoteTomlString(rawFiles)].filter(Boolean);
    if (items.length > 0) {
      licenseFiles = items;
    }
  }

  if (project?.has('license')) {
    const rawLic = project.get('license');
    if (rawLic.startsWith('{')) {
      if (!expression) {
        const textVal = parseInlineTableField(rawLic, 'text');
        if (textVal) expression = normalizeHumanLicenseName(textVal);
      }
      licenseFile = parseInlineTableField(rawLic, 'file');
    } else if (!expression) {
      expression = unquoteTomlString(rawLic);
    }
  }

  if (projectLicense) {
    if (!expression && projectLicense.has('text')) {
      const textVal = unquoteTomlString(projectLicense.get('text'));
      if (textVal) expression = normalizeHumanLicenseName(textVal);
    }
    if (!licenseFile && projectLicense.has('file')) {
      licenseFile = unquoteTomlString(projectLicense.get('file'));
    }
  }

  if (!expression && !licenseFile && !licenseFiles) return null;
  return {
    file: 'pyproject.toml',
    ecosystem: 'python',
    expression: expression || null,
    licenseFile: licenseFile || null,
    ...(licenseFiles ? { licenseFiles } : {}),
  };
}

function stripXmlComments(xml) {
  let out = '';
  let pos = 0;
  while (pos < xml.length) {
    const start = xml.indexOf('<!--', pos);
    if (start === -1) {
      out += xml.slice(pos);
      break;
    }
    const end = xml.indexOf('-->', start + 4);
    if (end === -1) {
      out += xml.slice(pos);
      break;
    }
    out += xml.slice(pos, start);
    pos = end + 3;
  }
  return out;
}

function findAllXmlTagBodies(xml, tagName) {
  const lower = xml.toLowerCase();
  const openTag = `<${tagName.toLowerCase()}>`;
  const closeTag = `</${tagName.toLowerCase()}>`;
  const results = [];
  let pos = 0;
  while (pos < lower.length) {
    const start = lower.indexOf(openTag, pos);
    if (start === -1) break;
    const bodyStart = start + openTag.length;
    const end = lower.indexOf(closeTag, bodyStart);
    if (end === -1) break;
    results.push(xml.slice(bodyStart, end));
    pos = end + closeTag.length;
  }
  return results;
}

function extractXmlTag(xml, tagName) {
  const bodies = findAllXmlTagBodies(xml, tagName);
  for (const body of bodies) {
    if (!body.includes('<') && body.trim()) {
      return body.trim();
    }
  }
  return null;
}

function parseCsharpManifests(cwd) {
  const safeCwd = resolveContainedPath(cwd, '.');
  if (!safeCwd) return [];
  const entries = fs.readdirSync(safeCwd, { withFileTypes: true });
  const candidates = entries
    .filter(
      (e) =>
        e.isFile() &&
        !e.isSymbolicLink() &&
        (e.name.toLowerCase().endsWith('.csproj') || e.name === 'Directory.Build.props'),
    )
    .map((e) => e.name)
    .sort();

  const results = [];
  for (const filename of candidates) {
    const raw = readContainedTextFile(cwd, filename);
    if (raw === null) continue;
    const cleaned = stripXmlComments(raw);
    const expression = extractXmlTag(cleaned, 'PackageLicenseExpression');
    const licenseFile = extractXmlTag(cleaned, 'PackageLicenseFile');
    if (!expression && !licenseFile) continue;
    results.push({
      file: filename,
      ecosystem: 'csharp',
      expression: expression || null,
      licenseFile: licenseFile || null,
    });
  }
  return results;
}

function parsePomManifest(cwd) {
  const raw = readContainedTextFile(cwd, 'pom.xml');
  if (raw === null) return null;
  const cleaned = stripXmlComments(raw);
  const licensesBlocks = findAllXmlTagBodies(cleaned, 'licenses');
  if (licensesBlocks.length === 0) return null;

  const names = [];
  for (const licenseBody of findAllXmlTagBodies(licensesBlocks[0], 'license')) {
    const rawName = extractXmlTag(licenseBody, 'name');
    if (rawName) {
      const normalized = normalizeHumanLicenseName(rawName);
      if (normalized) names.push(normalized);
    }
  }
  if (names.length === 0) return null;

  return {
    file: 'pom.xml',
    ecosystem: 'java',
    expression: names.join(' OR '),
    licenseFile: null,
  };
}

/**
 * Parse license declarations from root-level ecosystem manifests across 7 languages.
 * Go projects rely on root LICENSE* and emit no manifest entry.
 */
export function parseRootManifestLicenses(cwd) {
  const results = [];

  for (const item of [
    parseJsonLicense(cwd, 'package.json', 'typescript'),
    parseCargoManifest(cwd),
    parsePyprojectManifest(cwd),
    ...parseCsharpManifests(cwd),
    parsePomManifest(cwd),
    parseJsonLicense(cwd, 'vcpkg.json', 'cpp'),
  ]) {
    if (item) results.push(item);
  }

  results.sort((a, b) => a.file.localeCompare(b.file));
  return results;
}

function extractTomlQuotedStrings(text) {
  const out = [];
  for (const m of text.matchAll(/"([^"]*)"|'([^']*)'/g)) {
    const val = (m[1] ?? m[2] ?? '').trim();
    if (val) out.push(val);
  }
  return out;
}

/**
 * Parse root REUSE.toml metadata (version and [[annotations]]) read-only without crawling source files.
 */
export function parseReuseToml(cwd) {
  const raw = readContainedTextFile(cwd, 'REUSE.toml');
  if (raw === null) {
    return { exists: false, version: null, annotations: [] };
  }

  let version = null;
  const annotations = [];
  let current = null;
  let collectingArrayFor = null;
  let arrayBuffer = '';

  const lines = raw.split(/\r?\n/);
  for (let idx = 0; idx < lines.length; idx++) {
    const cleaned = stripTomlComment(lines[idx]).trim();
    if (!cleaned) continue;

    if (collectingArrayFor) {
      arrayBuffer += ` ${cleaned}`;
      if (hasUnquotedChar(cleaned, ']')) {
        if (collectingArrayFor === 'path' && current) {
          current.paths.push(...extractTomlQuotedStrings(arrayBuffer));
        }
        collectingArrayFor = null;
        arrayBuffer = '';
      }
      continue;
    }

    if (/^\[\[annotations\]\]$/.test(cleaned)) {
      current = { line: idx + 1, paths: [], spdx: null };
      annotations.push(current);
      continue;
    }

    if (/^\[/.test(cleaned)) {
      current = null;
      continue;
    }

    const eqIdx = cleaned.indexOf('=');
    if (eqIdx === -1) continue;
    const key = cleaned.slice(0, eqIdx).trim();
    const val = cleaned.slice(eqIdx + 1).trim();

    if (!current && key === 'version') {
      const num = Number(val);
      version = Number.isInteger(num) ? num : null;
      continue;
    }

    if (!current) continue;

    if (key === 'path') {
      if (val.startsWith('[')) {
        if (hasUnquotedChar(val.slice(1), ']')) {
          current.paths.push(...extractTomlQuotedStrings(val));
        } else {
          collectingArrayFor = 'path';
          arrayBuffer = val;
        }
      } else {
        const single = unquoteTomlString(val);
        if (single) current.paths.push(single);
      }
    } else if (key === 'SPDX-License-Identifier') {
      const spdx = unquoteTomlString(val);
      current.spdx = spdx || null;
    }
  }

  return { exists: true, version, annotations };
}
