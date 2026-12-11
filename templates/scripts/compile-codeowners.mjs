#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

function stripComment(raw) {
  let quote = null;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (quote) {
      if (ch === '\\' && quote === '"' && i + 1 < raw.length) {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '#' && (i === 0 || /\s/.test(raw[i - 1]))) {
      return raw.slice(0, i).trim();
    }
  }
  return raw.trim();
}

function unquote(raw) {
  const trimmed = stripComment(raw);
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseInlineList(raw) {
  const inner = raw.slice(1, -1).trim();
  if (!inner) return [];
  const items = [];
  let cur = '';
  let quote = null;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (quote) {
      cur += ch;
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
    } else if (ch === ',') {
      if (cur.trim()) items.push(unquote(cur));
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) items.push(unquote(cur));
  return items;
}

function applyField(item, key, rawVal, onBlockList) {
  const val = rawVal.trim();
  if (key === 'path') {
    item.path = unquote(val);
  } else if (key === 'section') {
    item.section = unquote(val);
  } else if (key === 'owners') {
    if (val === '') {
      item.owners = [];
      onBlockList();
    } else if (val.startsWith('[') && val.endsWith(']')) {
      item.owners = parseInlineList(val);
    } else {
      const single = unquote(val);
      item.owners = single ? [single] : [];
    }
  }
}

function parseAreasYaml(yamlText) {
  const normalized = String(yamlText).replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const result = { areas: [], locks: [] };
  let activeRoot = null;
  let currentItem = null;
  let expectingOwnersList = false;
  let sawKnownRoot = false;

  const commitItem = () => {
    if (!currentItem || !activeRoot) return;
    result[activeRoot].push(currentItem);
    currentItem = null;
    expectingOwnersList = false;
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const cleaned = stripComment(rawLine);
    if (!cleaned) continue;

    const indent = rawLine.match(/^(\s*)/)[1].length;
    if (indent === 0) {
      commitItem();
      const rootMatch = cleaned.match(/^([A-Za-z0-9_-]+)\s*:\s*(\[\s*\])?$/);
      if (!rootMatch || (rootMatch[1] !== 'areas' && rootMatch[1] !== 'locks')) {
        throw new Error(`Unexpected top-level key at line ${i + 1}: expected "areas:" or "locks:".`);
      }
      activeRoot = rootMatch[1];
      sawKnownRoot = true;
      continue;
    }

    if (!activeRoot) {
      throw new Error(`Unexpected indented entry at line ${i + 1}.`);
    }

    const itemStartMatch = rawLine.match(/^\s*-\s+(.*)$/);
    if (itemStartMatch && (!expectingOwnersList || indent <= 2)) {
      commitItem();
      currentItem = { path: '', owners: [], section: '' };
      expectingOwnersList = false;
      const rest = stripComment(itemStartMatch[1]);
      if (rest) {
        const kv = rest.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
        if (!kv) throw new Error(`Malformed item entry at line ${i + 1}.`);
        applyField(currentItem, kv[1], kv[2], () => {
          expectingOwnersList = true;
        });
      }
      continue;
    }

    if (expectingOwnersList && itemStartMatch) {
      const val = unquote(itemStartMatch[1]);
      if (val) currentItem.owners.push(val);
      continue;
    }

    if (!currentItem) {
      throw new Error(`Expected list item under "${activeRoot}:" at line ${i + 1}.`);
    }

    const kvMatch = cleaned.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kvMatch) throw new Error(`Malformed property at line ${i + 1}.`);
    expectingOwnersList = false;
    applyField(currentItem, kvMatch[1], kvMatch[2], () => {
      expectingOwnersList = true;
    });
  }

  commitItem();
  if (!sawKnownRoot) {
    throw new Error('areas.yaml must declare at least "areas:" or "locks:".');
  }
  for (const item of [...result.areas, ...result.locks]) {
    if (!item.path || item.owners.length === 0) {
      throw new Error('Every areas.yaml entry requires non-empty "path" and "owners".');
    }
  }
  return result;
}

function compileCodeowners({ areas = [], locks = [], sourcePath = '.github/areas.yaml' }) {
  const lines = [
    `# Generated from ${sourcePath} — do not edit manually.`,
    '',
  ];
  let lastSection = null;
  for (const area of areas) {
    const section = area.section || '';
    if (section && section !== lastSection) {
      if (lines[lines.length - 1] !== '') lines.push('');
      lines.push(`# ${section}`);
      lastSection = section;
    } else if (!section && lastSection !== null) {
      if (lines[lines.length - 1] !== '') lines.push('');
      lastSection = null;
    }
    lines.push(`${area.path} ${area.owners.join(' ')}`);
  }
  if (locks.length > 0) {
    if (lines[lines.length - 1] !== '') lines.push('');
    lines.push('# Governance locks (last-match wins)');
    for (const lock of locks) {
      lines.push(`${lock.path} ${lock.owners.join(' ')}`);
    }
  }
  lines.push('');
  return lines.join('\n');
}

const AREAS_CANDIDATES = [
  '.github/areas.yaml',
  '.github/ownership/areas.yaml',
  '.github/codeowners/areas.yaml',
];

function resolveContained(rootDir, relPath) {
  const absRoot = path.resolve(rootDir);
  const absTarget = path.resolve(absRoot, relPath);
  const rel = path.relative(absRoot, absTarget);
  if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    return null;
  }
  let realRoot;
  try {
    if (fs.lstatSync(absRoot).isSymbolicLink()) return null;
    realRoot = fs.realpathSync(absRoot);
  } catch (err) {
    if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR' || err.code === 'ENAMETOOLONG')) {
      return null;
    }
    throw err;
  }
  const segments = rel.split(path.sep).filter(Boolean);
  let cur = absRoot;
  for (const seg of segments) {
    cur = path.join(cur, seg);
    let st;
    try {
      st = fs.lstatSync(cur);
    } catch (err) {
      if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR' || err.code === 'ENAMETOOLONG')) {
        break;
      }
      throw err;
    }
    if (st.isSymbolicLink()) return null;
    const realCur = fs.realpathSync(cur);
    if (realCur !== realRoot && !realCur.startsWith(`${realRoot}${path.sep}`)) {
      return null;
    }
  }
  return absTarget;
}

function findAreasSource(cwd) {
  for (const rel of AREAS_CANDIDATES) {
    const abs = resolveContained(cwd, rel);
    if (abs && fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      return { rel, abs };
    }
  }
  return null;
}

function main() {
  const checkOnly = process.argv.includes('--check');
  const cwd = process.cwd();
  const source = findAreasSource(cwd);
  const codeownersPath = resolveContained(cwd, '.github/CODEOWNERS');

  if (!codeownersPath) {
    console.error('compile-codeowners: refusing symlinked or escaped .github/CODEOWNERS path');
    process.exit(2);
  }

  if (!source) {
    console.error(
      `compile-codeowners: missing areas file (checked ${AREAS_CANDIDATES.join(', ')})`,
    );
    process.exit(2);
  }

  let compiled;
  try {
    const parsed = parseAreasYaml(fs.readFileSync(source.abs, 'utf8'));
    compiled = compileCodeowners({ ...parsed, sourcePath: source.rel });
  } catch (err) {
    console.error(`compile-codeowners: ${err.message}`);
    process.exit(2);
  }

  if (checkOnly) {
    if (!fs.existsSync(codeownersPath) || !fs.statSync(codeownersPath).isFile()) {
      console.error('compile-codeowners: .github/CODEOWNERS does not exist');
      process.exit(1);
    }
    const current = fs.readFileSync(codeownersPath, 'utf8').replace(/\r\n/g, '\n');
    if (current !== compiled) {
      console.error(`compile-codeowners: .github/CODEOWNERS is out of sync with ${source.rel}`);
      process.exit(1);
    }
    console.log('compile-codeowners: .github/CODEOWNERS is in sync');
    process.exit(0);
  }

  if (fs.existsSync(codeownersPath) && fs.statSync(codeownersPath).isDirectory()) {
    console.error(
      'compile-codeowners: .github/CODEOWNERS resolves to a directory (case-insensitive collision with .github/codeowners/). Move areas.yaml to .github/areas.yaml.',
    );
    process.exit(2);
  }

  fs.mkdirSync(path.dirname(codeownersPath), { recursive: true });
  fs.writeFileSync(codeownersPath, compiled, 'utf8');
  console.log(`compile-codeowners: wrote .github/CODEOWNERS from ${source.rel}`);
}

main();
