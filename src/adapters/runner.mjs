import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { OperationalError, createFinding, toPosixPath } from '../findings.mjs';
import {
  resolveContainedPath,
  resolveGitMergeBase,
  resolveSafeExecutable,
  resolveWindowsCmdShim,
  runGitCommand,
} from '../utils.mjs';
import {
  DEFAULT_REFERENCES_DIR,
  detectLanguages,
  getProfileByLanguage,
  loadLanguageProfiles,
  parseCommandString,
} from '../profiles.mjs';

export const OPTIONAL_ADAPTERS = [
  'markdownlint-cli2',
  'rumdl',
  'vale',
  'cspell',
  'lychee',
  'zizmor',
  'actionlint',
  'pinact',
  'reuse',
  'oasdiff',
];

const OPENAPI_CANDIDATES = [
  'api/openapi.yaml',
  'api/openapi.yml',
  'api/openapi.json',
  'openapi.yaml',
  'openapi.yml',
  'openapi.json',
  'docs/openapi.yaml',
  'docs/openapi.yml',
  'docs/openapi.json',
];

const UNSAFE_CMD_ARG_RX = /[&|<>^%"!();,\0\r\n]/;

/** Default cross-platform PATH command probe excluding repository cwd unless allowLocalBins is enabled. */
export function defaultProbeCommand(command, cwd = process.cwd(), opts = {}) {
  return Boolean(resolveSafeExecutable(command, cwd, opts));
}

/** Execute an external adapter binary from safe PATH with shell disabled and non-throwing exit capture. */
export function defaultExecAdapter(
  binary,
  args,
  { cwd = process.cwd(), timeoutMs = 30000, allowLocalBins = false } = {},
) {
  const safeBinary = resolveSafeExecutable(binary, cwd, { allowLocalBins });
  if (!safeBinary) {
    return {
      exitCode: 127,
      stdout: '',
      stderr: `Executable "${binary}" not found on safe PATH outside repository root.`,
      spawnError: `ENOENT: ${binary}`,
    };
  }
  let execBin = safeBinary;
  let execArgs = args;
  if (process.platform === 'win32' && /\.(?:cmd|bat)$/i.test(safeBinary)) {
    const jsEntry = resolveWindowsCmdShim(safeBinary, allowLocalBins ? cwd : null);
    if (jsEntry) {
      execBin = process.execPath;
      execArgs = [jsEntry, ...args];
    } else {
      if (UNSAFE_CMD_ARG_RX.test(safeBinary) || args.some((a) => UNSAFE_CMD_ARG_RX.test(String(a)))) {
        return {
          exitCode: 1,
          stdout: '',
          stderr: `Refusing to pass shell metacharacters to Windows batch wrapper "${binary}".`,
          spawnError: `UNSAFE_CMD_ARGS: ${binary}`,
        };
      }
      const sysCmd = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe');
      const resolvedCmd = fs.existsSync(sysCmd) ? sysCmd : resolveSafeExecutable('cmd.exe', cwd);
      if (!resolvedCmd) {
        return {
          exitCode: 127,
          stdout: '',
          stderr: 'Executable "cmd.exe" not found.',
          spawnError: 'ENOENT: cmd.exe',
        };
      }
      execBin = resolvedCmd;
      execArgs = ['/d', '/c', safeBinary, ...args];
    }
  }
  try {
    const stdout = execFileSync(execBin, execArgs, {
      cwd,
      env: { ...process.env, NoDefaultCurrentDirectoryInExePath: '1' },
      encoding: 'utf8',
      timeout: timeoutMs,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return {
      exitCode: 0,
      stdout: stdout ?? '',
      stderr: '',
      spawnError: null,
    };
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return {
        exitCode: 127,
        stdout: '',
        stderr: err.message ?? String(err),
        spawnError: err.message ?? String(err),
      };
    }
    const isExecFailure =
      err?.code === 'ETIMEDOUT' || err?.code === 'ENOBUFS' || Boolean(err?.signal);
    return {
      exitCode: typeof err?.status === 'number' ? err.status : 1,
      stdout: typeof err?.stdout === 'string' ? err.stdout : '',
      stderr: typeof err?.stderr === 'string' ? err.stderr : err?.message ?? String(err),
      spawnError: isExecFailure ? (err?.message ?? err?.code ?? String(err.signal)) : null,
    };
  }
}

/** Discover optional external adapters and native doctest runners from SSoT profiles. */
export function discoverAdapters({
  cwd = process.cwd(),
  languages = [],
  probeCommand = defaultProbeCommand,
  referencesDir = DEFAULT_REFERENCES_DIR,
  allowLocalBins = false,
} = {}) {
  const profiles = loadLanguageProfiles(referencesDir);
  const adapters = OPTIONAL_ADAPTERS.map((name) => ({
    name,
    available: Boolean(probeCommand(name, cwd, { allowLocalBins })),
  }));

  const doctests = [];
  const seenLangs = new Set();
  for (const lang of languages) {
    if (seenLangs.has(lang)) continue;
    seenLangs.add(lang);
    const profile = getProfileByLanguage(lang, profiles);
    if (!profile) continue;
    for (const command of profile.doctestCmd) {
      const { binary } = parseCommandString(command);
      doctests.push({
        language: lang,
        command,
        binary,
        available: Boolean(probeCommand(binary, cwd, { allowLocalBins })),
      });
    }
  }

  return { adapters, doctests };
}

function tryParseJson(text) {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return { ok: true, data: null };
  try {
    return { ok: true, data: JSON.parse(trimmed) };
  } catch (err) {
    return { ok: false, error: err?.message ?? 'Invalid JSON' };
  }
}

function summarizeOutput(stdout, stderr, spawnError) {
  const combined = [stderr, stdout, spawnError]
    .filter((s) => typeof s === 'string' && s.trim().length > 0)
    .join(' | ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!combined) return 'Adapter exited with non-zero status.';
  return combined.length > 240 ? `${combined.slice(0, 237)}...` : combined;
}

function normalizeMarkdownlint(result) {
  const findings = [];
  const raw = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^(.+?):(\d+)(?::(\d+))?\s+(MD\d+(?:\/[^\s]+)?)\s+(.+)$/);
    if (match) {
      findings.push(
        createFinding({
          ruleId: 'adapter/markdownlint-cli2',
          severity: 'error',
          file: toPosixPath(match[1]),
          line: Number(match[2]),
          column: match[3] ? Number(match[3]) : null,
          message: `${match[4]}: ${match[5]}`,
        }),
      );
    }
  }
  return findings;
}

function normalizeVale(result) {
  const parsed = tryParseJson(result.stdout);
  if (!parsed.ok) return { parseError: parsed.error, findings: [] };
  if (!parsed.data || typeof parsed.data !== 'object' || Array.isArray(parsed.data)) {
    return { parseError: null, findings: [] };
  }
  const findings = [];
  for (const [file, items] of Object.entries(parsed.data)) {
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      const rawSev = String(item?.Severity ?? 'error').toLowerCase();
      const severity = rawSev === 'suggestion' ? 'note' : rawSev === 'warning' ? 'warning' : 'error';
      const column = Array.isArray(item?.Span) && Number.isInteger(item.Span[0]) ? item.Span[0] : null;
      findings.push(
        createFinding({
          ruleId: 'adapter/vale',
          severity,
          file: toPosixPath(file),
          line: Number.isInteger(item?.Line) ? item.Line : null,
          column,
          message: `${item?.Check ?? 'Vale'}: ${item?.Message ?? 'Style issue'}`,
        }),
      );
    }
  }
  return { parseError: null, findings };
}

function normalizeLychee(result) {
  const parsed = tryParseJson(result.stdout);
  if (!parsed.ok) return { parseError: parsed.error, findings: [] };
  if (!parsed.data || typeof parsed.data !== 'object') return { parseError: null, findings: [] };
  const failMap = parsed.data.fail_map;
  if (!failMap || typeof failMap !== 'object') return { parseError: null, findings: [] };
  const findings = [];
  for (const [file, items] of Object.entries(failMap)) {
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      const statusText = item?.status?.text ?? item?.status ?? 'Link check failed';
      findings.push(
        createFinding({
          ruleId: 'adapter/lychee',
          severity: 'error',
          file: toPosixPath(file),
          message: `${item?.url ?? '<unknown url>'} (${statusText})`,
        }),
      );
    }
  }
  return { parseError: null, findings };
}

function normalizeActionlint(result) {
  const parsed = tryParseJson(result.stdout);
  if (!parsed.ok) return { parseError: parsed.error, findings: [] };
  if (!Array.isArray(parsed.data)) return { parseError: null, findings: [] };
  return {
    parseError: null,
    findings: parsed.data.map((item) =>
      createFinding({
        ruleId: 'adapter/actionlint',
        severity: 'error',
        file: item?.filepath ? toPosixPath(item.filepath) : null,
        line: Number.isInteger(item?.line) ? item.line : null,
        column: Number.isInteger(item?.column) ? item.column : null,
        message: `${item?.kind ? `${item.kind}: ` : ''}${item?.message ?? 'Workflow lint error'}`,
      }),
    ),
  };
}

function normalizeZizmor(result) {
  const parsed = tryParseJson(result.stdout);
  if (!parsed.ok) return { parseError: parsed.error, findings: [] };
  if (!Array.isArray(parsed.data)) return { parseError: null, findings: [] };
  return {
    parseError: null,
    findings: parsed.data.map((item) => {
      const firstLoc = Array.isArray(item?.locations) ? item.locations[0] : null;
      const symbolic = firstLoc?.symbolic;
      const concrete = firstLoc?.concrete;
      const file = symbolic?.key?.Local?.given_path ?? item?.file ?? null;
      const line = Number.isInteger(concrete?.location?.start_point?.row)
        ? concrete.location.start_point.row + 1
        : Number.isInteger(item?.line)
          ? item.line
          : null;
      return createFinding({
        ruleId: 'adapter/zizmor',
        severity: String(item?.determinations?.severity ?? 'error').toLowerCase() === 'low' ? 'warning' : 'error',
        file: file ? toPosixPath(file) : null,
        line,
        message: `${item?.ident ?? 'zizmor'}: ${item?.desc ?? item?.message ?? 'Workflow security finding'}`,
      });
    }),
  };
}

function normalizeOasdiff(result, specFile) {
  const parsed = tryParseJson(result.stdout);
  if (!parsed.ok) return { parseError: parsed.error, findings: [] };
  if (!Array.isArray(parsed.data)) return { parseError: null, findings: [] };
  return {
    parseError: null,
    findings: parsed.data.map((item) =>
      createFinding({
        ruleId: 'adapter/oasdiff',
        severity: 'error',
        file: specFile ? toPosixPath(specFile) : null,
        message: `${item?.id ? `${item.id}: ` : ''}${item?.text ?? item?.message ?? 'OpenAPI breaking change'}`,
      }),
    ),
  };
}

function findOpenApiSpec(cwd, targetFiles, changedOnly = false) {
  const fromTargets = targetFiles.find((f) => {
    const posix = toPosixPath(f);
    return /(?:^|\/)openapi\.(?:ya?ml|json)$/i.test(posix) && Boolean(resolveContainedPath(cwd, posix));
  });
  if (fromTargets) return toPosixPath(fromTargets);
  if (changedOnly) return null;
  for (const candidate of OPENAPI_CANDIDATES) {
    const safeCandidate = resolveContainedPath(cwd, candidate);
    if (safeCandidate && fs.existsSync(safeCandidate) && fs.statSync(safeCandidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

function toSafeOperand(relPath) {
  const posix = toPosixPath(relPath);
  return posix.startsWith('-') ? `./${posix}` : posix;
}

function normalizeRumdl(result) {
  const parsed = tryParseJson(result.stdout);
  if (parsed.ok && Array.isArray(parsed.data)) {
    return {
      parseError: null,
      findings: parsed.data.map((item) =>
        createFinding({
          ruleId: 'adapter/rumdl',
          severity: 'error',
          file: item?.file ? toPosixPath(item.file) : null,
          line: Number.isInteger(item?.line) ? item.line : null,
          column: Number.isInteger(item?.column) ? item.column : null,
          message: `${item?.rule ? `${item.rule}: ` : ''}${item?.message ?? 'Markdown lint error'}`,
        }),
      ),
    };
  }
  return { parseError: null, findings: normalizeMarkdownlint(result).map((f) => ({ ...f, ruleId: 'adapter/rumdl' })) };
}

function normalizeCspell(result) {
  const findings = [];
  const raw = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
  for (const line of raw.split(/\r?\n/)) {
    const m = line.trim().match(/^(.+?):(\d+):(\d+)\s+-\s+(.+)$/);
    if (m) {
      findings.push(
        createFinding({
          ruleId: 'adapter/cspell',
          severity: 'warning',
          file: toPosixPath(m[1]),
          line: Number(m[2]),
          column: Number(m[3]),
          message: m[4],
        }),
      );
    }
  }
  return { parseError: null, findings };
}

function normalizePinact(result) {
  const findings = [];
  const raw = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || !/unpinned|should be pinned|error/i.test(trimmed)) continue;
    findings.push(
      createFinding({
        ruleId: 'adapter/pinact',
        severity: 'error',
        message: trimmed,
      }),
    );
  }
  return { parseError: null, findings };
}

function normalizeReuse(result) {
  const parsed = tryParseJson(result.stdout);
  if (!parsed.ok || !parsed.data || typeof parsed.data !== 'object') {
    return { parseError: parsed.ok ? null : parsed.error, findings: [] };
  }
  const missing = Array.isArray(parsed.data.non_compliant?.missing_licensing_info)
    ? parsed.data.non_compliant.missing_licensing_info
    : [];
  const findings = missing.map((file) =>
    createFinding({
      ruleId: 'adapter/reuse',
      severity: 'error',
      file: toPosixPath(file),
      message: `REUSE compliance: missing SPDX licensing info for "${file}".`,
    }),
  );
  return { parseError: null, findings };
}

const ADAPTER_SPECS = {
  'markdownlint-cli2': {
    hasScope: ({ mdFiles }) => mdFiles.length > 0,
    emptyMessage: 'No Markdown files in scope; markdownlint-cli2 skipped.',
    buildArgs: ({ mdFiles }) => mdFiles.map(toSafeOperand),
    normalize: (res) => ({ parseError: null, findings: normalizeMarkdownlint(res) }),
  },
  rumdl: {
    hasScope: ({ mdFiles }) => mdFiles.length > 0,
    emptyMessage: 'No Markdown files in scope; rumdl skipped.',
    buildArgs: ({ mdFiles }) => ['check', '--output-format', 'json', '--', ...mdFiles.map(toSafeOperand)],
    normalize: (res) => normalizeRumdl(res),
  },
  vale: {
    hasScope: ({ mdFiles }) => mdFiles.length > 0,
    emptyMessage: 'No Markdown files in scope; vale skipped.',
    buildArgs: ({ mdFiles }) => ['--output=JSON', '--', ...mdFiles.map(toSafeOperand)],
    normalize: (res) => normalizeVale(res),
  },
  cspell: {
    hasScope: ({ mdFiles }) => mdFiles.length > 0,
    emptyMessage: 'No Markdown files in scope; cspell skipped.',
    buildArgs: ({ mdFiles }) => ['lint', '--no-progress', '--no-summary', '--', ...mdFiles.map(toSafeOperand)],
    normalize: (res) => normalizeCspell(res),
  },
  lychee: {
    hasScope: ({ mdFiles }) => mdFiles.length > 0,
    emptyMessage: 'No Markdown files in scope; lychee skipped.',
    buildArgs: ({ mdFiles }) => ['--format', 'json', '--no-progress', '--', ...mdFiles.map(toSafeOperand)],
    normalize: (res) => normalizeLychee(res),
  },
  actionlint: {
    hasScope: ({ workflowFiles }) => workflowFiles.length > 0,
    emptyMessage: 'No GitHub Actions workflow files in scope; actionlint skipped.',
    buildArgs: ({ workflowFiles }) => ['-format', '{{json .}}', '--', ...workflowFiles.map(toSafeOperand)],
    normalize: (res) => normalizeActionlint(res),
  },
  zizmor: {
    hasScope: ({ workflowFiles }) => workflowFiles.length > 0,
    emptyMessage: 'No GitHub Actions workflow files in scope; zizmor skipped.',
    buildArgs: ({ workflowFiles }) => ['--format', 'json', '--', ...workflowFiles.map(toSafeOperand)],
    normalize: (res) => normalizeZizmor(res),
  },
  pinact: {
    hasScope: ({ workflowFiles }) => workflowFiles.length > 0,
    emptyMessage: 'No GitHub Actions workflow files in scope; pinact skipped.',
    buildArgs: ({ workflowFiles }) => ['run', '--check', ...workflowFiles.map(toSafeOperand)],
    normalize: (res) => normalizePinact(res),
  },
  reuse: {
    hasScope: ({ cwd }) => {
      const reuseToml = resolveContainedPath(cwd, 'REUSE.toml');
      const licensesDir = resolveContainedPath(cwd, 'LICENSES');
      return (
        Boolean(reuseToml && fs.existsSync(reuseToml)) ||
        Boolean(licensesDir && fs.existsSync(licensesDir))
      );
    },
    emptyMessage: 'No REUSE.toml or LICENSES/ directory in scope; reuse skipped.',
    buildArgs: () => ['lint', '--json'],
    normalize: (res) => normalizeReuse(res),
  },
  oasdiff: {
    hasScope: ({ openApiSpec, baseRef }) =>
      Boolean(openApiSpec && baseRef && !String(baseRef).trim().startsWith('-')),
    emptyMessage: 'No OpenAPI specification + --base ref in scope; oasdiff skipped.',
    buildArgs: ({ openApiSpec, baseTempPath, baseRef }) => [
      'breaking',
      '--format',
      'json',
      '--',
      baseTempPath ?? `${baseRef}:${toSafeOperand(openApiSpec)}`,
      toSafeOperand(openApiSpec),
    ],
    normalize: (res, { openApiSpec }) => normalizeOasdiff(res, openApiSpec),
  },
};

function runSingleOptionalAdapter(scope) {
  const { adapter, cwd, execAdapter, isRequired = false, changedOnly = false } = scope;
  const spec = ADAPTER_SPECS[adapter];
  if (!spec) return [];

  if (!spec.hasScope(scope)) {
    if (isRequired && !changedOnly && (adapter === 'actionlint' || adapter === 'zizmor')) {
      return [
        createFinding({
          ruleId: 'adapter/required-missing',
          severity: 'error',
          message: `Required external adapter "${adapter}" found no workflow files to validate.`,
          remediation: 'Add workflow files under .github/workflows or .forgejo/workflows, or remove the adapter from --require / .doc-guard.json.',
        }),
      ];
    }
    return [
      createFinding({
        ruleId: `adapter/${adapter}`,
        severity: 'note',
        status: 'skipped',
        message: spec.emptyMessage,
      }),
    ];
  }

  let tempDir = null;
  let execScope = scope;
  if (adapter === 'oasdiff' && scope.openApiSpec && scope.baseRef) {
    const mergeBase = resolveGitMergeBase(cwd, scope.baseRef);
    if (mergeBase) {
      const baseContent = runGitCommand(['show', `${mergeBase}:${scope.openApiSpec}`], cwd);
      if (baseContent === null) {
        return [
          createFinding({
            ruleId: 'adapter/oasdiff',
            severity: 'note',
            status: 'skipped',
            message: `OpenAPI specification "${scope.openApiSpec}" did not exist at base ref "${scope.baseRef}"; oasdiff skipped.`,
          }),
        ];
      }
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaira-oasdiff-'));
      const baseTempPath = path.join(tempDir, path.basename(scope.openApiSpec));
      fs.writeFileSync(baseTempPath, baseContent, 'utf8');
      execScope = { ...scope, baseTempPath };
    }
  }

  let res;
  try {
    res = execAdapter(adapter, spec.buildArgs(execScope), { cwd, allowLocalBins: Boolean(scope.allowLocalBins) });
  } finally {
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }
  const { parseError, findings: parsedFindings } = spec.normalize(res, scope);
  if (parsedFindings.length > 0) {
    if (res.spawnError) {
      return [
        ...parsedFindings,
        createFinding({
          ruleId: `adapter/${adapter}`,
          severity: 'error',
          message: `${adapter} execution failed (exit ${res.exitCode}): ${summarizeOutput(res.stdout, res.stderr, res.spawnError)}`,
        }),
      ];
    }
    return parsedFindings;
  }
  if (res.exitCode !== 0 || res.spawnError) {
    return [
      createFinding({
        ruleId: `adapter/${adapter}`,
        severity: 'error',
        message: `${adapter} failed (exit ${res.exitCode}): ${summarizeOutput(res.stdout, res.stderr, res.spawnError)}`,
      }),
    ];
  }
  if (parseError) {
    return [
      createFinding({
        ruleId: `adapter/${adapter}`,
        severity: 'error',
        message: `${adapter} returned invalid JSON output: ${parseError}`,
      }),
    ];
  }
  return [];
}

/**
 * Discover and execute available optional external adapters and native doctest
 * runners, returning normalized Finding records.
 */
export function runAdapters({
  cwd,
  config,
  targetFiles = [],
  options = {},
  probeCommand = defaultProbeCommand,
  execAdapter = defaultExecAdapter,
  referencesDir = DEFAULT_REFERENCES_DIR,
}) {
  const findings = [];
  const requiredList = config?.require ?? [];
  const requiredSet = new Set(requiredList);
  const profiles = loadLanguageProfiles(referencesDir);

  const changedOnly = Boolean(options['changed-only']);
  const mdFiles = targetFiles.filter((f) => /\.(?:md|mdx)$/i.test(f));
  const workflowFiles = targetFiles.filter((f) =>
    /^\.(?:github|forgejo)\/workflows\/[^/]+\.ya?ml$/i.test(toPosixPath(f)),
  );
  const openApiSpec = findOpenApiSpec(cwd, targetFiles, changedOnly);
  const knownAdapterSet = new Set(OPTIONAL_ADAPTERS);

  const allowLocalBins = Boolean(options['local-bins']);
  const probe = (cmd) => Boolean(probeCommand(cmd, cwd, { allowLocalBins }));

  for (const req of requiredSet) {
    if (req === 'doctest' || req.startsWith('doctest:')) continue;
    if (!knownAdapterSet.has(req)) {
      findings.push(
        createFinding({
          ruleId: 'adapter/required-missing',
          severity: 'error',
          message: `Unknown required adapter "${req}". Expected one of: ${OPTIONAL_ADAPTERS.join(', ')}, doctest, doctest:<lang>.`,
          remediation: 'Remove the unknown adapter from --require or .doc-guard.json.',
        }),
      );
      continue;
    }
    if (!probe(req)) {
      findings.push(
        createFinding({
          ruleId: 'adapter/required-missing',
          severity: 'error',
          message: `Required external adapter "${req}" is not available on PATH.`,
          remediation: `Install "${req}" or remove it from --require / .doc-guard.json.`,
        }),
      );
    }
  }

  for (const adapter of OPTIONAL_ADAPTERS) {
    const available = probe(adapter);
    if (!available) {
      if (!requiredSet.has(adapter)) {
        findings.push(
          createFinding({
            ruleId: `adapter/${adapter}`,
            severity: 'note',
            status: 'skipped',
            message: `Optional external adapter "${adapter}" not found; check skipped.`,
          }),
        );
      }
      continue;
    }

    findings.push(
      ...runSingleOptionalAdapter({
        adapter,
        cwd,
        mdFiles,
        workflowFiles,
        openApiSpec,
        baseRef: options.base ?? null,
        isRequired: requiredSet.has(adapter),
        changedOnly,
        allowLocalBins,
        execAdapter,
      }),
    );
  }

  const doctestLangSet = new Set(config?.languages ?? []);
  const requiredDoctestLangs = new Set();
  for (const req of requiredSet) {
    if (req.startsWith('doctest:')) {
      const lang = req.slice('doctest:'.length);
      if (getProfileByLanguage(lang, profiles)) {
        doctestLangSet.add(lang);
        requiredDoctestLangs.add(lang);
      } else {
        findings.push(
          createFinding({
            ruleId: 'adapter/required-missing',
            severity: 'error',
            message: `Required doctest adapter "${req}" references unknown language "${lang}".`,
            remediation: `Use one of: ${profiles.map((p) => p.language).sort().join(', ')}.`,
          }),
        );
      }
    }
  }

  if (requiredSet.has('doctest')) {
    const hasSupportedConfigured = [...doctestLangSet].some((lang) =>
      Boolean(getProfileByLanguage(lang, profiles)),
    );
    if (!hasSupportedConfigured) {
      const detected = detectLanguages(cwd, { referencesDir });
      for (const lang of detected.languages) {
        doctestLangSet.add(lang);
      }
      const hasAnySupported = [...doctestLangSet].some((lang) =>
        Boolean(getProfileByLanguage(lang, profiles)),
      );
      if (!hasAnySupported) {
        findings.push(
          createFinding({
            ruleId: 'adapter/required-missing',
            severity: 'error',
            message: 'Required "doctest" adapter could not run because no supported repository languages were configured or detected.',
            remediation: 'Configure supported "languages" in .doc-guard.json or run "doc-guard init".',
          }),
        );
      }
    }
  }

  const doctestsDisabled = Boolean(options['no-doctests']) || config?.rules?.runDoctests === false;

  for (const lang of doctestLangSet) {
    const profile = getProfileByLanguage(lang, profiles);
    if (!profile) continue;

    const langRequired =
      requiredSet.has('doctest') || requiredDoctestLangs.has(lang);
    if (changedOnly || doctestsDisabled) {
      findings.push(
        createFinding({
          ruleId: `adapter/doctest-${lang}`,
          severity: 'note',
          status: 'skipped',
          message: doctestsDisabled
            ? `Doctests disabled; native doctest runner for "${lang}" skipped.`
            : `--changed-only enabled; repo-wide doctest runner for "${lang}" skipped.`,
        }),
      );
      continue;
    }

    let anyAvailableForLang = false;
    for (const cmd of profile.doctestCmd) {
      const { binary, args } = parseCommandString(cmd);
      const available = probe(binary);
      if (!available) {
        findings.push(
          createFinding({
            ruleId: `adapter/doctest-${lang}`,
            severity: 'note',
            status: 'skipped',
            message: `Native doctest runner "${cmd}" (${binary}) not found; check skipped.`,
          }),
        );
        continue;
      }

      anyAvailableForLang = true;
      const res = execAdapter(binary, args, { cwd, allowLocalBins });
      if (res.exitCode !== 0 || res.spawnError) {
        findings.push(
          createFinding({
            ruleId: `adapter/doctest-${lang}`,
            severity: 'error',
            message: `Native doctest "${cmd}" failed (exit ${res.exitCode}): ${summarizeOutput(res.stdout, res.stderr, res.spawnError)}`,
            remediation: `Run "${cmd}" locally and fix failing doc examples.`,
          }),
        );
      }
    }

    if (langRequired && !anyAvailableForLang) {
      const reqLabel = requiredDoctestLangs.has(lang) ? `doctest:${lang}` : 'doctest';
      findings.push(
        createFinding({
          ruleId: 'adapter/required-missing',
          severity: 'error',
          message: `Required doctest runner "${reqLabel}" is not available on PATH.`,
          remediation: `Install the toolchain for "${lang}" (${profile.doctestCmd.join(' or ')}) or remove "${reqLabel}" from --require.`,
        }),
      );
    }
  }

  return findings;
}
