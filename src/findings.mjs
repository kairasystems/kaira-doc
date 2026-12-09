export const EXIT_CLEAN = 0;
export const EXIT_VIOLATION = 1;
export const EXIT_ERROR = 2;

const VALID_SEVERITIES = new Set(['error', 'warning', 'note']);
const VALID_STATUSES = new Set(['fail', 'skipped']);
export const VALID_FORMATS = new Set(['text', 'json', 'sarif']);
const SARIF_SCHEMA =
  'https://raw.githubusercontent.com/oasis-tcs/sarif-spec/main/Schemata/sarif-schema-2.1.0.json';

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

function formatText(findings) {
  const summary = summarize(findings);
  if (findings.length === 0) {
    return 'doc-guard: clean (0 findings)';
  }
  const lines = [];
  for (const f of findings) {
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

function formatSarif(findings, version) {
  const active = findings.filter((f) => f.status !== 'skipped');
  const rulesMap = new Map();
  for (const f of active) {
    if (!rulesMap.has(f.ruleId)) {
      rulesMap.set(f.ruleId, {
        id: f.ruleId,
        shortDescription: { text: f.ruleId },
      });
    }
  }
  const results = active.map((f) => {
    const result = {
      ruleId: f.ruleId,
      level: f.severity,
      message: { text: f.message },
    };
    if (f.file) {
      const physicalLocation = {
        artifactLocation: { uri: f.file },
      };
      if (f.line) {
        physicalLocation.region = {
          startLine: f.line,
          ...(f.column ? { startColumn: f.column } : {}),
        };
      }
      result.locations = [{ physicalLocation }];
    }
    return result;
  });

  return JSON.stringify(
    {
      $schema: SARIF_SCHEMA,
      version: '2.1.0',
      runs: [
        {
          tool: {
            driver: {
              name: 'doc-guard',
              version,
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

/** Serialize findings into text, json, or SARIF 2.1.0 format. */
export function formatFindings(findings, { format = 'text', version = '0.1.0' } = {}) {
  if (!VALID_FORMATS.has(format)) {
    throw new OperationalError(`Unsupported format: ${format}. Expected text, json, or sarif.`);
  }
  if (format === 'text') {
    return formatText(findings);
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
  return formatSarif(findings, version);
}
