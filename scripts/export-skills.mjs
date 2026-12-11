#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SUPPORTED_CLIENTS = Object.freeze({
  agents: '.agents/skills',
  claude: '.claude/skills',
  gemini: '.gemini/skills',
  github: '.github/skills',
});

const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.pdf',
  '.wasm',
  '.woff',
  '.woff2',
]);

const SHARED_REF_RX = /(?:\.\.\/){2}(references|templates)\/([A-Za-z0-9_./-]+)/g;
const MARKDOWN_LINK_RX = /!?\[(?:[^[\]]|\[[^\]]*\])*\]\(([^)]+)\)/g;

export class ExportCliError extends Error {
  constructor(message, exitCode = 2) {
    super(message);
    this.name = 'ExportCliError';
    this.exitCode = exitCode;
  }
}

/** Resolve the client-specific skill root relative to targetRoot. */
export function resolveClientDir(targetRoot, client) {
  const rel = SUPPORTED_CLIENTS[client];
  if (!rel) {
    throw new ExportCliError(
      `Unsupported client "${client}". Expected one of: ${Object.keys(SUPPORTED_CLIENTS).join(', ')}.`,
      2,
    );
  }
  return path.join(targetRoot, rel);
}

function normalizeTextToLf(rawText) {
  const withoutBom = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  return withoutBom.replace(/\r\n/g, '\n');
}

function readNormalizedFileBuffer(absPath) {
  const ext = path.extname(absPath).toLowerCase();
  if (BINARY_EXTENSIONS.has(ext)) {
    return fs.readFileSync(absPath);
  }
  const text = normalizeTextToLf(fs.readFileSync(absPath, 'utf8'));
  return Buffer.from(text, 'utf8');
}

function discoverPluginSkills(sourceRoot) {
  const skillsRoot = path.join(sourceRoot, 'skills');
  if (!fs.existsSync(skillsRoot) || !fs.statSync(skillsRoot).isDirectory()) {
    throw new ExportCliError(`Skills directory not found at ${skillsRoot}`, 2);
  }
  return fs
    .readdirSync(skillsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(skillsRoot, entry.name, 'SKILL.md')))
    .map((entry) => entry.name)
    .sort();
}

function assertContainedSource(sourceRoot, targetPath, label) {
  let realSource;
  try {
    const rootStat = fs.lstatSync(sourceRoot);
    if (rootStat.isSymbolicLink()) {
      throw new ExportCliError(`Refusing symlinked source root: ${sourceRoot}`, 2);
    }
    realSource = fs.realpathSync(sourceRoot);
  } catch (err) {
    if (err instanceof ExportCliError) throw err;
    throw new ExportCliError(`Invalid source root: ${sourceRoot}`, 2);
  }

  let lstat;
  try {
    lstat = fs.lstatSync(targetPath);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      throw new ExportCliError(`Source path not found: ${label}`, 2);
    }
    throw err;
  }
  if (lstat.isSymbolicLink()) {
    throw new ExportCliError(`Refusing symbolic link in source: ${label}`, 2);
  }
  const realTarget = fs.realpathSync(targetPath);
  if (realTarget !== realSource && !realTarget.startsWith(`${realSource}${path.sep}`)) {
    throw new ExportCliError(`Refusing source path outside root: ${label}`, 2);
  }
}

function collectDirectoryFiles(dirAbs, baseRelPosix, fileMap, sourceRoot) {
  assertContainedSource(sourceRoot, dirAbs, baseRelPosix);
  for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    const childAbs = path.join(dirAbs, entry.name);
    const childRel = path.posix.join(baseRelPosix, entry.name);
    if (entry.isSymbolicLink()) {
      throw new ExportCliError(`Refusing symbolic link in source asset: ${childRel}`, 2);
    }
    if (entry.isDirectory()) {
      collectDirectoryFiles(childAbs, childRel, fileMap, sourceRoot);
    } else if (entry.isFile()) {
      assertContainedSource(sourceRoot, childAbs, childRel);
      fileMap.set(childRel, readNormalizedFileBuffer(childAbs));
    }
  }
}

function resolveSharedAsset(sourceRoot, rootKind, relSubpath, fileMap, pendingMarkdown) {
  const cleanRel = relSubpath.replace(/\/+$/, '');
  const allowedBase = path.resolve(sourceRoot, rootKind);
  const absTarget = path.resolve(allowedBase, cleanRel);

  if (absTarget !== allowedBase && !absTarget.startsWith(`${allowedBase}${path.sep}`)) {
    throw new ExportCliError(`Refusing path outside ${rootKind}/: ${relSubpath}`, 2);
  }
  assertContainedSource(sourceRoot, allowedBase, `${rootKind}/`);
  assertContainedSource(allowedBase, absTarget, `${rootKind}/${cleanRel}`);

  const stat = fs.statSync(absTarget);
  const destRel = `${rootKind}/${cleanRel}`;
  if (stat.isDirectory()) {
    const before = [...fileMap.keys()];
    collectDirectoryFiles(absTarget, destRel, fileMap, allowedBase);
    for (const key of fileMap.keys()) {
      if (!before.includes(key) && key.endsWith('.md')) {
        pendingMarkdown.push(key);
      }
    }
  } else if (stat.isFile()) {
    if (!fileMap.has(destRel)) {
      fileMap.set(destRel, readNormalizedFileBuffer(absTarget));
      if (destRel.endsWith('.md')) {
        pendingMarkdown.push(destRel);
      }
    }
  }
}

function buildSkillBundle(sourceRoot, skillName) {
  const skillDir = path.join(sourceRoot, 'skills', skillName);
  const skillMdAbs = path.join(skillDir, 'SKILL.md');
  if (!fs.existsSync(skillMdAbs)) {
    throw new ExportCliError(`Skill not found: ${skillName}`, 2);
  }
  assertContainedSource(sourceRoot, skillMdAbs, `skills/${skillName}/SKILL.md`);

  const fileMap = new Map();
  const pendingMarkdown = [];
  const rawSkillMd = normalizeTextToLf(fs.readFileSync(skillMdAbs, 'utf8'));

  SHARED_REF_RX.lastIndex = 0;
  let match;
  while ((match = SHARED_REF_RX.exec(rawSkillMd)) !== null) {
    resolveSharedAsset(sourceRoot, match[1], match[2], fileMap, pendingMarkdown);
  }

  const visitedMd = new Set();
  while (pendingMarkdown.length > 0) {
    const mdRel = pendingMarkdown.pop();
    if (visitedMd.has(mdRel)) continue;
    visitedMd.add(mdRel);

    const mdContent = fileMap.get(mdRel)?.toString('utf8') ?? '';
    MARKDOWN_LINK_RX.lastIndex = 0;
    let linkMatch;
    while ((linkMatch = MARKDOWN_LINK_RX.exec(mdContent)) !== null) {
      const target = linkMatch[1].trim().split('#')[0].split('?')[0];
      if (!target || /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|\/\/)/.test(target)) continue;

      const resolvedRel = path.posix.normalize(path.posix.join(path.posix.dirname(mdRel), target));
      const slashIdx = resolvedRel.indexOf('/');
      if (slashIdx === -1) continue;
      const rootKind = resolvedRel.slice(0, slashIdx);
      const subRel = resolvedRel.slice(slashIdx + 1);
      if ((rootKind === 'references' || rootKind === 'templates') && subRel) {
        resolveSharedAsset(sourceRoot, rootKind, subRel, fileMap, pendingMarkdown);
      }
    }
  }

  for (const sub of ['references', 'templates', 'scripts']) {
    const subAbs = path.join(skillDir, sub);
    let subLstat;
    try {
      subLstat = fs.lstatSync(subAbs);
    } catch (err) {
      if (err && err.code === 'ENOENT') continue;
      throw err;
    }
    if (subLstat.isSymbolicLink()) {
      throw new ExportCliError(`Refusing symbolic link in skill subdir: skills/${skillName}/${sub}`, 2);
    }
    if (subLstat.isDirectory()) {
      collectDirectoryFiles(subAbs, sub, fileMap, sourceRoot);
    }
  }

  const rewrittenSkillMd = rawSkillMd.replace(SHARED_REF_RX, (_, kind, rel) => `${kind}/${rel}`);
  fileMap.set('SKILL.md', Buffer.from(rewrittenSkillMd, 'utf8'));

  return fileMap;
}

function listFilesRecursive(dirAbs, baseRel = '') {
  if (!fs.existsSync(dirAbs)) return [];
  const files = [];
  for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    const rel = baseRel ? path.posix.join(baseRel, entry.name) : entry.name;
    const full = path.join(dirAbs, entry.name);
    if (entry.isSymbolicLink()) {
      files.push(`__symlink__:${rel}`);
    } else if (entry.isDirectory()) {
      files.push(...listFilesRecursive(full, rel));
    } else if (entry.isFile()) {
      files.push(rel);
    }
  }
  return files.sort();
}

function assertNoSymlinkEscape(rootAbs, targetAbs) {
  let realRoot;
  try {
    const rootStat = fs.lstatSync(rootAbs);
    if (rootStat.isSymbolicLink()) {
      throw new ExportCliError(`Refusing destination symbolic link root: ${rootAbs}`, 2);
    }
    realRoot = fs.realpathSync(rootAbs);
  } catch (err) {
    if (err && err.code === 'ENOENT') return;
    throw err;
  }
  const absRoot = path.resolve(rootAbs);
  const absTarget = path.resolve(targetAbs);
  const rel = path.relative(absRoot, absTarget);
  if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    throw new ExportCliError(`Destination escapes target root: ${targetAbs}`, 2);
  }

  let cur = absRoot;
  for (const seg of rel.split(path.sep).filter(Boolean)) {
    cur = path.join(cur, seg);
    let lstat;
    try {
      lstat = fs.lstatSync(cur);
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        break;
      }
      throw err;
    }
    if (lstat.isSymbolicLink()) {
      throw new ExportCliError(`Refusing destination symbolic link: ${cur}`, 2);
    }
    const realCur = fs.realpathSync(cur);
    if (realCur !== realRoot && !realCur.startsWith(`${realRoot}${path.sep}`)) {
      throw new ExportCliError(`Destination escapes target root: ${cur}`, 2);
    }
  }
}

/**
 * Bundle self-contained skill distributions for one or more target clients.
 * When check=true, verifies target files byte-for-byte without writing.
 */
export function exportSkills({
  sourceRoot,
  targetRoot = sourceRoot,
  clients = Object.keys(SUPPORTED_CLIENTS),
  skills = null,
  clean = true,
  check = false,
}) {
  const availableSkills = discoverPluginSkills(sourceRoot);
  const selectedSkills = skills && skills.length > 0 ? [...skills] : availableSkills;

  for (const skill of selectedSkills) {
    if (!availableSkills.includes(skill)) {
      throw new ExportCliError(
        `Unknown skill "${skill}". Available skills: ${availableSkills.join(', ')}.`,
        2,
      );
    }
  }

  const selectedClients = clients && clients.length > 0 ? [...clients] : Object.keys(SUPPORTED_CLIENTS);
  for (const client of selectedClients) {
    resolveClientDir(targetRoot, client);
  }

  const drifted = [];
  let writtenFiles = 0;

  for (const skillName of selectedSkills) {
    const bundle = buildSkillBundle(sourceRoot, skillName);

    for (const client of selectedClients) {
      const clientDir = resolveClientDir(targetRoot, client);
      const destSkillDir = path.join(clientDir, skillName);

      if (check) {
        assertNoSymlinkEscape(targetRoot, destSkillDir);
        if (!fs.existsSync(destSkillDir) || fs.lstatSync(destSkillDir).isSymbolicLink() || !fs.statSync(destSkillDir).isDirectory()) {
          drifted.push(`${SUPPORTED_CLIENTS[client]}/${skillName}/`);
          continue;
        }
        const existingFiles = listFilesRecursive(destSkillDir);
        const expectedFiles = [...bundle.keys()].sort();
        if (JSON.stringify(existingFiles) !== JSON.stringify(expectedFiles)) {
          drifted.push(`${SUPPORTED_CLIENTS[client]}/${skillName}/`);
          continue;
        }
        for (const rel of expectedFiles) {
          const actualBuf = fs.readFileSync(path.join(destSkillDir, rel));
          const expectedBuf = bundle.get(rel);
          if (!actualBuf.equals(expectedBuf)) {
            drifted.push(`${SUPPORTED_CLIENTS[client]}/${skillName}/${rel}`);
          }
        }
        continue;
      }

      fs.mkdirSync(targetRoot, { recursive: true });
      assertNoSymlinkEscape(targetRoot, destSkillDir);
      if (clean && fs.existsSync(destSkillDir)) {
        fs.rmSync(destSkillDir, { recursive: true, force: true });
      }

      for (const [rel, buf] of bundle.entries()) {
        const destFile = path.join(destSkillDir, rel);
        assertNoSymlinkEscape(targetRoot, destFile);
        fs.mkdirSync(path.dirname(destFile), { recursive: true });
        assertNoSymlinkEscape(targetRoot, destFile);
        fs.writeFileSync(destFile, buf);
        writtenFiles++;
      }
    }
  }

  return {
    clients: selectedClients,
    skills: selectedSkills,
    writtenFiles,
    inSync: drifted.length === 0,
    drifted,
  };
}

function parseCsvArg(raw) {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function requireArgValue(argv, index, flag) {
  if (index + 1 >= argv.length || argv[index + 1].startsWith('--')) {
    throw new ExportCliError(`Flag ${flag} requires a value.`, 2);
  }
  return argv[index + 1];
}

function parseNonEmptyCsvArg(raw, flag) {
  const items = parseCsvArg(raw);
  if (items.length === 0) {
    throw new ExportCliError(`Flag ${flag} requires at least one value.`, 2);
  }
  return items;
}

function parseCliArgs(argv) {
  const opts = {
    sourceRoot: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),
    targetRoot: process.cwd(),
    clients: Object.keys(SUPPORTED_CLIENTS),
    skills: null,
    clean: true,
    check: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--check') {
      opts.check = true;
    } else if (arg === '--no-clean') {
      opts.clean = false;
    } else if (arg === '--target') {
      opts.targetRoot = path.resolve(requireArgValue(argv, i++, '--target'));
    } else if (arg.startsWith('--target=')) {
      const val = arg.slice('--target='.length);
      if (!val) throw new ExportCliError('Flag --target requires a value.', 2);
      opts.targetRoot = path.resolve(val);
    } else if (arg === '--source') {
      opts.sourceRoot = path.resolve(requireArgValue(argv, i++, '--source'));
    } else if (arg.startsWith('--source=')) {
      const val = arg.slice('--source='.length);
      if (!val) throw new ExportCliError('Flag --source requires a value.', 2);
      opts.sourceRoot = path.resolve(val);
    } else if (arg === '--clients') {
      opts.clients = parseNonEmptyCsvArg(requireArgValue(argv, i++, '--clients'), '--clients');
    } else if (arg.startsWith('--clients=')) {
      opts.clients = parseNonEmptyCsvArg(arg.slice('--clients='.length), '--clients');
    } else if (arg === '--skills') {
      opts.skills = parseNonEmptyCsvArg(requireArgValue(argv, i++, '--skills'), '--skills');
    } else if (arg.startsWith('--skills=')) {
      opts.skills = parseNonEmptyCsvArg(arg.slice('--skills='.length), '--skills');
    } else {
      throw new ExportCliError(`Unknown argument: ${arg}`, 2);
    }
  }

  return opts;
}

const HELP_TEXT = `Usage: node scripts/export-skills.mjs [options]

Options:
  --target <dir>          Destination repository root (default: cwd)
  --source <dir>          Plugin source root (default: kaira-doc root)
  --clients <csv>         Comma-separated clients: agents,claude,gemini,github
  --skills <csv>          Comma-separated skill names (default: all)
  --no-clean              Keep existing destination files instead of clean sync
  --check                 Verify exported bundles match plugin-root SSoT (exit 1 on drift)
  -h, --help              Show this help message
`;

/** CLI entrypoint for multi-client skill export. */
export function runExportCli(
  argv = process.argv.slice(2),
  { stdout = (s) => process.stdout.write(s), stderr = (s) => process.stderr.write(s) } = {},
) {
  try {
    const opts = parseCliArgs(argv);
    if (opts.help) {
      stdout(HELP_TEXT);
      return 0;
    }
    const result = exportSkills(opts);
    if (opts.check) {
      if (!result.inSync) {
        stderr(`export-skills: drift detected in ${result.drifted.join(', ')}\n`);
        return 1;
      }
      stdout(
        `export-skills: ${result.skills.length} skill(s) in sync across ${result.clients.join(', ')}\n`,
      );
      return 0;
    }
    stdout(
      `export-skills: exported ${result.skills.join(', ')} to ${result.clients.join(', ')} (${result.writtenFiles} files)\n`,
    );
    return 0;
  } catch (err) {
    const code = err instanceof ExportCliError ? err.exitCode : 2;
    stderr(`export-skills: ${err.message}\n`);
    return code;
  }
}

const isMain =
  process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  process.exitCode = runExportCli();
}
