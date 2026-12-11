import fs from 'node:fs';
import path from 'node:path';
import { EXIT_CLEAN, OperationalError } from '../findings.mjs';
import { parseIsoDateUtc } from '../checks/frontmatter.mjs';
import { assertContainedRealpath, resolveContainedPath } from '../utils.mjs';
import {
  VALID_ADR_SIMPLE_STATUSES,
  parseAdrFilename,
  slugifyTitle,
  parseMadr,
  updateMadrStatus,
  renderAdrTemplate,
} from '../parsers/madr.mjs';

function todayIsoUtc(now) {
  const dt = typeof now === 'function' ? now() : new Date();
  return dt.toISOString().slice(0, 10);
}

function escapeTableCell(value) {
  return String(value ?? '').replace(/\|/g, '\\|').trim();
}

function formatAdrNumber(num) {
  return String(num).padStart(4, '0');
}

function scanAdrFolder(cwd, dirRel, isSupersededDir) {
  const dirPath = resolveContainedPath(cwd, dirRel);
  if (!dirPath) {
    const rawPath = path.join(cwd, dirRel);
    let rawStat = null;
    try {
      rawStat = fs.lstatSync(rawPath);
    } catch (err) {
      if (err && err.code === 'ENOENT') return [];
      throw err;
    }
    if (rawStat) {
      throw new OperationalError(
        `Refusing ADR read through symbolic link or outside repository root: ${rawPath}`,
      );
    }
    return [];
  }
  if (!fs.existsSync(dirPath)) return [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const records = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
    if (!isSupersededDir && entry.name.toLowerCase() === 'readme.md') continue;
    const fileMeta = parseAdrFilename(entry.name);
    if (!fileMeta) continue;
    const absPath = requireContainedAdrPath(cwd, path.join(dirPath, entry.name));
    const content = fs.readFileSync(absPath, 'utf8');
    const parsed = parseMadr(content);
    records.push({
      ...fileMeta,
      absPath,
      relFromAdrRoot: isSupersededDir ? `superseded/${entry.name}` : entry.name,
      parsed,
    });
  }
  records.sort((a, b) => a.numericId - b.numericId || a.filename.localeCompare(b.filename));
  return records;
}

/** Collect active and superseded ADR records under docs/adr/. */
export function collectAdrRecords(cwd) {
  const adrRoot = path.join(cwd, 'docs', 'adr');
  const supersededRoot = path.join(adrRoot, 'superseded');
  return {
    adrRoot,
    supersededRoot,
    active: scanAdrFolder(cwd, 'docs/adr', false),
    superseded: scanAdrFolder(cwd, 'docs/adr/superseded', true),
  };
}

function formatStatusForIndex(record) {
  if (record.parsed.supersededBy) {
    const targetFromRoot = record.parsed.supersededBy.target.replace(/^\.\.\//, '');
    return `Superseded by [ADR-${record.parsed.supersededBy.id}](${targetFromRoot})`;
  }
  return record.parsed.status ?? 'Unknown';
}

function formatSupersedesForIndex(record) {
  if (record.parsed.supersedesLinks.length === 0) return 'None';
  return record.parsed.supersedesLinks
    .map((link) => `[ADR-${link.id}](${link.target})`)
    .join(', ');
}

/** Render deterministic docs/adr/README.md content with Active ADRs and Superseded Archive tables. */
export function renderAdrIndex({ active, superseded }) {
  const lines = [
    '# Architecture Decision Records',
    '',
    'This index is deterministically maintained by `doc-guard adr`. Active decisions live in `docs/adr/`; superseded decisions are archived immutably under `docs/adr/superseded/`.',
    '',
    '## Active ADRs',
    '',
  ];

  if (active.length === 0) {
    lines.push('_No active ADRs._', '');
  } else {
    lines.push(
      '| ADR | Title | Status | Date | Supersedes |',
      '|---|---|---|---|---|',
    );
    for (const rec of active) {
      const title = escapeTableCell(rec.parsed.title ?? rec.slug);
      const status = escapeTableCell(formatStatusForIndex(rec));
      const date = escapeTableCell(rec.parsed.date ?? '-');
      const supersedes = escapeTableCell(formatSupersedesForIndex(rec));
      lines.push(
        `| [ADR-${rec.number}](${rec.relFromAdrRoot}) | ${title} | ${status} | ${date} | ${supersedes} |`,
      );
    }
    lines.push('');
  }

  lines.push('## Superseded Archive', '');

  if (superseded.length === 0) {
    lines.push('_No superseded ADRs._', '');
  } else {
    lines.push(
      '| ADR | Title | Status | Date | Archive |',
      '|---|---|---|---|---|',
    );
    for (const rec of superseded) {
      const title = escapeTableCell(rec.parsed.title ?? rec.slug);
      const status = escapeTableCell(formatStatusForIndex(rec));
      const date = escapeTableCell(rec.parsed.date ?? '-');
      lines.push(
        `| [ADR-${rec.number}](${rec.relFromAdrRoot}) | ${title} | ${status} | ${date} | \`${rec.relFromAdrRoot}\` |`,
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}

function requireContainedAdrPath(cwd, targetPath) {
  const safe = assertContainedRealpath(cwd, targetPath);
  if (!safe) {
    throw new OperationalError(
      `Refusing ADR write through symbolic link or outside repository root: ${targetPath}`,
    );
  }
  return safe;
}

/** Regenerate docs/adr/README.md from current active and superseded ADRs. */
export function writeAdrIndex(cwd) {
  const { adrRoot, active, superseded } = collectAdrRecords(cwd);
  requireContainedAdrPath(cwd, adrRoot);
  fs.mkdirSync(adrRoot, { recursive: true });
  requireContainedAdrPath(cwd, adrRoot);
  const content = renderAdrIndex({ active, superseded });
  const indexPath = requireContainedAdrPath(cwd, path.join(adrRoot, 'README.md'));
  const tmpPath = path.join(adrRoot, `.README.md.tmp.${process.pid}`);
  fs.writeFileSync(tmpPath, content, { encoding: 'utf8', flag: 'wx' });
  try {
    fs.renameSync(tmpPath, indexPath);
  } catch (err) {
    if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    throw err;
  }
  return { indexPath, activeCount: active.length, supersededCount: superseded.length };
}

function getNextAdrId(active, superseded) {
  let maxId = 0;
  for (const rec of [...active, ...superseded]) {
    if (rec.numericId > maxId) maxId = rec.numericId;
  }
  return formatAdrNumber(maxId + 1);
}

function resolveSimpleStatus(rawStatus, fallback = 'Proposed') {
  if (!rawStatus) return fallback;
  if (!VALID_ADR_SIMPLE_STATUSES.includes(rawStatus)) {
    throw new OperationalError(
      `Invalid ADR --status "${rawStatus}". Expected one of: ${VALID_ADR_SIMPLE_STATUSES.join(', ')}.`,
    );
  }
  return rawStatus;
}

function resolveDate(rawDate, now) {
  const value = rawDate ?? todayIsoUtc(now);
  if (!parseIsoDateUtc(value)) {
    throw new OperationalError(
      `Invalid ADR --date "${value}". Expected valid calendar YYYY-MM-DD.`,
    );
  }
  return value;
}

function resolveActiveTarget(active, superseded, rawSelector) {
  const cleaned = String(rawSelector ?? '').trim();
  if (!cleaned) {
    throw new OperationalError('Missing target ADR identifier to supersede.');
  }

  const adrIdMatch = cleaned.match(/^(?:ADR-)?(\d{1,4})$/i);
  const targetNum = adrIdMatch ? formatAdrNumber(Number.parseInt(adrIdMatch[1], 10)) : null;

  const matchesSelector = (rec) =>
    rec.filename === cleaned ||
    rec.number === targetNum;

  const activeMatch = active.find(matchesSelector);
  if (activeMatch) {
    if (activeMatch.parsed.statusKind === 'Superseded') {
      throw new OperationalError(
        `ADR-${activeMatch.number} is already marked Superseded and cannot be superseded again.`,
      );
    }
    return activeMatch;
  }

  const archivedMatch = superseded.find(matchesSelector);
  if (archivedMatch) {
    throw new OperationalError(
      `ADR-${archivedMatch.number} is already archived in docs/adr/superseded/.`,
    );
  }

  throw new OperationalError(`Active ADR not found for "${cleaned}".`);
}

function handleNew(rest, options, { cwd, stdout, now }) {
  const title = rest.slice(1).join(' ').trim();
  if (!title) {
    throw new OperationalError('Usage: doc-guard adr new "<title>" [--status Proposed|Accepted|Rejected] [--deciders "..."] [--date YYYY-MM-DD]');
  }
  const slug = slugifyTitle(title);
  if (!slug) {
    throw new OperationalError(`Could not derive a valid kebab-case slug from title "${title}".`);
  }

  const status = resolveSimpleStatus(options.status, 'Proposed');
  const date = resolveDate(options.date, now);
  const deciders = options.deciders?.trim() || 'TBD';
  const supersedes = options.supersedes?.trim() || 'None';

  const { adrRoot, active, superseded } = collectAdrRecords(cwd);
  const nextId = getNextAdrId(active, superseded);
  const filename = `${nextId}-${slug}.md`;
  requireContainedAdrPath(cwd, adrRoot);
  fs.mkdirSync(adrRoot, { recursive: true });
  requireContainedAdrPath(cwd, adrRoot);

  const targetPath = requireContainedAdrPath(cwd, path.join(adrRoot, filename));
  const content = renderAdrTemplate({
    id: nextId,
    title,
    status,
    date,
    deciders,
    supersedes,
  });
  fs.writeFileSync(targetPath, content, { encoding: 'utf8', flag: 'wx' });
  writeAdrIndex(cwd);

  stdout(`doc-guard: created docs/adr/${filename} and updated docs/adr/README.md\n`);
  return EXIT_CLEAN;
}

function handleSupersede(rest, options, { cwd, stdout, now }) {
  const oldSelector = rest[1];
  const newTitle = rest.slice(2).join(' ').trim();
  if (!oldSelector || !newTitle) {
    throw new OperationalError(
      'Usage: doc-guard adr supersede <old-id> "<new-title>" [--status Proposed|Accepted|Rejected] [--deciders "..."] [--date YYYY-MM-DD]',
    );
  }

  const slug = slugifyTitle(newTitle);
  if (!slug) {
    throw new OperationalError(`Could not derive a valid kebab-case slug from title "${newTitle}".`);
  }

  const status = resolveSimpleStatus(options.status, 'Proposed');
  const date = resolveDate(options.date, now);
  const deciders = options.deciders?.trim() || 'TBD';

  const { adrRoot, supersededRoot, active, superseded } = collectAdrRecords(cwd);
  const oldRecord = resolveActiveTarget(active, superseded, oldSelector);

  const nextId = getNextAdrId(active, superseded);
  const newFilename = `${nextId}-${slug}.md`;
  const oldRaw = fs.readFileSync(oldRecord.absPath, 'utf8');
  const updatedOld = updateMadrStatus(
    oldRaw,
    `Superseded by [ADR-${nextId}](../${newFilename})`,
  );

  requireContainedAdrPath(cwd, adrRoot);
  requireContainedAdrPath(cwd, supersededRoot);
  fs.mkdirSync(supersededRoot, { recursive: true });
  requireContainedAdrPath(cwd, supersededRoot);

  const archivedPath = requireContainedAdrPath(
    cwd,
    path.join(supersededRoot, oldRecord.filename),
  );
  if (fs.existsSync(archivedPath)) {
    throw new OperationalError(
      `Archive destination already exists: docs/adr/superseded/${oldRecord.filename}`,
    );
  }

  const newPath = requireContainedAdrPath(cwd, path.join(adrRoot, newFilename));
  const newContent = renderAdrTemplate({
    id: nextId,
    title: newTitle,
    status,
    date,
    deciders,
    supersedes: `[ADR-${oldRecord.number}](superseded/${oldRecord.filename})`,
  });
  fs.writeFileSync(newPath, newContent, { encoding: 'utf8', flag: 'wx' });

  try {
    fs.writeFileSync(archivedPath, updatedOld, { encoding: 'utf8', flag: 'wx' });
    fs.unlinkSync(oldRecord.absPath);
  } catch (err) {
    if (fs.existsSync(newPath)) fs.unlinkSync(newPath);
    throw err;
  }
  writeAdrIndex(cwd);

  stdout(
    `doc-guard: superseded ADR-${oldRecord.number} -> docs/adr/superseded/${oldRecord.filename} with docs/adr/${newFilename}\n`,
  );
  return EXIT_CLEAN;
}

function handleIndex({ cwd, stdout }) {
  const { activeCount, supersededCount } = writeAdrIndex(cwd);
  stdout(
    `doc-guard: updated docs/adr/README.md (${activeCount} active, ${supersededCount} superseded)\n`,
  );
  return EXIT_CLEAN;
}

/** Execute deterministic Archiving ADR lifecycle subcommands (new, supersede, index). */
export function runAdrCommand(rest, options, { cwd, stdout, now }) {
  const sub = rest[0];
  if (sub === 'new') {
    return handleNew(rest, options, { cwd, stdout, now });
  }
  if (sub === 'supersede') {
    return handleSupersede(rest, options, { cwd, stdout, now });
  }
  if (sub === 'index') {
    return handleIndex({ cwd, stdout });
  }
  throw new OperationalError(
    `Unknown adr action "${sub ?? ''}". Expected: new, supersede, or index.`,
  );
}
