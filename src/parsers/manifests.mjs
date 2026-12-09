import fs from 'node:fs';
import path from 'node:path';

function readTextSafe(filePath) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    return null;
  }
  return fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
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
  const raw = readTextSafe(path.join(cwd, filename));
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
  const raw = readTextSafe(path.join(cwd, 'Cargo.toml'));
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
  const raw = readTextSafe(path.join(cwd, 'pyproject.toml'));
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
      if (!expression) expression = parseInlineTableField(rawLic, 'text');
      licenseFile = parseInlineTableField(rawLic, 'file');
    } else if (!expression) {
      expression = unquoteTomlString(rawLic);
    }
  }

  if (projectLicense) {
    if (!expression && projectLicense.has('text')) {
      expression = unquoteTomlString(projectLicense.get('text'));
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
  return xml.replace(/<!--[\s\S]*?-->/g, '');
}

function extractXmlTag(xml, tagName) {
  const m = xml.match(new RegExp(`<${tagName}>\\s*([^<]+?)\\s*</${tagName}>`, 'i'));
  return m ? m[1].trim() : null;
}

function parseCsharpManifests(cwd) {
  const entries = fs.readdirSync(cwd, { withFileTypes: true });
  const candidates = entries
    .filter(
      (e) =>
        e.isFile() &&
        (e.name.toLowerCase().endsWith('.csproj') || e.name === 'Directory.Build.props'),
    )
    .map((e) => e.name)
    .sort();

  const results = [];
  for (const filename of candidates) {
    const raw = readTextSafe(path.join(cwd, filename));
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
  const raw = readTextSafe(path.join(cwd, 'pom.xml'));
  if (raw === null) return null;
  const cleaned = stripXmlComments(raw);
  const licensesBlock = cleaned.match(/<licenses>([\s\S]*?)<\/licenses>/i);
  if (!licensesBlock) return null;

  const names = [];
  for (const match of licensesBlock[1].matchAll(/<license>[\s\S]*?<name>\s*([^<]+?)\s*<\/name>[\s\S]*?<\/license>/gi)) {
    const name = match[1].trim();
    if (name) names.push(name);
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
  const raw = readTextSafe(path.join(cwd, 'REUSE.toml'));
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
