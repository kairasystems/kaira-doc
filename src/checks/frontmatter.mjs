import fs from 'node:fs';
import path from 'node:path';
import { createFinding, toPosixPath } from '../findings.mjs';
import { parseFrontmatter } from '../parsers/frontmatter.mjs';
import { extractAtxHeading, resolveContainedPath } from '../utils.mjs';

export const VALID_DIATAXIS = ['tutorial', 'how-to', 'reference', 'explanation'];
export const VALID_RECORD_TYPES = ['rfc', 'runbook', 'postmortem', 'deprecation', 'compliance'];
export const VALID_AUDIENCES = ['public', 'internal', 'customer'];
export const DIATAXIS_FOLDER_MAP = Object.freeze({
  tutorials: 'tutorial',
  'how-to': 'how-to',
  reference: 'reference',
  explanation: 'explanation',
});
export const REQUIRED_RUNBOOK_SECTIONS = [
  'Symptoms',
  'Triage',
  'Mitigation',
  'Rollback',
  'Escalation',
];

/** Parse strict calendar YYYY-MM-DD into a UTC midnight Date, or null if invalid. */
export function parseIsoDateUtc(value) {
  if (typeof value !== 'string') return null;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return dt;
}

/** Determine whether a repo-relative path is a governed documentation page under docs/. */
export function isGovernedDoc(relPath) {
  const posix = toPosixPath(relPath);
  if (!posix.startsWith('docs/') || !posix.endsWith('.md')) {
    return false;
  }
  if (posix.startsWith('docs/adr/') || posix.startsWith('docs/_includes/')) {
    return false;
  }
  return true;
}

function extractBodyHeadingTexts(body) {
  const headings = [];
  let inFence = false;
  let fenceChar = '';
  for (const rawLine of body.split('\n')) {
    const trimmed = rawLine.trim();
    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!inFence) {
        inFence = true;
        fenceChar = marker;
      } else if (marker === fenceChar) {
        inFence = false;
        fenceChar = '';
      }
      continue;
    }
    if (inFence) continue;
    const hText = extractAtxHeading(rawLine);
    if (hText) {
      headings.push(hText.toLowerCase());
    }
  }
  return headings;
}

function validateOptionalSharedFields(relFile, data, keyLines, findings) {
  if (data.review_cadence_days !== undefined) {
    if (!Number.isInteger(data.review_cadence_days) || data.review_cadence_days <= 0) {
      findings.push(
        createFinding({
          ruleId: 'docs/frontmatter-invalid-field',
          severity: 'error',
          message: 'Field "review_cadence_days" must be a positive integer.',
          file: relFile,
          line: keyLines.review_cadence_days ?? 1,
          remediation: 'Set "review_cadence_days" to a positive integer such as 90 or 180.',
        }),
      );
    }
  }
  if (data.tier_gate !== undefined) {
    if (!Number.isInteger(data.tier_gate) || ![1, 2, 3].includes(data.tier_gate)) {
      findings.push(
        createFinding({
          ruleId: 'docs/frontmatter-invalid-field',
          severity: 'error',
          message: 'Field "tier_gate" must be 1, 2, or 3.',
          file: relFile,
          line: keyLines.tier_gate ?? 1,
          remediation: 'Set "tier_gate" to 1, 2, or 3.',
        }),
      );
    }
  }
}

function validateDateField(relFile, data, keyLines, fieldName, required, findings) {
  const val = data[fieldName];
  if (val === undefined || val === null || val === '') {
    if (required) {
      findings.push(
        createFinding({
          ruleId: 'docs/frontmatter-missing-field',
          severity: 'error',
          message: `Missing required frontmatter field "${fieldName}".`,
          file: relFile,
          line: 1,
          remediation: `Add "${fieldName}: YYYY-MM-DD" to the YAML frontmatter.`,
        }),
      );
    }
    return;
  }
  if (!parseIsoDateUtc(val)) {
    findings.push(
      createFinding({
        ruleId: 'docs/frontmatter-invalid-date',
        severity: 'error',
        message: `Frontmatter field "${fieldName}" must be a valid calendar YYYY-MM-DD date (got "${val}").`,
        file: relFile,
        line: keyLines[fieldName] ?? 1,
        remediation: `Use a valid ISO calendar date like "2026-12-09" for "${fieldName}".`,
      }),
    );
  }
}

function validateRunbook(relFile, data, keyLines, body, findings) {
  if (data.record_type !== 'runbook') {
    findings.push(
      createFinding({
        ruleId: 'docs/runbook-record-type',
        severity: 'error',
        message: 'Files under docs/runbooks/ must declare "record_type: runbook".',
        file: relFile,
        line: keyLines.record_type ?? keyLines.diataxis ?? 1,
        remediation: 'Replace "diataxis" with "record_type: runbook".',
      }),
    );
  }

  if (typeof data.owner !== 'string' || !data.owner.trim()) {
    findings.push(
      createFinding({
        ruleId: 'docs/frontmatter-missing-field',
        severity: 'error',
        message: 'Runbook requires a non-empty "owner" field.',
        file: relFile,
        line: keyLines.owner ?? 1,
        remediation: 'Add "owner: @oncall-team" to the runbook frontmatter.',
      }),
    );
  }

  validateDateField(relFile, data, keyLines, 'last_tested', true, findings);

  if (data.audience !== 'internal') {
    findings.push(
      createFinding({
        ruleId: 'docs/runbook-audience',
        severity: 'error',
        message: 'Operational runbooks must declare "audience: internal".',
        file: relFile,
        line: keyLines.audience ?? 1,
        remediation: 'Set "audience: internal" and keep runbooks off public planes.',
      }),
    );
  }

  const hasValidAlertIds =
    Array.isArray(data.alert_ids) &&
    data.alert_ids.length > 0 &&
    data.alert_ids.every((id) => typeof id === 'string' && id.trim().length > 0);
  if (!hasValidAlertIds) {
    findings.push(
      createFinding({
        ruleId: 'docs/runbook-alert-ids',
        severity: 'error',
        message: 'Operational runbooks must declare a non-empty "alert_ids" list.',
        file: relFile,
        line: keyLines.alert_ids ?? 1,
        remediation: 'Add "alert_ids: [ALERT_NAME]" to bind the runbook to live alerts.',
      }),
    );
  }

  const missingSections = findMissingRunbookSections(body);
  if (missingSections.length > 0) {
    findings.push(
      createFinding({
        ruleId: 'docs/runbook-sections',
        severity: 'error',
        message: `Runbook is missing required section(s): ${missingSections.join(', ')}.`,
        file: relFile,
        line: 1,
        remediation: `Include headings for: ${REQUIRED_RUNBOOK_SECTIONS.join(', ')}.`,
      }),
    );
  }
}

/** Return any required ADR-0003 runbook sections missing from a Markdown body. */
export function findMissingRunbookSections(body) {
  const headings = extractBodyHeadingTexts(body);
  return REQUIRED_RUNBOOK_SECTIONS.filter((section) => {
    const rx = new RegExp(`\\b${section.toLowerCase()}\\b`);
    return !headings.some((h) => rx.test(h));
  });
}

function checkDiataxisPurityRatio(relFile, quadrant, body, config, findings) {
  if (config?.rules?.diataxisPurity === false) return;
  const lines = String(body ?? '').replace(/\r\n/g, '\n').split('\n');
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let nonEmptyBodyLines = 0;
  let tableLines = 0;
  let currentTableRows = 0;
  let maxTableRows = 0;
  let hasFence = false;
  let hasList = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/);
    if (fenceMatch) {
      hasFence = true;
      const ch = fenceMatch[1][0];
      const len = fenceMatch[1].length;
      if (!inFence) {
        inFence = true;
        fenceChar = ch;
        fenceLen = len;
        currentTableRows = 0;
        continue;
      }
      if (ch === fenceChar && len >= fenceLen && trimmed === ch.repeat(len)) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
        currentTableRows = 0;
        continue;
      }
    }
    if (inFence) continue;
    if (!trimmed) {
      currentTableRows = 0;
      continue;
    }
    nonEmptyBodyLines++;
    if (/^[-*+]\s+|^\d+\.\s+/.test(trimmed)) hasList = true;
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      tableLines++;
      if (!/^\|[\s:|-]+\|$/.test(trimmed)) {
        currentTableRows++;
        if (currentTableRows > maxTableRows) maxTableRows = currentTableRows;
      }
    } else {
      currentTableRows = 0;
    }
  }

  if (quadrant === 'tutorial' && (maxTableRows > 15 || (nonEmptyBodyLines >= 20 && tableLines / nonEmptyBodyLines > 0.45))) {
    findings.push(
      createFinding({
        ruleId: 'docs/diataxis-purity-ratio',
        severity: 'warning',
        message: `Tutorial page "${relFile}" contains heavy reference-table density (${maxTableRows} max table rows); extract exhaustive tables to a Reference page.`,
        file: relFile,
        line: 1,
        remediation: 'Move exhaustive option/parameter tables into a dedicated diataxis: reference page and link to it.',
      }),
    );
  } else if (quadrant === 'reference' && nonEmptyBodyLines >= 15 && tableLines === 0 && !hasFence && !hasList) {
    findings.push(
      createFinding({
        ruleId: 'docs/diataxis-purity-ratio',
        severity: 'warning',
        message: `Reference page "${relFile}" has no tables, code blocks, or structured lists (appears to be narrative prose).`,
        file: relFile,
        line: 1,
        remediation: 'Structure reference pages with neutral tables/signatures, or reclassify as diataxis: explanation.',
      }),
    );
  }
}

/** Validate governed docs/ frontmatter schemas, Diátaxis quadrant purity, and runbook contracts. */
export function checkFrontmatter({ cwd, config, targetFiles }) {
  const findings = [];
  const tier = config?.tier ?? 1;

  for (const relFile of targetFiles) {
    const posix = toPosixPath(relFile);
    if (!isGovernedDoc(posix)) continue;

    const absPath = resolveContainedPath(cwd, posix);
    if (!absPath || !fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) continue;

    const raw = fs.readFileSync(absPath, 'utf8');
    const parsed = parseFrontmatter(raw);

    if (!parsed.hasFrontmatter) {
      findings.push(
        createFinding({
          ruleId: 'docs/frontmatter-missing',
          severity: 'error',
          message: 'Governed documentation page is missing YAML frontmatter.',
          file: posix,
          line: 1,
          remediation: 'Add YAML frontmatter declaring either "diataxis" or "record_type".',
        }),
      );
      continue;
    }

    if (parsed.error || !parsed.data) {
      findings.push(
        createFinding({
          ruleId: 'docs/frontmatter-invalid',
          severity: 'error',
          message: parsed.error ?? 'Malformed YAML frontmatter.',
          file: posix,
          line: 1,
          remediation: 'Fix the YAML frontmatter syntax.',
        }),
      );
      continue;
    }

    const { data, keyLines, body } = parsed;
    const hasDiataxis = data.diataxis !== undefined && data.diataxis !== null && data.diataxis !== '';
    const hasRecordType =
      data.record_type !== undefined && data.record_type !== null && data.record_type !== '';

    if (hasDiataxis === hasRecordType) {
      findings.push(
        createFinding({
          ruleId: 'docs/frontmatter-discriminator',
          severity: 'error',
          message:
            'Frontmatter must declare exactly one exclusive discriminator: "diataxis" OR "record_type".',
          file: posix,
          line: keyLines.diataxis ?? keyLines.record_type ?? 1,
          remediation: 'Keep either "diataxis" (Layer 2) or "record_type" (Layer 3/5), never both.',
        }),
      );
      continue;
    }

    if (hasDiataxis && !VALID_DIATAXIS.includes(data.diataxis)) {
      findings.push(
        createFinding({
          ruleId: 'docs/diataxis-invalid',
          severity: 'error',
          message: `Invalid "diataxis" quadrant "${data.diataxis}". Expected one of: ${VALID_DIATAXIS.join(', ')}.`,
          file: posix,
          line: keyLines.diataxis ?? 1,
          remediation: `Use one of: ${VALID_DIATAXIS.join(', ')}.`,
        }),
      );
    }

    if (hasRecordType && !VALID_RECORD_TYPES.includes(data.record_type)) {
      findings.push(
        createFinding({
          ruleId: 'docs/record-type-invalid',
          severity: 'error',
          message: `Invalid "record_type" "${data.record_type}". Expected one of: ${VALID_RECORD_TYPES.join(', ')}.`,
          file: posix,
          line: keyLines.record_type ?? 1,
          remediation: `Use one of: ${VALID_RECORD_TYPES.join(', ')}.`,
        }),
      );
    }

    const segments = posix.split('/');
    if (segments.length >= 3 && Object.hasOwn(DIATAXIS_FOLDER_MAP, segments[1])) {
      const expectedQuadrant = DIATAXIS_FOLDER_MAP[segments[1]];
      if (data.diataxis !== expectedQuadrant) {
        findings.push(
          createFinding({
            ruleId: 'docs/diataxis-folder-mismatch',
            severity: 'error',
            message: `File under docs/${segments[1]}/ must declare "diataxis: ${expectedQuadrant}" (found "${data.diataxis ?? data.record_type}").`,
            file: posix,
            line: keyLines.diataxis ?? keyLines.record_type ?? 1,
            remediation: `Move the file or update "diataxis" to "${expectedQuadrant}".`,
          }),
        );
      }
    }

    if (hasDiataxis && VALID_DIATAXIS.includes(data.diataxis)) {
      checkDiataxisPurityRatio(posix, data.diataxis, body, config, findings);
    }

    validateOptionalSharedFields(posix, data, keyLines, findings);

    const isRunbook = data.record_type === 'runbook' || posix.startsWith('docs/runbooks/');
    if (isRunbook) {
      validateRunbook(posix, data, keyLines, body, findings);
      continue;
    }

    if (tier >= 2) {
      if (typeof data.owner !== 'string' || !data.owner.trim()) {
        findings.push(
          createFinding({
            ruleId: 'docs/frontmatter-missing-field',
            severity: 'error',
            message: 'Tier 2+ documentation requires a non-empty "owner" field.',
            file: posix,
            line: keyLines.owner ?? 1,
            remediation: 'Add "owner: @team-or-handle" to the YAML frontmatter.',
          }),
        );
      }
      validateDateField(posix, data, keyLines, 'last_reviewed', true, findings);
      if (typeof data.audience !== 'string' || !VALID_AUDIENCES.includes(data.audience)) {
        findings.push(
          createFinding({
            ruleId: 'docs/frontmatter-invalid-audience',
            severity: 'error',
            message: `Tier 2+ documentation requires "audience" to be one of: ${VALID_AUDIENCES.join(', ')}.`,
            file: posix,
            line: keyLines.audience ?? 1,
            remediation: `Set "audience" to one of: ${VALID_AUDIENCES.join(', ')}.`,
          }),
        );
      }
    } else {
      validateDateField(posix, data, keyLines, 'last_reviewed', false, findings);
      validateDateField(posix, data, keyLines, 'last_tested', false, findings);
      if (data.audience !== undefined && !VALID_AUDIENCES.includes(data.audience)) {
        findings.push(
          createFinding({
            ruleId: 'docs/frontmatter-invalid-audience',
            severity: 'error',
            message: `Invalid "audience" "${data.audience}". Expected one of: ${VALID_AUDIENCES.join(', ')}.`,
            file: posix,
            line: keyLines.audience ?? 1,
            remediation: `Set "audience" to one of: ${VALID_AUDIENCES.join(', ')}.`,
          }),
        );
      }
    }
  }

  return findings;
}

function hasPopulatedMarkdown(cwd, dirAbs, baseRel, isIgnored) {
  const entries = fs.readdirSync(dirAbs, { withFileTypes: true });
  for (const entry of entries) {
    const rel = toPosixPath(path.posix.join(baseRel, entry.name));
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (isIgnored(`${rel}/`) || isIgnored(rel)) continue;
      const safeSub = resolveContainedPath(cwd, rel);
      if (!safeSub) continue;
      if (hasPopulatedMarkdown(cwd, safeSub, rel, isIgnored)) {
        return true;
      }
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      if (!isIgnored(rel) && resolveContainedPath(cwd, rel)) return true;
    }
  }
  return false;
}

/** Enforce populated-only Diátaxis quadrant directories and warn on quadrant directories at Tier 1. */
export function checkDiataxisFolders({ cwd, config, isIgnored = () => false }) {
  const findings = [];
  const tier = config?.tier ?? 1;

  for (const folder of Object.keys(DIATAXIS_FOLDER_MAP)) {
    const relDir = `docs/${folder}`;
    if (isIgnored(`${relDir}/`) || isIgnored(relDir)) continue;
    const absDir = resolveContainedPath(cwd, relDir);
    if (!absDir || !fs.existsSync(absDir) || !fs.statSync(absDir).isDirectory()) {
      continue;
    }

    const populated = hasPopulatedMarkdown(cwd, absDir, relDir, isIgnored);
    if (!populated) {
      findings.push(
        createFinding({
          ruleId: 'docs/diataxis-empty-folder',
          severity: 'error',
          message: `Diátaxis folder "${relDir}/" exists with zero Markdown pages (empty quadrant folders are prohibited).`,
          file: relDir,
          remediation: `Remove "${relDir}/" until it has at least one populated page.`,
        }),
      );
    } else if (tier === 1) {
      findings.push(
        createFinding({
          ruleId: 'docs/diataxis-tier1-folders',
          severity: 'warning',
          message: `Tier 1 repositories should keep flat product-area docs under docs/ instead of quadrant folder "${relDir}/".`,
          file: relDir,
          remediation: 'Keep flat docs/*.md pages at Tier 1 or escalate to Tier 2 when needed.',
        }),
      );
    }
  }

  return findings;
}
