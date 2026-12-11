import fs from 'node:fs';
import path from 'node:path';
import { createFinding, toPosixPath } from '../findings.mjs';
import { parseAdrFilename, parseMadr } from '../parsers/madr.mjs';
import { renderAdrIndex } from '../commands/adr.mjs';
import { resolveContainedPath, resolveGitMergeBase, runGitCommand } from '../utils.mjs';

function readAdrDirectory(cwd, dirRel, isSupersededDir, isIgnored, findings) {
  const dirAbs = resolveContainedPath(cwd, dirRel);
  if (!dirAbs || !fs.existsSync(dirAbs) || !fs.statSync(dirAbs).isDirectory()) {
    return [];
  }

  const entries = fs.readdirSync(dirAbs, { withFileTypes: true });
  const records = [];

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
    if (!isSupersededDir && entry.name.toLowerCase() === 'readme.md') continue;

    const relPath = isSupersededDir
      ? `docs/adr/superseded/${entry.name}`
      : `docs/adr/${entry.name}`;
    if (isIgnored(relPath)) continue;

    const fileMeta = parseAdrFilename(entry.name);
    if (!fileMeta) {
      findings.push(
        createFinding({
          ruleId: 'adr/invalid-filename',
          severity: 'error',
          message: `ADR filename "${entry.name}" must match NNNN-kebab-case-slug.md.`,
          file: relPath,
          line: 1,
          remediation: 'Rename the ADR file to NNNN-slug.md (4-digit number + lowercase kebab-case).',
        }),
      );
      continue;
    }

    const absPath = resolveContainedPath(cwd, relPath);
    if (!absPath) continue;
    const content = fs.readFileSync(absPath, 'utf8');
    const parsed = parseMadr(content);

    records.push({
      ...fileMeta,
      absPath,
      relPath,
      relFromAdrRoot: isSupersededDir ? `superseded/${entry.name}` : entry.name,
      isSupersededDir,
      content,
      parsed,
    });
  }

  records.sort((a, b) => a.numericId - b.numericId || a.filename.localeCompare(b.filename));
  return records;
}

function normalizeAdrForImmutability(content, { isArchived = false } = {}) {
  const normalized = String(content ?? '').replace(/\r\n/g, '\n');
  if (isArchived) {
    return normalized.trimEnd();
  }
  const lines = normalized.split('\n');
  const out = [];
  let inHeader = true;
  for (const line of lines) {
    const trimmed = line.trim();
    if (inHeader && trimmed.startsWith('## ')) {
      inHeader = false;
    }
    if (inHeader) {
      if (trimmed.startsWith('- ') && trimmed.includes('·') && /\*\*Status:\*\*/i.test(trimmed)) {
        const cleanedParts = trimmed
          .slice(2)
          .split('·')
          .map((p) => p.trim())
          .filter((p) => !/^\*\*Status:\*\*/i.test(p));
        if (cleanedParts.length > 0) {
          out.push(`- ${cleanedParts.join(' · ')}`);
        }
        continue;
      }
      if (/^-\s+\*\*Status:\*\*/i.test(trimmed)) {
        continue;
      }
    }
    out.push(line);
  }
  return out.join('\n').trimEnd();
}

function checkImmutability({ cwd, baseRef, allRecords, findings }) {
  const mergeBase = resolveGitMergeBase(cwd, baseRef);
  if (!mergeBase) {
    return;
  }

  const baseTree = runGitCommand(['ls-tree', '-r', '--name-only', mergeBase, '--', 'docs/adr'], cwd);
  const byNumber = new Map(allRecords.map((r) => [r.number, r]));
  const basePaths = (baseTree ?? '')
    .split(/\r?\n/)
    .map((p) => p.trim())
    .filter((p) => p.endsWith('.md') && path.posix.basename(p).toLowerCase() !== 'readme.md');

  for (const basePath of basePaths) {
    const fileMeta = parseAdrFilename(path.posix.basename(basePath));
    if (!fileMeta) continue;
    const baseContent = runGitCommand(['show', `${mergeBase}:${basePath}`], cwd);
    if (baseContent === null) continue;

    const baseParsed = parseMadr(baseContent);
    const isArchivedBase = basePath.startsWith('docs/adr/superseded/');
    const isImmutableDecision = baseParsed.statusKind === 'Accepted' || isArchivedBase;
    if (!isImmutableDecision) continue;

    const rec = byNumber.get(fileMeta.number);
    if (!rec) {
      findings.push(
        createFinding({
          ruleId: 'adr/accepted-deleted',
          severity: 'error',
          message: `Immutable ADR-${fileMeta.number} (${basePath}) was deleted relative to ${baseRef}.`,
          file: basePath,
          line: 1,
          remediation: 'Restore the ADR and use "doc-guard adr supersede" to archive replaced decisions.',
        }),
      );
      continue;
    }

    if (
      (isArchivedBase && rec.parsed.statusKind !== 'Superseded') ||
      (baseParsed.statusKind === 'Accepted' &&
        rec.parsed.statusKind !== 'Accepted' &&
        rec.parsed.statusKind !== 'Superseded')
    ) {
      findings.push(
        createFinding({
          ruleId: 'adr/accepted-body-mutated',
          severity: 'error',
          message: `Immutable ADR-${rec.number} status was reverted to "${rec.parsed.status}" relative to ${baseRef} (Accepted/archived decisions cannot be reverted).`,
          file: rec.relPath,
          line: rec.parsed.keyLines.status ?? 1,
          remediation: 'Restore immutable Status or use "doc-guard adr supersede" to evolve the decision.',
        }),
      );
      continue;
    }

    if (
      normalizeAdrForImmutability(baseContent, { isArchived: isArchivedBase }) !==
      normalizeAdrForImmutability(rec.content, { isArchived: isArchivedBase })
    ) {
      findings.push(
        createFinding({
          ruleId: 'adr/accepted-body-mutated',
          severity: 'error',
          message: `Accepted ADR-${rec.number} content was modified relative to ${baseRef} (Accepted/archived decisions are immutable).`,
          file: rec.relPath,
          line: 1,
          remediation: 'Revert edits to the Accepted/archived ADR and use "doc-guard adr supersede" to evolve the decision.',
        }),
      );
    }
  }
}

function resolveAdrLinkRel(cwd, rec, rawTarget) {
  const contained = resolveContainedPath(cwd, rawTarget, path.dirname(rec.absPath));
  return contained ? toPosixPath(path.relative(cwd, contained)) : null;
}

function validateAdrLinks({ cwd, rec, byRelPath, findings }) {
  if (rec.parsed.supersededBy) {
    const targetRel = resolveAdrLinkRel(cwd, rec, rec.parsed.supersededBy.target);
    const targetRec = targetRel ? byRelPath.get(targetRel) : null;
    const targetPointsBack =
      targetRec &&
      targetRec.number === rec.parsed.supersededBy.id &&
      targetRec.parsed.supersedesLinks.some((l) => l.id === rec.number);

    if (!targetRec || targetRec.number !== rec.parsed.supersededBy.id || !targetPointsBack) {
      findings.push(
        createFinding({
          ruleId: 'adr/broken-supersession-link',
          severity: 'error',
          message: `Broken or non-bidirectional "Superseded by" link "${rec.parsed.supersededBy.target}" in ${rec.relPath}.`,
          file: rec.relPath,
          line: rec.parsed.keyLines.status ?? 1,
          remediation: `Ensure "${targetRel ?? rec.parsed.supersededBy.target}" exists as ADR-${rec.parsed.supersededBy.id} and links back via "**Supersedes:** [ADR-${rec.number}](...)".`,
        }),
      );
    }
  }

  for (const supLink of rec.parsed.supersedesLinks) {
    const targetRel = resolveAdrLinkRel(cwd, rec, supLink.target);
    const targetRec = targetRel ? byRelPath.get(targetRel) : null;
    const targetPointsBack =
      targetRec &&
      targetRec.number === supLink.id &&
      targetRec.parsed.supersededBy?.id === rec.number;

    if (!targetRec || !targetPointsBack) {
      findings.push(
        createFinding({
          ruleId: 'adr/broken-supersession-link',
          severity: 'error',
          message: `Broken or non-bidirectional "Supersedes" link "${supLink.target}" in ${rec.relPath}.`,
          file: rec.relPath,
          line: rec.parsed.keyLines.supersedes ?? 1,
          remediation: `Ensure "${targetRel ?? supLink.target}" exists as ADR-${supLink.id} and marks Status "Superseded by [ADR-${rec.number}](...)".`,
        }),
      );
    }
  }
}

function checkAdrIndexSync({ cwd, active, superseded, isIgnored, findings }) {
  const indexRel = 'docs/adr/README.md';
  if (isIgnored(indexRel)) return;

  const indexAbs = resolveContainedPath(cwd, indexRel);
  if (!indexAbs || !fs.existsSync(indexAbs) || !fs.statSync(indexAbs).isFile()) {
    findings.push(
      createFinding({
        ruleId: 'adr/index-missing',
        severity: 'error',
        message: 'Missing docs/adr/README.md index.',
        file: indexRel,
        line: 1,
        remediation: 'Run "doc-guard adr index" to generate docs/adr/README.md.',
      }),
    );
    return;
  }

  const actualIndex = fs.readFileSync(indexAbs, 'utf8').replace(/\r\n/g, '\n');
  const expectedIndex = renderAdrIndex({ active, superseded });
  if (actualIndex !== expectedIndex) {
    findings.push(
      createFinding({
        ruleId: 'adr/index-out-of-sync',
        severity: 'error',
        message: 'docs/adr/README.md is out of sync with ADRs in docs/adr/ and docs/adr/superseded/.',
        file: indexRel,
        line: 1,
        remediation: 'Run "doc-guard adr index" to regenerate docs/adr/README.md.',
      }),
    );
  }
}

/** Verify Archiving ADR invariants: index sync, header validity, archive placement, bidirectional links, and immutability. */
export function checkAdr({ cwd, config, options = {}, isIgnored = () => false }) {
  if (isIgnored('docs/adr/') || isIgnored('docs/adr')) {
    return [];
  }

  const adrRoot = resolveContainedPath(cwd, 'docs/adr');
  const findings = [];
  if (!adrRoot || !fs.existsSync(adrRoot) || !fs.statSync(adrRoot).isDirectory()) {
    if (options.base) {
      checkImmutability({ cwd, baseRef: options.base, allRecords: [], findings });
    }
    return findings;
  }

  const active = readAdrDirectory(cwd, 'docs/adr', false, isIgnored, findings);
  const superseded = readAdrDirectory(cwd, 'docs/adr/superseded', true, isIgnored, findings);
  const allRecords = [...active, ...superseded];

  if (allRecords.length === 0 && findings.length === 0) {
    if (options.base) {
      checkImmutability({ cwd, baseRef: options.base, allRecords, findings });
    }
    return findings;
  }

  const byRelPath = new Map(allRecords.map((r) => [r.relPath, r]));
  const byNumber = new Map();

  for (const rec of allRecords) {
    const list = byNumber.get(rec.number) ?? [];
    list.push(rec);
    byNumber.set(rec.number, list);
  }

  for (const [num, list] of byNumber.entries()) {
    if (list.length > 1) {
      for (const dup of list.slice(1)) {
        findings.push(
          createFinding({
            ruleId: 'adr/duplicate-number',
            severity: 'error',
            message: `Duplicate ADR number ${num} across docs/adr/ and docs/adr/superseded/.`,
            file: dup.relPath,
            line: 1,
            remediation: `Renumber "${dup.filename}" to a unique 4-digit ADR ID.`,
          }),
        );
      }
    }
  }

  for (const rec of allRecords) {
    if (!rec.parsed.valid) {
      findings.push(
        createFinding({
          ruleId: 'adr/invalid-header',
          severity: 'error',
          message: `Invalid MADR header in ${rec.relPath}: ${rec.parsed.errors[0]}`,
          file: rec.relPath,
          line: rec.parsed.keyLines.status ?? rec.parsed.titleLine ?? 1,
          remediation: 'Include "# ADR-NNNN: Title", "- **Status:** ...", and "**Date:** YYYY-MM-DD".',
        }),
      );
      continue;
    }

    if (!rec.isSupersededDir && rec.parsed.statusKind === 'Superseded') {
      findings.push(
        createFinding({
          ruleId: 'adr/superseded-in-active',
          severity: 'error',
          message: `Superseded ADR "${rec.filename}" remains in docs/adr/ instead of docs/adr/superseded/.`,
          file: rec.relPath,
          line: rec.parsed.keyLines.status ?? 1,
          remediation: `Move "${rec.filename}" into docs/adr/superseded/ and run "doc-guard adr index".`,
        }),
      );
    }

    if (rec.isSupersededDir && rec.parsed.statusKind !== 'Superseded') {
      findings.push(
        createFinding({
          ruleId: 'adr/active-in-superseded',
          severity: 'error',
          message: `ADR "${rec.filename}" in docs/adr/superseded/ is marked "${rec.parsed.status}" instead of "Superseded by [ADR-YYYY](...)".`,
          file: rec.relPath,
          line: rec.parsed.keyLines.status ?? 1,
          remediation: 'Move active ADRs back to docs/adr/ or set Status to "Superseded by [ADR-YYYY](../YYYY-slug.md)".',
        }),
      );
    }

    validateAdrLinks({ cwd, rec, byRelPath, findings });
  }

  checkAdrIndexSync({ cwd, adrRoot, active, superseded, isIgnored, findings });

  if (options.base) {
    checkImmutability({ cwd, baseRef: options.base, allRecords, findings });
  }

  checkAdrSsotDrift({ cwd, config, active, findings });

  return findings;
}

function hasDottedKey(obj, keyPath) {
  if (!obj || typeof obj !== 'object') return false;
  if (Object.hasOwn(obj, keyPath)) return true;
  const parts = keyPath.split('.');
  let cur = obj;
  for (const part of parts) {
    if (!cur || typeof cur !== 'object' || !Object.hasOwn(cur, part)) {
      return false;
    }
    cur = cur[part];
  }
  return true;
}

function checkAdrSsotDrift({ cwd, config, active, findings }) {
  const requiredMap = config?.rules?.adrRequiredKeys;
  if (!requiredMap || typeof requiredMap !== 'object') return;

  for (const rec of active) {
    if (!rec.parsed.valid || rec.parsed.statusKind !== 'Accepted') continue;
    const spec = requiredMap[rec.number];
    if (!spec || typeof spec !== 'object') continue;

    const absTarget = resolveContainedPath(cwd, spec.file);
    let parsedJson = null;
    if (absTarget && fs.existsSync(absTarget) && fs.statSync(absTarget).isFile()) {
      try {
        parsedJson = JSON.parse(fs.readFileSync(absTarget, 'utf8').replace(/^\uFEFF/, ''));
      } catch {
        parsedJson = null;
      }
    }

    if (!parsedJson || typeof parsedJson !== 'object') {
      findings.push(
        createFinding({
          ruleId: 'adr/ssot-key-missing',
          severity: 'warning',
          message: `Accepted ADR-${rec.number} requires SSoT file "${spec.file}", which is missing or invalid JSON.`,
          file: rec.relPath,
          line: 1,
          remediation: `Create or repair "${spec.file}" with required keys: ${spec.keys.join(', ')}.`,
        }),
      );
      continue;
    }

    const missing = spec.keys.filter((k) => !hasDottedKey(parsedJson, k));
    if (missing.length > 0) {
      findings.push(
        createFinding({
          ruleId: 'adr/ssot-key-missing',
          severity: 'warning',
          message: `Accepted ADR-${rec.number} SSoT file "${spec.file}" is missing required key(s): ${missing.join(', ')}.`,
          file: spec.file,
          line: 1,
          remediation: `Populate missing key(s) (${missing.join(', ')}) in "${spec.file}".`,
        }),
      );
    }
  }
}
