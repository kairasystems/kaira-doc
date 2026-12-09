import fs from 'node:fs';
import path from 'node:path';
import { createFinding, toPosixPath } from '../findings.mjs';

const WORKFLOW_FILE_RX = /^\.github\/workflows\/[^/]+\.ya?ml$/;
const FULL_SHA_RX = /^[0-9a-f]{40}$/i;
const UNTRUSTED_EXPR_RX =
  /\$\{\{[^}]*\b(?:github\.event\.(?:issue|pull_request|comment|review|review_comment|discussion)\.(?:title|body)|github\.event\.pull_request\.head\.ref|github\.event\.(?:commits(?:\[[^\]]+\])?|head_commit)\.message|github\.head_ref)\b[^}]*\}\}/;
const UNTRUSTED_HEAD_REF_RX =
  /(?:github\.event\.pull_request\.head\.(?:sha|ref)|github\.head_ref|refs\/pull\/\$\{\{[^}]+\}\}\/(?:merge|head))/;

function stripYamlComment(raw) {
  let quote = null;
  let escaped = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (quote) {
      if (quote === '"' && escaped) {
        escaped = false;
        continue;
      }
      if (quote === '"' && ch === '\\') {
        escaped = true;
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

function unquoteYaml(val) {
  const trimmed = val.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function hasPullRequestTargetTrigger(lines) {
  let inOnBlock = false;
  let onIndent = -1;

  for (const rawLine of lines) {
    const cleaned = stripYamlComment(rawLine);
    if (!cleaned) continue;
    const indent = rawLine.match(/^(\s*)/)[1].length;

    if (indent === 0) {
      const topOn = cleaned.match(/^(?:"on"|'on'|on)\s*:\s*(.*)$/);
      if (topOn) {
        const val = topOn[1].trim();
        if (/\bpull_request_target\b/.test(val)) {
          return true;
        }
        inOnBlock = val === '';
        onIndent = indent;
      } else {
        inOnBlock = false;
      }
      continue;
    }

    if (inOnBlock && indent > onIndent) {
      if (/^(?:-\s*)?["']?pull_request_target["']?\b/.test(cleaned)) {
        return true;
      }
    } else if (inOnBlock && indent <= onIndent) {
      inOnBlock = false;
    }
  }
  return false;
}

function flushStepCheck(step, isPrTarget, posix, findings) {
  if (!step || !isPrTarget || !step.hasCheckoutUses) return;
  for (const { line, text } of step.refLines) {
    if (UNTRUSTED_HEAD_REF_RX.test(text)) {
      findings.push(
        createFinding({
          ruleId: 'workflows/pull-request-target-checkout',
          severity: 'error',
          message: 'pull_request_target workflow checks out untrusted PR head ref.',
          file: posix,
          line,
          remediation: 'Use pull_request without privileged secrets, or avoid checking out untrusted PR head refs.',
        }),
      );
    }
  }
}

/** Check GitHub Actions workflows for SHA pinning, least-privilege permissions, pull_request_target hazards, and expression injection. */
export function checkWorkflows({ cwd, targetFiles }) {
  const findings = [];

  for (const relFile of targetFiles) {
    const posix = toPosixPath(relFile);
    if (!WORKFLOW_FILE_RX.test(posix)) continue;

    const absPath = path.join(cwd, posix);
    if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) continue;

    const raw = fs.readFileSync(absPath, 'utf8').replace(/\r\n/g, '\n');
    const lines = raw.split('\n');

    let hasTopLevelPermissions = false;
    const isPrTarget = hasPullRequestTargetTrigger(lines);

    let inRunBlock = false;
    let runIndent = -1;
    let currentStep = null;

    for (let i = 0; i < lines.length; i++) {
      const lineNumber = i + 1;
      const rawLine = lines[i];
      const indent = rawLine.match(/^(\s*)/)[1].length;
      const trimmed = rawLine.trim();

      if (inRunBlock) {
        if (trimmed === '' || indent > runIndent) {
          if (UNTRUSTED_EXPR_RX.test(rawLine)) {
            findings.push(
              createFinding({
                ruleId: 'workflows/untrusted-expression',
                severity: 'error',
                message: 'Untrusted github.event.* expression interpolated directly in workflow run script.',
                file: posix,
                line: lineNumber,
                remediation: 'Pass untrusted event fields through step env: variables instead of ${{ ... }} inside run:.',
              }),
            );
          }
          continue;
        }
        inRunBlock = false;
        runIndent = -1;
      }

      const cleaned = stripYamlComment(rawLine);
      if (!cleaned) continue;

      if (indent === 0 && /^permissions\s*:/.test(cleaned)) {
        hasTopLevelPermissions = true;
      }

      const permMatch = cleaned.match(/^permissions\s*:\s*(.+)$/);
      if (permMatch && /^write-all\b/i.test(unquoteYaml(permMatch[1]))) {
        findings.push(
          createFinding({
            ruleId: 'workflows/excessive-permissions',
            severity: 'error',
            message: 'Workflow grants excessive "permissions: write-all".',
            file: posix,
            line: lineNumber,
            remediation: 'Use "permissions: read-all" or minimal explicit scopes like "contents: read".',
          }),
        );
      }

      const isListDash = cleaned.startsWith('- ') || cleaned === '-';
      if (isListDash) {
        flushStepCheck(currentStep, isPrTarget, posix, findings);
        currentStep = { indent, hasCheckoutUses: false, inWith: false, withIndent: -1, refLines: [] };
      } else if (currentStep && indent <= currentStep.indent) {
        flushStepCheck(currentStep, isPrTarget, posix, findings);
        currentStep = null;
      }

      if (currentStep?.inWith && indent <= currentStep.withIndent) {
        currentStep.inWith = false;
      }

      const usesMatch = cleaned.match(/^(?:-\s*)?uses\s*:\s*(.+)$/);
      if (usesMatch) {
        const ref = unquoteYaml(usesMatch[1]);
        if (currentStep && ref.startsWith('actions/checkout@')) {
          currentStep.hasCheckoutUses = true;
        }

        if (!ref.startsWith('./') && !ref.startsWith('docker://')) {
          const atIdx = ref.lastIndexOf('@');
          const versionPart = atIdx === -1 ? '' : ref.slice(atIdx + 1);
          if (!FULL_SHA_RX.test(versionPart)) {
            findings.push(
              createFinding({
                ruleId: 'workflows/unpinned-action',
                severity: 'error',
                message: `Action "${ref}" is not pinned to a full 40-character commit SHA.`,
                file: posix,
                line: lineNumber,
                remediation: 'Pin third-party actions to a 40-char commit SHA with an optional version comment.',
              }),
            );
          }
        }
        continue;
      }

      if (currentStep && /^(?:-\s*)?with\s*:\s*$/.test(cleaned)) {
        currentStep.inWith = true;
        currentStep.withIndent = isListDash ? indent + 2 : indent;
        continue;
      }

      if (currentStep?.inWith && /^ref\s*:/.test(cleaned)) {
        currentStep.refLines.push({ line: lineNumber, text: cleaned });
        continue;
      }

      const runMatch = cleaned.match(/^(?:-\s*)?run\s*:\s*(.*)$/);
      if (runMatch) {
        const runVal = runMatch[1].trim();
        if (/^[|>](?:[+-]?\d+|\d+[+-]?|[+-]?)$/.test(runVal)) {
          inRunBlock = true;
          runIndent = isListDash ? indent + 2 : indent;
        } else if (UNTRUSTED_EXPR_RX.test(runVal)) {
          findings.push(
            createFinding({
              ruleId: 'workflows/untrusted-expression',
              severity: 'error',
              message: 'Untrusted github.event.* expression interpolated directly in workflow run command.',
              file: posix,
              line: lineNumber,
              remediation: 'Pass untrusted event fields through step env: variables instead of ${{ ... }} inside run:.',
            }),
          );
        }
      }
    }

    flushStepCheck(currentStep, isPrTarget, posix, findings);

    if (!hasTopLevelPermissions) {
      findings.push(
        createFinding({
          ruleId: 'workflows/missing-permissions',
          severity: 'error',
          message: 'Workflow is missing a top-level least-privilege "permissions:" block.',
          file: posix,
          line: 1,
          remediation: 'Declare top-level "permissions: { contents: read }" (or "permissions: read-all").',
        }),
      );
    }
  }

  return findings;
}
