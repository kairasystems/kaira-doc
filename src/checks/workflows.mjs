import fs from 'node:fs';
import { createFinding, toPosixPath } from '../findings.mjs';
import { resolveContainedPath } from '../utils.mjs';

const WORKFLOW_FILE_RX = /^\.(?:github|forgejo)\/workflows\/[^/]+\.ya?ml$/i;
const FULL_SHA_RX = /^[0-9a-f]{40}$/i;
const DOCKER_SHA_RX = /^docker:\/\/[^\s@]+@sha256:[0-9a-f]{64}$/i;
const UNTRUSTED_EXPR_INNER_RX =
  /\b(?:github\.event\.(?:issue|pull_request|comment|review|review_comment|discussion)\.(?:title|body)|github\.event\.pull_request\.head\.(?:ref|label)|github\.event\.(?:commits(?:\[[^\]]+\])?|head_commit)\.(?:message|author\.(?:name|email))|github\.head_ref)\b/;
const UNTRUSTED_HEAD_REF_PLAIN_RX =
  /(?:github\.event\.pull_request\.head\.(?:sha|ref|repo\.full_name)|github\.event\.workflow_run\.head_(?:sha|branch|repository\.full_name)|github\.head_ref)/;
const QUOTED_KV_RX = /^(?:-\s*)?(?:"([^"]+)"|'([^']+)'|([A-Za-z0-9_.-]+))\s*:\s*(.*)$/;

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

function extractExprSpans(text) {
  const spans = [];
  let pos = 0;
  while (pos < text.length) {
    const start = text.indexOf('${{', pos);
    if (start === -1) break;
    const end = text.indexOf('}}', start + 3);
    if (end === -1) break;
    spans.push({ start, end, inner: text.slice(start + 3, end) });
    pos = end + 2;
  }
  return spans;
}

function hasUntrustedExpression(text) {
  if (!text.includes('${{')) return false;
  for (const span of extractExprSpans(text)) {
    if (UNTRUSTED_EXPR_INNER_RX.test(span.inner)) return true;
  }
  return false;
}

function hasUntrustedHeadRef(text) {
  if (UNTRUSTED_HEAD_REF_PLAIN_RX.test(text)) return true;
  if (!text.includes('refs/pull/')) return false;
  for (const span of extractExprSpans(text)) {
    if (
      text.slice(Math.max(0, span.start - 10), span.start).endsWith('refs/pull/') &&
      /^\/(?:merge|head)\b/.test(text.slice(span.end + 2))
    ) {
      return true;
    }
  }
  return false;
}

function parseYamlKv(cleaned) {
  const m = cleaned.match(QUOTED_KV_RX);
  if (!m) return null;
  const key = (m[1] ?? m[2] ?? m[3] ?? '').trim();
  const value = (m[4] ?? '').trim();
  return key ? { key, value } : null;
}

function expandFlowEntries(cleaned) {
  let body = cleaned.trim();
  if (body.startsWith('-')) {
    body = body.slice(1).trim();
  }
  if (!body.startsWith('{')) return [cleaned];
  const closeIdx = body.lastIndexOf('}');
  if (closeIdx <= 0) return [cleaned];
  const inner = body.slice(1, closeIdx);
  const items = [];
  let cur = '';
  let quote = null;
  let braceDepth = 0;
  let bracketDepth = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (quote) {
      cur += ch;
      if (ch === '\\' && quote === '"' && i + 1 < inner.length) {
        cur += inner[++i];
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
    } else if (ch === '{') {
      braceDepth++;
      cur += ch;
    } else if (ch === '}') {
      if (braceDepth > 0) braceDepth--;
      cur += ch;
    } else if (ch === '[') {
      bracketDepth++;
      cur += ch;
    } else if (ch === ']') {
      if (bracketDepth > 0) bracketDepth--;
      cur += ch;
    } else if (ch === ',' && braceDepth === 0 && bracketDepth === 0) {
      if (cur.trim()) items.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) items.push(cur.trim());
  const flattened = [];
  for (const entry of items) {
    const kv = parseYamlKv(entry);
    if (kv && kv.value.startsWith('{') && kv.value.endsWith('}')) {
      flattened.push(`${kv.key}:`);
      for (const nested of expandFlowEntries(kv.value)) {
        flattened.push(nested);
      }
    } else {
      flattened.push(entry);
    }
  }
  return flattened.length > 0 ? flattened : [cleaned];
}

function hasUntrustedTrigger(lines) {
  let inOnBlock = false;
  let onIndent = -1;

  for (const rawLine of lines) {
    const cleaned = stripYamlComment(rawLine);
    if (!cleaned) continue;
    const indent = rawLine.match(/^(\s*)/)[1].length;

    if (indent === 0) {
      const kv = parseYamlKv(cleaned);
      if (kv && kv.key === 'on') {
        if (/\b(?:pull_request_target|workflow_run)\b/.test(kv.value)) {
          return true;
        }
        inOnBlock = kv.value === '' || kv.value.startsWith('{') || kv.value.startsWith('[');
        onIndent = indent;
      } else {
        inOnBlock = false;
      }
      continue;
    }

    if (inOnBlock && indent > onIndent) {
      const noDash = cleaned.replace(/^-\s*/, '').replace(/^\[/, '').replace(/\]$/, '').trim();
      const firstToken = unquoteYaml(noDash.split(':')[0].split(',')[0].trim());
      if (firstToken === 'pull_request_target' || firstToken === 'workflow_run') {
        return true;
      }
    } else if (inOnBlock && indent <= onIndent) {
      inOnBlock = false;
    }
  }
  return false;
}

function checkActionPinning(ref, posix, lineNumber, findings) {
  if (!ref || ref.startsWith('./')) return;
  if (ref.startsWith('docker://')) {
    if (!DOCKER_SHA_RX.test(ref)) {
      findings.push(
        createFinding({
          ruleId: 'workflows/unpinned-action',
          severity: 'error',
          message: `Docker action "${ref}" is not pinned to an immutable sha256 digest.`,
          file: posix,
          line: lineNumber,
          remediation: 'Pin docker:// actions to an explicit @sha256:<64-hex-digest>.',
        }),
      );
    }
    return;
  }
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

function flushStepCheck(step, isUntrustedTrigger, posix, findings) {
  if (!step || !isUntrustedTrigger || !step.hasCheckoutUses) return;
  for (const { line, text } of step.refLines) {
    if (hasUntrustedHeadRef(text)) {
      findings.push(
        createFinding({
          ruleId: 'workflows/pull-request-target-checkout',
          severity: 'error',
          message: 'Privileged workflow trigger checks out untrusted PR/workflow_run head ref or fork repository.',
          file: posix,
          line,
          remediation: 'Use pull_request without privileged secrets, or avoid checking out untrusted PR head refs/repositories.',
        }),
      );
    }
  }
}

const BLOCK_SCALAR_RX = /^[|>](?:[+-]?\d+|\d+[+-]?|[+-]?)$/;

function pushUntrustedExprFinding(findings, posix, line) {
  findings.push(
    createFinding({
      ruleId: 'workflows/untrusted-expression',
      severity: 'error',
      message: 'Untrusted github.event.* expression interpolated directly in workflow run/script block.',
      file: posix,
      line,
      remediation: 'Pass untrusted event fields through step env: variables instead of ${{ ... }} inside run:/script:.',
    }),
  );
}

/** Check GitHub/Forgejo Actions workflows for SHA pinning, least-privilege permissions, checkout hazards, and expression injection. */
export function checkWorkflows({ cwd, targetFiles }) {
  const findings = [];

  for (const relFile of targetFiles) {
    const posix = toPosixPath(relFile);
    if (!WORKFLOW_FILE_RX.test(posix)) continue;

    const absPath = resolveContainedPath(cwd, posix);
    if (!absPath || !fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) continue;

    const raw = fs.readFileSync(absPath, 'utf8').replace(/\r\n/g, '\n');
    const lines = raw.split('\n');

    let hasTopLevelPermissions = false;
    const isUntrustedTrigger = hasUntrustedTrigger(lines);

    let pendingScriptBlock = null;
    let pendingMultilineKey = null;
    let currentStep = null;

    const flushScriptBlock = () => {
      if (!pendingScriptBlock) return;
      const fullText = pendingScriptBlock.lines.join('\n');
      const reportedLines = new Set();
      for (const span of extractExprSpans(fullText)) {
        if (!UNTRUSTED_EXPR_INNER_RX.test(span.inner)) continue;
        const relLine = fullText.slice(0, span.start).split('\n').length - 1;
        const findingLine = pendingScriptBlock.startLine + relLine;
        if (reportedLines.has(findingLine)) continue;
        reportedLines.add(findingLine);
        pushUntrustedExprFinding(findings, posix, findingLine);
      }
      pendingScriptBlock = null;
    };

    const flushMultilineKey = () => {
      if (!pendingMultilineKey) return;
      const joined = pendingMultilineKey.parts.join(' ').trim();
      if (pendingMultilineKey.key === 'uses') {
        const ref = unquoteYaml(joined);
        if (currentStep && ref.startsWith('actions/checkout@')) {
          currentStep.hasCheckoutUses = true;
        }
        checkActionPinning(ref, posix, pendingMultilineKey.lineNumber, findings);
      } else if (pendingMultilineKey.key === 'ref' || pendingMultilineKey.key === 'repository') {
        currentStep?.refLines.push({ line: pendingMultilineKey.lineNumber, text: joined });
      }
      pendingMultilineKey = null;
    };

    for (let i = 0; i < lines.length; i++) {
      const lineNumber = i + 1;
      const rawLine = lines[i];
      const indent = rawLine.match(/^(\s*)/)[1].length;
      const trimmed = rawLine.trim();

      if (pendingScriptBlock) {
        if (trimmed === '' || indent > pendingScriptBlock.indent) {
          pendingScriptBlock.lines.push(rawLine);
          continue;
        }
        flushScriptBlock();
      }

      const cleaned = stripYamlComment(rawLine);
      if (!cleaned) continue;

      if (pendingMultilineKey) {
        if (indent > pendingMultilineKey.indent && !parseYamlKv(cleaned)) {
          pendingMultilineKey.parts.push(trimmed);
          continue;
        }
        flushMultilineKey();
      }

      const isListDash = cleaned.startsWith('- ') || cleaned === '-';
      if (isListDash) {
        flushStepCheck(currentStep, isUntrustedTrigger, posix, findings);
        currentStep = { indent, hasCheckoutUses: false, inWith: false, withIndent: -1, refLines: [] };
      } else if (currentStep && indent <= currentStep.indent) {
        flushStepCheck(currentStep, isUntrustedTrigger, posix, findings);
        currentStep = null;
      }

      if (currentStep?.inWith && indent <= currentStep.withIndent) {
        currentStep.inWith = false;
      }

      const expandedEntries = expandFlowEntries(cleaned);
      for (const entry of expandedEntries) {
        const kv = parseYamlKv(entry);
        if (!kv) continue;
        const keyLower = kv.key.toLowerCase();

        if (indent === 0 && keyLower === 'permissions') {
          hasTopLevelPermissions = true;
        }

        if (keyLower === 'permissions' && kv.value && /^write-all\b/i.test(unquoteYaml(kv.value))) {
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
          continue;
        }

        if (keyLower === 'uses') {
          if (BLOCK_SCALAR_RX.test(kv.value) || kv.value === '') {
            pendingMultilineKey = { key: 'uses', indent, lineNumber, parts: [] };
          } else {
            const ref = unquoteYaml(kv.value);
            if (currentStep && ref.startsWith('actions/checkout@')) {
              currentStep.hasCheckoutUses = true;
            }
            checkActionPinning(ref, posix, lineNumber, findings);
          }
          continue;
        }

        if (currentStep && keyLower === 'with' && (kv.value === '' || kv.value.startsWith('{'))) {
          currentStep.inWith = true;
          currentStep.withIndent = isListDash ? indent + 2 : indent;
          if (kv.value.startsWith('{')) {
            for (const nestedEntry of expandFlowEntries(kv.value)) {
              const nestedKv = parseYamlKv(nestedEntry);
              if (!nestedKv) continue;
              const nestedKey = nestedKv.key.toLowerCase();
              if (nestedKey === 'ref' || nestedKey === 'repository') {
                currentStep.refLines.push({ line: lineNumber, text: unquoteYaml(nestedKv.value) });
              } else if (nestedKey === 'script' && hasUntrustedExpression(nestedKv.value)) {
                pushUntrustedExprFinding(findings, posix, lineNumber);
              }
            }
          }
          continue;
        }

        if (currentStep?.inWith && (keyLower === 'ref' || keyLower === 'repository')) {
          if (BLOCK_SCALAR_RX.test(kv.value) || kv.value === '') {
            pendingMultilineKey = { key: keyLower, indent, lineNumber, parts: [] };
          } else {
            currentStep.refLines.push({ line: lineNumber, text: unquoteYaml(kv.value) });
          }
          continue;
        }

        if (keyLower === 'run' || (currentStep?.inWith && keyLower === 'script')) {
          const scriptIndent = isListDash ? indent + 2 : indent;
          const initialText = BLOCK_SCALAR_RX.test(kv.value) ? '' : kv.value;
          pendingScriptBlock = {
            indent: scriptIndent,
            startLine: lineNumber,
            lines: [initialText],
          };
        }
      }
    }

    flushScriptBlock();
    flushMultilineKey();
    flushStepCheck(currentStep, isUntrustedTrigger, posix, findings);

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
