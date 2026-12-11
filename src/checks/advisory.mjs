import fs from 'node:fs';
import path from 'node:path';
import { createFinding, toPosixPath } from '../findings.mjs';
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

/** Check advisory files (AGENTS.md, CLAUDE.md, GEMINI.md, SKILL.md) for bidi-Unicode, budgets, and volatile state. */
export function checkAdvisory({ cwd, targetFiles }) {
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
