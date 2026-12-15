import fs from 'node:fs';
import path from 'node:path';
import { createFinding, toPosixPath } from '../findings.mjs';
import { parseFrontmatter } from '../parsers/frontmatter.mjs';
import { resolveContainedPath } from '../utils.mjs';

const STANDING_FILES = new Set(['agents.md', 'claude.md', 'gemini.md']);
const STANDING_MAX_LINES = 150;
const STANDING_MAX_TOKENS = 2000;
const SKILL_MAX_LINES = 500;
const SKILL_MAX_TOKENS = 6000;

const BIDI_CONTROL_RX = /[\u061C\u200B-\u200F\u202A-\u202E\u2066-\u2069\u{E0000}-\u{E007F}]/gu;
const VOLATILE_HEADING_RX = /^#{1,6}\s+(?:current\s+status|status|t[o]do|t[o]-do|roadmap|changelog)\b/i;
const VOLATILE_TASK_RX = /^\s*[-*]\s+\[[ xX]\]\s+/;
const VOLATILE_DATE_RX = /^(?:last\s+updated|updated)\s*:\s*\d{4}-\d{2}-\d{2}\b/i;

function classifyAdvisoryFile(posixPath) {
  const lower = posixPath.toLowerCase();
  const base = path.posix.basename(lower);
  if (STANDING_FILES.has(base)) return 'standing';
  if (base === 'skill.md') return 'skill';
  if (lower === '.github/copilot-instructions.md') return 'standing';
  if (/^(?:.*\/)?rules\/.+\.md$/.test(lower)) return 'rule';
  if (/^(?:.*\/)?references\/.+\.md$/.test(lower)) return 'reference';
  return null;
}

function formatCodepoint(ch) {
  return `U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`;
}

const ASCII_TREE_RX = /[├└]──/;
const KEBAB_NAME_RX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function validateSkillSchema(posix, raw, findings) {
  const parsed = parseFrontmatter(raw, { allowNestedMaps: true });
  if (!parsed.hasFrontmatter) {
    findings.push(
      createFinding({
        ruleId: 'advisory/skill-schema',
        severity: 'error',
        message: 'SKILL.md is missing YAML frontmatter.',
        file: posix,
        line: 1,
        remediation: 'Add agentskills.io YAML frontmatter with name and description.',
      }),
    );
    return;
  }
  if (parsed.error || !parsed.data) {
    findings.push(
      createFinding({
        ruleId: 'advisory/skill-schema',
        severity: 'error',
        message: `SKILL.md frontmatter is invalid: ${parsed.error ?? 'malformed YAML'}`,
        file: posix,
        line: 1,
        remediation: 'Fix the YAML frontmatter delimiters and entries in SKILL.md.',
      }),
    );
    return;
  }

  const data = parsed.data;
  const keyLines = parsed.keyLines ?? {};
  const nameVal = typeof data.name === 'string' ? data.name.trim() : '';
  const descVal = typeof data.description === 'string' ? data.description.trim() : '';
  const parentDir = path.posix.basename(path.posix.dirname(posix));

  if (!nameVal || !KEBAB_NAME_RX.test(nameVal) || nameVal.length > 64) {
    findings.push(
      createFinding({
        ruleId: 'advisory/skill-schema',
        severity: 'error',
        message: 'SKILL.md frontmatter requires a lowercase kebab-case "name" (<= 64 chars).',
        file: posix,
        line: keyLines.name ?? 1,
        remediation: `Set "name: ${parentDir}" in SKILL.md frontmatter.`,
      }),
    );
  } else if (parentDir && parentDir !== '.' && parentDir !== 'skills' && nameVal !== parentDir) {
    findings.push(
      createFinding({
        ruleId: 'advisory/skill-schema',
        severity: 'error',
        message: `SKILL.md name "${nameVal}" does not match parent directory "${parentDir}".`,
        file: posix,
        line: keyLines.name ?? 1,
        remediation: `Rename skill directory or set "name: ${parentDir}".`,
      }),
    );
  }

  if (!descVal || descVal.length > 1024) {
    findings.push(
      createFinding({
        ruleId: 'advisory/skill-schema',
        severity: 'error',
        message: 'SKILL.md frontmatter requires a non-empty "description" (<= 1024 chars).',
        file: posix,
        line: keyLines.description ?? 1,
        remediation: 'Add a concise description (<= 1024 chars) to SKILL.md frontmatter.',
      }),
    );
  }

  for (const forbidden of ['version', 'tags']) {
    if (Object.prototype.hasOwnProperty.call(data, forbidden)) {
      findings.push(
        createFinding({
          ruleId: 'advisory/skill-schema',
          severity: 'error',
          message: `SKILL.md places "${forbidden}" at top level instead of inside "metadata:".`,
          file: posix,
          line: keyLines[forbidden] ?? 1,
          remediation: `Move "${forbidden}" inside the string-valued "metadata:" map per agentskills.io.`,
        }),
      );
    }
  }

  if (Object.prototype.hasOwnProperty.call(data, 'metadata')) {
    const meta = data.metadata;
    const isStringMap =
      meta !== null &&
      typeof meta === 'object' &&
      !Array.isArray(meta) &&
      Object.values(meta).every((v) => typeof v === 'string');
    if (!isStringMap) {
      findings.push(
        createFinding({
          ruleId: 'advisory/skill-schema',
          severity: 'error',
          message: 'SKILL.md "metadata:" must be a map of string values per agentskills.io.',
          file: posix,
          line: keyLines.metadata ?? 1,
          remediation: 'Ensure every entry under "metadata:" is a quoted string value.',
        }),
      );
    }
  }
}

/** Check advisory files (AGENTS.md, CLAUDE.md, GEMINI.md, SKILL.md) for bidi-Unicode, budgets, schema, and volatile state. */
export function checkAdvisory({ cwd, config, targetFiles }) {
  const findings = [];

  for (const relFile of targetFiles) {
    const posix = toPosixPath(relFile);
    const kind = classifyAdvisoryFile(posix);
    if (!kind) continue;

    const absPath = resolveContainedPath(cwd, posix);
    if (!absPath || !fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) continue;

    const raw = fs.readFileSync(absPath, 'utf8').replace(/\r\n/g, '\n');
    const lines = raw.split('\n');
    if (lines.length > 0 && lines[lines.length - 1] === '') {
      lines.pop();
    }

    let inFence = false;
    let fenceChar = '';
    for (let i = 0; i < lines.length; i++) {
      const lineNumber = i + 1;
      const line = lines[i];

      BIDI_CONTROL_RX.lastIndex = 0;
      const bidiMatch = BIDI_CONTROL_RX.exec(line);
      if (bidiMatch) {
        const cp = formatCodepoint(bidiMatch[0]);
        findings.push(
          createFinding({
            ruleId: 'advisory/bidi-unicode',
            severity: 'error',
            message: `Trojan-Source bidirectional control character (${cp}) detected in advisory file.`,
            file: posix,
            line: lineNumber,
            column: bidiMatch.index + 1,
            remediation: `Remove hidden Unicode control character ${cp} from ${posix}.`,
          }),
        );
      }

      if (kind === 'standing') {
        const fenceMatch = line.trim().match(/^(`{3,}|~{3,})/);
        if (fenceMatch) {
          const ch = fenceMatch[1][0];
          if (!inFence) {
            inFence = true;
            fenceChar = ch;
          } else if (ch === fenceChar) {
            inFence = false;
            fenceChar = '';
          }
          continue;
        }
        if (inFence) continue;

        if (
          VOLATILE_HEADING_RX.test(line.trim()) ||
          VOLATILE_TASK_RX.test(line) ||
          VOLATILE_DATE_RX.test(line.trim())
        ) {
          findings.push(
            createFinding({
              ruleId: 'advisory/volatile-state',
              severity: 'warning',
              message: `Standing advisory file contains volatile status/task/date content (violates static-prefix & Non-Inferability rule).`,
              file: posix,
              line: lineNumber,
              remediation: 'Keep standing instruction files static; move status trackers and to-dos to maps or issues.',
            }),
          );
        }
      }
    }

    let treeLines = 0;
    if (kind === 'standing' && config?.rules?.nonInferability !== false) {
      for (const line of lines) {
        if (ASCII_TREE_RX.test(line)) treeLines++;
      }
      if (treeLines >= 4) {
        findings.push(
          createFinding({
            ruleId: 'advisory/inferable-bloat',
            severity: 'warning',
            message: `Standing advisory file contains an ASCII directory tree (${treeLines} lines) inferable from the repository layout.`,
            file: posix,
            line: 1,
            remediation: 'Remove directory trees from standing instruction files to preserve prompt-prefix cache and non-inferability.',
          }),
        );
      }
    }

    if (kind === 'skill') {
      validateSkillSchema(posix, raw, findings);
    }

    if (kind === 'standing' || kind === 'skill') {
      const maxLines = kind === 'standing' ? STANDING_MAX_LINES : SKILL_MAX_LINES;
      const maxTokens = kind === 'standing' ? STANDING_MAX_TOKENS : SKILL_MAX_TOKENS;
      const approxTokens = Math.ceil(raw.length / 4);

      if (lines.length > maxLines || approxTokens > maxTokens) {
        findings.push(
          createFinding({
            ruleId: 'advisory/budget-exceeded',
            severity: 'error',
            message: `Advisory file exceeds budget (${lines.length}/${maxLines} lines, ~${approxTokens}/${maxTokens} tokens).`,
            file: posix,
            line: 1,
            remediation: `Trim ${posix} or move details into progressive-disclosure references/.`,
          }),
        );
      }
    }
  }

  return findings;
}
