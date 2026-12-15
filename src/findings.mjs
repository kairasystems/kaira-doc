import { createHash } from 'node:crypto';

export const EXIT_CLEAN = 0;
export const EXIT_VIOLATION = 1;
export const EXIT_ERROR = 2;

const VALID_SEVERITIES = new Set(['error', 'warning', 'note']);
const VALID_STATUSES = new Set(['fail', 'skipped']);
export const VALID_FORMATS = new Set(['text', 'json', 'sarif', 'markdown', 'github']);
const SARIF_SCHEMA =
  'https://raw.githubusercontent.com/oasis-tcs/sarif-spec/main/Schemata/sarif-schema-2.1.0.json';
const TOOL_INFO_URI = 'https://github.com/kairasystems/kaira-doc';

/** Error representing invalid CLI usage, configuration, or runtime environment. */
export class OperationalError extends Error {
  constructor(message) {
    super(message);
    this.name = 'OperationalError';
    this.exitCode = EXIT_ERROR;
  }
}

/** Normalize path separators to POSIX forward slashes for cross-platform findings. */
export function toPosixPath(filePath) {
  return String(filePath).replace(/\\/g, '/').replace(/^\.\//, '');
}

/** Compute a stable 32-hex-char kaira/v1 fingerprint for deduplication and baselining. */
export function computeFindingFingerprint(finding) {
  const payload = `${finding.ruleId}\0${finding.file ?? '<repo>'}\0${finding.line ?? 0}\0${finding.message}`;
  return createHash('sha256').update(payload, 'utf8').digest('hex').slice(0, 32);
}

/** Build a normalized Finding record owned by the doc-guard core engine. */
export function createFinding({
  ruleId,
  severity = 'error',
  message,
  file = null,
  line = null,
  column = null,
  remediation = null,
  status = 'fail',
}) {
  if (!ruleId || !message) {
    throw new OperationalError('Finding requires both ruleId and message.');
  }
  if (!VALID_SEVERITIES.has(severity)) {
    throw new OperationalError(`Invalid finding severity: ${severity}`);
  }
  if (!VALID_STATUSES.has(status)) {
    throw new OperationalError(`Invalid finding status: ${status}`);
  }
  return {
    ruleId,
    severity,
    message,
    file: file === null ? null : toPosixPath(file),
    line: line ?? null,
    column: column ?? null,
    remediation: remediation ?? null,
    status,
  };
}

/** Determine CLI exit code (0 clean/warnings/skipped, 1 error findings). */
export function resolveExitCode(findings) {
  const hasFailure = findings.some(
    (f) => f.status !== 'skipped' && f.severity === 'error',
  );
  return hasFailure ? EXIT_VIOLATION : EXIT_CLEAN;
}

function summarize(findings) {
  let errors = 0;
  let warnings = 0;
  let notes = 0;
  let skipped = 0;
  for (const f of findings) {
    if (f.status === 'skipped') {
      skipped++;
      continue;
    }
    if (f.severity === 'error') errors++;
    else if (f.severity === 'warning') warnings++;
    else notes++;
  }
  return { total: findings.length, errors, warnings, notes, skipped };
}

function formatText(findings, { quietSkipped = false } = {}) {
  const summary = summarize(findings);
  if (findings.length === 0) {
    return 'doc-guard: clean (0 findings)';
  }
  const lines = [];
  for (const f of findings) {
    if (quietSkipped && f.status === 'skipped') {
      continue;
    }
    const tag = f.status === 'skipped' ? 'skipped' : f.severity;
    const loc = f.file ? `${f.file}${f.line ? `:${f.line}` : ''}` : '<repo>';
    lines.push(`[${tag}] ${f.ruleId} (${loc}): ${f.message}`);
    if (f.remediation) {
      lines.push(`  fix: ${f.remediation}`);
    }
  }
  lines.push(
    `doc-guard: ${summary.errors} error(s), ${summary.warnings} warning(s), ${summary.notes} note(s), ${summary.skipped} skipped`,
  );
  return lines.join('\n');
}

function escapeMdCell(text) {
  return String(text ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ');
}

function formatMarkdown(findings, version) {
  const summary = summarize(findings);
  const active = findings.filter((f) => f.status !== 'skipped');
  const lines = [
    `## doc-guard Verification Summary (v${version})`,
    '',
    `- **Errors:** ${summary.errors}`,
    `- **Warnings:** ${summary.warnings}`,
    `- **Notes:** ${summary.notes}`,
    `- **Skipped:** ${summary.skipped}`,
  ];
  if (active.length === 0) {
    lines.push('', 'All active documentation and governance checks passed.');
    return lines.join('\n');
  }
  lines.push(
    '',
    '| Severity | Rule | Location | Message | Fix |',
    '|---|---|---|---|---|',
  );
  for (const f of active) {
    const loc = f.file ? `${f.file}${f.line ? `:${f.line}` : ''}` : '<repo>';
    lines.push(
      `| \`${f.severity}\` | \`${escapeMdCell(f.ruleId)}\` | \`${escapeMdCell(loc)}\` | ${escapeMdCell(f.message)} | ${escapeMdCell(f.remediation ?? '—')} |`,
    );
  }
  return lines.join('\n');
}

function escapeGhCommandValue(value) {
  return String(value ?? '')
    .replace(/%/g, '%25')
    .replace(/\r/g, '%0D')
    .replace(/\n/g, '%0A');
}

function escapeGhCommandProp(value) {
  return escapeGhCommandValue(value)
    .replace(/:/g, '%3A')
    .replace(/,/g, '%2C');
}

function formatGithubAnnotations(findings) {
  const active = findings.filter((f) => f.status !== 'skipped');
  if (active.length === 0) {
    return '';
  }
  const lines = [];
  for (const f of active) {
    const level = f.severity === 'error' ? 'error' : f.severity === 'warning' ? 'warning' : 'notice';
    const props = [];
    if (f.file) props.push(`file=${escapeGhCommandProp(f.file)}`);
    if (f.line) props.push(`line=${f.line}`);
    if (f.column) props.push(`col=${f.column}`);
    const propStr = props.length > 0 ? ` ${props.join(',')}` : '';
    lines.push(`::${level}${propStr}::[${escapeGhCommandValue(f.ruleId)}] ${escapeGhCommandValue(f.message)}`);
  }
  return lines.join('\n');
}

function formatSarif(findings, version, fallbackFile = '.doc-guard.json') {
  const active = findings.filter((f) => f.status !== 'skipped');
  const rulesMap = new Map();
  const ruleIndexMap = new Map();
  for (const f of active) {
    if (!rulesMap.has(f.ruleId)) {
      ruleIndexMap.set(f.ruleId, rulesMap.size);
      const ruleDef = {
        id: f.ruleId,
        name: f.ruleId,
        shortDescription: { text: f.ruleId },
        helpUri: TOOL_INFO_URI,
        defaultConfiguration: { level: f.severity },
      };
      if (f.remediation) {
        ruleDef.help = { text: f.remediation };
      }
      rulesMap.set(f.ruleId, ruleDef);
    } else if (f.remediation && !rulesMap.get(f.ruleId).help) {
      rulesMap.get(f.ruleId).help = { text: f.remediation };
    }
  }

  const results = active.map((f) => {
    const physicalLocation = f.file
      ? {
          artifactLocation: { uri: f.file, uriBaseId: '%SRCROOT%' },
          ...(f.line
            ? {
                region: {
                  startLine: f.line,
                  ...(f.column ? { startColumn: f.column } : {}),
                },
              }
            : {}),
        }
      : {
          artifactLocation: { uri: fallbackFile, uriBaseId: '%SRCROOT%' },
          region: { startLine: 1 },
        };

    const result = {
      ruleId: f.ruleId,
      ruleIndex: ruleIndexMap.get(f.ruleId),
      level: f.severity,
      message: { text: f.message },
      locations: [{ physicalLocation }],
      partialFingerprints: {
        'kaira/v1': computeFindingFingerprint(f),
      },
    };
    if (f.remediation) {
      result.properties = { remediation: f.remediation };
    }
    return result;
  });

  return JSON.stringify(
    {
      $schema: SARIF_SCHEMA,
      version: '2.1.0',
      runs: [
        {
          automationDetails: {
            id: 'kaira-doc/',
          },
          tool: {
            driver: {
              name: 'doc-guard',
              version,
              informationUri: TOOL_INFO_URI,
              rules: [...rulesMap.values()],
            },
          },
          results,
        },
      ],
    },
    null,
    2,
  );
}

/** Serialize findings into text, json, sarif, markdown, or github annotation format. */
export function formatFindings(
  findings,
  { format = 'text', version = '0.3.0', quietSkipped = false, fallbackFile = '.doc-guard.json' } = {},
) {
  if (!VALID_FORMATS.has(format)) {
    throw new OperationalError(
      `Unsupported format: ${format}. Expected text, json, sarif, markdown, or github.`,
    );
  }
  if (format === 'text') {
    return formatText(findings, { quietSkipped });
  }
  if (format === 'markdown') {
    return formatMarkdown(findings, version);
  }
  if (format === 'github') {
    return formatGithubAnnotations(findings);
  }
  if (format === 'json') {
    return JSON.stringify(
      {
        version,
        exitCode: resolveExitCode(findings),
        summary: summarize(findings),
        findings,
      },
      null,
      2,
    );
  }
  return formatSarif(findings, version, fallbackFile);
}
