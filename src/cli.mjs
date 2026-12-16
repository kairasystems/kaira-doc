import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EXIT_CLEAN,
  EXIT_ERROR,
  OperationalError,
} from './findings.mjs';
import { runInitCommand } from './commands/init.mjs';
import { getCapabilitiesPayload, runDoctorCommand } from './commands/doctor.mjs';
import { runCheckCommand } from './commands/check.mjs';
import { runAdrCommand } from './commands/adr.mjs';
import { runSyncCommand } from './commands/sync.mjs';
import { runTemplateCommand } from './commands/template.mjs';
import { runMcpCommand } from './commands/mcp.mjs';
import { runVerifyExamplesCommand } from './commands/verify-examples.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_JSON_PATH = path.resolve(__dirname, '../package.json');

const VALUE_FLAGS = new Set([
  'mode',
  'tier',
  'languages',
  'format',
  'base',
  'require',
  'compliance',
  'deciders',
  'date',
  'status',
  'supersedes',
  'out',
  'exclude-rules',
  'baseline',
  'target',
  'timeout',
]);

const BOOLEAN_FLAGS = new Set([
  'force',
  'changed-only',
  'strict-freshness',
  'no-doctests',
  'quiet-skipped',
  'local-bins',
  'update-baseline',
  'capabilities',
  'llms',
  'check',
  'scaffold',
  'dry-run',
  'help',
  'version',
]);

/** Read package version from package.json. */
export function getCliVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(PACKAGE_JSON_PATH, 'utf8'));
    if (typeof pkg?.version !== 'string' || !pkg.version.trim()) {
      throw new OperationalError(`Missing "version" field in ${PACKAGE_JSON_PATH}.`);
    }
    return pkg.version;
  } catch (err) {
    if (err instanceof OperationalError) throw err;
    throw new OperationalError(`Unable to read CLI version from ${PACKAGE_JSON_PATH}: ${err.message}`);
  }
}

export function getHelpText() {
  return [
    'doc-guard — Deterministic documentation & repository governance CLI',
    '',
    'Usage:',
    '  doc-guard <command> [options]',
    '',
    'Commands:',
    '  check     Run documentation and governance verification checks',
    '  init      Scaffold .doc-guard.json with explicit mode, tier, and languages',
    '  doctor    Report Node runtime, config status, optional adapters, and sibling tools',
    '  adr       Manage Archiving ADRs (new, supersede, index)',
    '  sync             Compile or verify deterministic AI-ready projections (--llms, --check)',
    '  template         List or add curated documentation/governance templates (list, add <id>)',
    '  mcp              Start zero-dep read-only JSON-RPC 2.0 stdio Docs MCP server',
    '  verify-examples  Run opt-in doc-guard:run code fences in ephemeral temp sandboxes',
    '',
    'Options:',
    '  --format <text|json|sarif|markdown|github>  Output format (default: text)',
    '  --out <path>                 Write formatted output to a file inside repo root',
    '  --base <ref>                 Diff base ref for changed-file scoping',
    '  --changed-only               Skip repo-wide checks when --base is set',
    '  --no-doctests                Skip native language doctest command execution',
    '  --local-bins                 Allow trusted node_modules/.bin and .venv/bin adapters',
    '  --quiet-skipped              Collapse skipped optional adapter lines in text output',
    '  --strict-freshness           Fail on any stale document across the repository',
    '  --require <tool,...>         Fail closed if an optional adapter is missing',
    '  --exclude-rules <rule,...>   Exclude exact rule IDs or namespace/* prefixes',
    '  --baseline <path>            Downgrade matching kaira/v1 fingerprints to notes',
    '  --update-baseline            Write current active findings into baseline file',
    '  --compliance <pack,...>      Override enabled compliance packs (cra,soc2,osps)',
    '  --mode <oss|commercial|open-core>  Repository mode for init',
    '  --tier <1|2|3>               Maturity tier for init',
    '  --languages <lang,...>       Comma-separated languages for init',
    '  --scaffold                   Scaffold missing Tier-gated starter files during init',
    '  --force                      Overwrite existing files in init/template',
    '  --target <path>              Override destination path for template add',
    '  --llms                       Generate or check /llms.txt in sync',
    '  --check                      Verify sync output without writing (exit 1 on drift)',
    '  --deciders <list>            ADR deciders metadata for adr new/supersede',
    '  --date <YYYY-MM-DD>          ADR date override for adr new/supersede',
    '  --status <status>            ADR initial status for adr new',
    '  --supersedes <id>            ADR ID superseded by adr new',
    '  --timeout <ms>               Per-example timeout (1000..60000) for verify-examples',
    '  --dry-run                    List doc-guard:run blocks without executing them',
    '  --capabilities               Print kaira-spoke/v1 capability JSON and exit 0',
    '  -h, --help                   Show this help text',
    '  -v, --version                Show CLI version',
  ].join('\n');
}

/** Parse CLI argv into subcommand, positional args, and validated flags. */
export function parseArgs(argv) {
  const positionals = [];
  const options = {};

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '-h' || token === '--help') {
      options.help = true;
      continue;
    }
    if (token === '-v' || token === '--version') {
      options.version = true;
      continue;
    }
    if (!token.startsWith('--')) {
      positionals.push(token);
      continue;
    }

    const eqIdx = token.indexOf('=');
    const flagName = eqIdx === -1 ? token.slice(2) : token.slice(2, eqIdx);
    const inlineValue = eqIdx === -1 ? undefined : token.slice(eqIdx + 1);

    if (BOOLEAN_FLAGS.has(flagName)) {
      if (inlineValue !== undefined) {
        throw new OperationalError(`Flag --${flagName} does not take a value.`);
      }
      options[flagName] = true;
      continue;
    }

    if (VALUE_FLAGS.has(flagName)) {
      const value = inlineValue !== undefined ? inlineValue : argv[++i];
      if (value === undefined || value.startsWith('--')) {
        throw new OperationalError(`Flag --${flagName} requires a value.`);
      }
      options[flagName] = value;
      continue;
    }

    throw new OperationalError(`Unknown flag: --${flagName}`);
  }

  return {
    command: positionals[0] ?? null,
    rest: positionals.slice(1),
    options,
  };
}

/** Execute doc-guard CLI with injectable runtime dependencies. */
export async function runCli(argv, deps = {}) {
  const cwd = deps.cwd ?? process.cwd();
  const env = deps.env ?? process.env;
  const stdout = deps.stdout ?? ((chunk) => process.stdout.write(chunk));
  const stderr = deps.stderr ?? ((chunk) => process.stderr.write(chunk));
  const version = deps.version ?? getCliVersion();

  try {
    const { command, rest, options } = parseArgs(argv);

    if (options.version) {
      stdout(`${version}\n`);
      return EXIT_CLEAN;
    }
    if (options.capabilities) {
      stdout(`${JSON.stringify(getCapabilitiesPayload(version), null, 2)}\n`);
      return EXIT_CLEAN;
    }
    if (options.help || !command) {
      stdout(`${getHelpText()}\n`);
      return command || options.help ? EXIT_CLEAN : EXIT_ERROR;
    }

    if (command === 'check') {
      return await runCheckCommand(options, {
        cwd,
        stdout,
        version,
        now: deps.now,
        probeCommand: deps.probeCommand,
        execAdapter: deps.execAdapter,
        referencesDir: deps.referencesDir,
        fileChecks: deps.fileChecks,
        repoChecks: deps.repoChecks,
      });
    }

    if (command === 'init') {
      return runInitCommand(options, {
        cwd,
        stdout,
        referencesDir: deps.referencesDir,
      });
    }

    if (command === 'doctor') {
      return runDoctorCommand(options, {
        cwd,
        env,
        stdout,
        version,
        probeCommand: deps.probeCommand,
        referencesDir: deps.referencesDir,
      });
    }

    if (command === 'adr') {
      return runAdrCommand(rest, options, {
        cwd,
        stdout,
        now: deps.now,
      });
    }

    if (command === 'sync') {
      return runSyncCommand(options, {
        cwd,
        stdout,
      });
    }

    if (command === 'template') {
      return runTemplateCommand(rest, options, {
        cwd,
        stdout,
        templatesDir: deps.templatesDir,
      });
    }

    if (command === 'mcp') {
      return await runMcpCommand(options, {
        cwd,
        version,
        stdin: deps.stdin,
        stdout,
      });
    }

    if (command === 'verify-examples') {
      return runVerifyExamplesCommand(rest, options, {
        cwd,
        stdout,
      });
    }

    throw new OperationalError(`Unknown command "${command}". Run "doc-guard --help" for usage.`);
  } catch (err) {
    if (err instanceof OperationalError) {
      stderr(`doc-guard: ${err.message}\n`);
      return err.exitCode ?? EXIT_ERROR;
    }
    stderr(`doc-guard: unexpected error: ${err?.message ?? String(err)}\n`);
    return EXIT_ERROR;
  }
}
