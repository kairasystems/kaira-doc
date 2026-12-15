import fs from 'node:fs';
import path from 'node:path';
import { loadIgnoreMatchers } from '../config.mjs';
import { EXIT_CLEAN, EXIT_VIOLATION, OperationalError, toPosixPath } from '../findings.mjs';
import { parseFrontmatter } from '../parsers/frontmatter.mjs';
import { extractAtxHeading, readContainedTextFile, resolveContainedPath } from '../utils.mjs';

function extractTitle(raw, fallback) {
  const parsed = parseFrontmatter(raw);
  const body = parsed.body ?? raw;
  for (const line of body.replace(/\r\n/g, '\n').split('\n')) {
    const h = extractAtxHeading(line);
    if (h) return h;
  }
  return fallback;
}

function collectDocs(cwd, isIgnored) {
  const docsAbs = resolveContainedPath(cwd, 'docs');
  if (!docsAbs || !fs.existsSync(docsAbs) || !fs.statSync(docsAbs).isDirectory()) {
    return [];
  }
  const files = [];
  function visit(dirAbs, relDir) {
    for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const rel = toPosixPath(path.posix.join(relDir, entry.name));
      if (rel === 'docs/adr/superseded' || rel.startsWith('docs/adr/superseded/')) continue;
      if (isIgnored(`${rel}/`) || isIgnored(rel)) continue;
      const abs = resolveContainedPath(cwd, rel);
      if (!abs) continue;
      if (entry.isDirectory()) {
        visit(abs, rel);
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        files.push(rel);
      }
    }
  }
  visit(docsAbs, 'docs');
  return files.sort();
}

const INTERNAL_DOC_PREFIXES = [
  'docs/compliance/',
  'docs/runbooks/',
  'docs/security/',
  'docs/postmortems/',
];

function isInternalDocPath(rel) {
  return INTERNAL_DOC_PREFIXES.some((prefix) => rel.startsWith(prefix));
}

/** Deterministically render /llms.txt from verified repository documentation and active ADRs. */
export function renderLlmsTxt(cwd) {
  const isIgnored = loadIgnoreMatchers(cwd);
  let projectName = path.basename(path.resolve(cwd));
  let description = 'Repository documentation and architectural reference index.';

  const pkgRaw = readContainedTextFile(cwd, 'package.json');
  if (pkgRaw) {
    let pkg;
    try {
      pkg = JSON.parse(pkgRaw);
    } catch (err) {
      throw new OperationalError(`Malformed package.json while rendering llms.txt: ${err.message}`);
    }
    if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) {
      throw new OperationalError('Invalid package.json while rendering llms.txt: expected a JSON object.');
    }
    if (typeof pkg.name === 'string' && pkg.name.trim()) projectName = pkg.name.trim();
    if (typeof pkg.description === 'string' && pkg.description.trim()) description = pkg.description.trim();
  }

  const sections = {
    Core: [],
    Tutorials: [],
    'How-To Guides': [],
    Reference: [],
    Explanation: [],
    'Architecture Decision Records': [],
  };

  for (const coreFile of ['README.md', 'ARCHITECTURE.md', 'GLOSSARY.md', 'CONSTRAINTS.md', 'CONTRIBUTING.md', 'SECURITY.md', 'CHANGELOG.md']) {
    const raw = readContainedTextFile(cwd, coreFile);
    if (raw !== null) {
      sections.Core.push(`- [${extractTitle(raw, coreFile)}](${coreFile})`);
    }
  }

  for (const rel of collectDocs(cwd, isIgnored)) {
    if (isInternalDocPath(rel)) continue;
    const raw = readContainedTextFile(cwd, rel);
    if (raw === null) continue;
    const fm = parseFrontmatter(raw);
    if (fm.data?.audience === 'internal') continue;
    const title = extractTitle(raw, rel);
    if (rel.startsWith('docs/adr/')) {
      if (rel.toLowerCase() === 'docs/adr/readme.md') continue;
      sections['Architecture Decision Records'].push(`- [${title}](${rel})`);
      continue;
    }
    const quad = fm.data?.diataxis;
    if (quad === 'tutorial') sections.Tutorials.push(`- [${title}](${rel})`);
    else if (quad === 'how-to') sections['How-To Guides'].push(`- [${title}](${rel})`);
    else if (quad === 'reference') sections.Reference.push(`- [${title}](${rel})`);
    else if (quad === 'explanation') sections.Explanation.push(`- [${title}](${rel})`);
  }

  const lines = [`# ${projectName}`, '', `> ${description}`];
  for (const [heading, items] of Object.entries(sections)) {
    if (items.length === 0) continue;
    lines.push('', `## ${heading}`, '', ...items);
  }
  return `${lines.join('\n')}\n`;
}

/** Execute `doc-guard sync [--llms] [--check]`. */
export function runSyncCommand(options, { cwd, stdout }) {
  const targetRel = 'llms.txt';
  const targetAbs = resolveContainedPath(cwd, targetRel);
  if (!targetAbs) {
    throw new OperationalError('Refusing llms.txt access through symbolic link or outside repository root.');
  }

  const expected = renderLlmsTxt(cwd);
  if (options.check) {
    const actual = readContainedTextFile(cwd, targetRel);
    if (actual === null || actual.replace(/\r\n/g, '\n') !== expected) {
      stdout('doc-guard sync: llms.txt is missing or out of sync. Run "doc-guard sync --llms".\n');
      return EXIT_VIOLATION;
    }
    stdout('doc-guard sync: llms.txt is in sync.\n');
    return EXIT_CLEAN;
  }

  fs.writeFileSync(targetAbs, expected, 'utf8');
  stdout('doc-guard sync: wrote llms.txt\n');
  return EXIT_CLEAN;
}
