import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  IGNORE_FILENAME,
  detectConstraintsFile,
  loadConfig,
  loadIgnoreMatchers,
} from '../config.mjs';
import {
  EXIT_CLEAN,
  EXIT_ERROR,
  OperationalError,
} from '../findings.mjs';
import {
  OPTIONAL_ADAPTERS,
  defaultProbeCommand,
  discoverAdapters,
} from '../adapters/runner.mjs';
import {
  DEFAULT_REFERENCES_DIR,
  detectLanguages,
} from '../profiles.mjs';

export { OPTIONAL_ADAPTERS, defaultProbeCommand };

function probeFloorGuard(cwd, env) {
  const candidates = [];
  if (env.KAIRA_KIT_ROOT) {
    candidates.push(path.join(env.KAIRA_KIT_ROOT, 'scripts', 'floor-guard.mjs'));
  }
  candidates.push(path.join(cwd, 'scripts', 'floor-guard.mjs'));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return { available: true, path: candidate };
    }
  }
  return { available: false, path: null };
}

function formatDoctorText(report) {
  const langLabel =
    report.detectedLanguages.length > 0 ? report.detectedLanguages.join(', ') : 'none';
  const doctestLines =
    report.doctests.length > 0
      ? report.doctests.map(
          (d) => `  - ${d.language} (${d.command}): ${d.available ? 'available' : 'missing'}`,
        )
      : ['  - (none configured or detected)'];

  const lines = [
    `doc-guard doctor (Node ${report.node.version}, supported=${report.node.supported})`,
    `config (.doc-guard.json): ${report.config.exists ? `present (mode=${report.config.mode}, tier=${report.config.tier})` : 'absent (using defaults)'}`,
    `detected languages: ${langLabel}`,
    `ignore (${IGNORE_FILENAME}): ${report.ignoreFile.exists ? 'present' : 'absent'}`,
    `constraints (CONSTRAINTS.md): ${report.constraintsFile.exists ? 'present' : 'absent'}`,
    'optional adapters:',
    ...report.adapters.map((a) => `  - ${a.name}: ${a.available ? 'available' : 'missing'}`),
    'native doctest runners:',
    ...doctestLines,
    'sibling tools:',
    `  - kaira-audit: ${report.siblings['kaira-audit'].available ? 'available' : 'missing'}`,
    `  - floor-guard.mjs: ${report.siblings['floor-guard.mjs'].available ? 'available' : 'missing'}`,
  ];
  return `${lines.join('\n')}\n`;
}

/** Run doc-guard doctor diagnostics and emit text or JSON output. */
export function runDoctorCommand(
  options,
  {
    cwd,
    env = process.env,
    stdout,
    probeCommand = defaultProbeCommand,
    referencesDir = DEFAULT_REFERENCES_DIR,
  },
) {
  const format = options.format ?? 'text';
  if (format !== 'text' && format !== 'json') {
    throw new OperationalError(
      `Unsupported doctor format "${format}". Expected text or json.`,
    );
  }

  const major = Number(process.versions.node.split('.')[0]);
  const nodeSupported = Number.isFinite(major) && major >= 20;

  const loaded = loadConfig(cwd);
  const constraintsFile = detectConstraintsFile(cwd);
  const ignoreExists = fs.existsSync(path.join(cwd, IGNORE_FILENAME));
  const detected = detectLanguages(cwd, {
    referencesDir,
    isIgnored: loadIgnoreMatchers(cwd),
  });
  const activeLanguages =
    loaded.config.languages.length > 0 ? loaded.config.languages : detected.languages;

  const { adapters, doctests } = discoverAdapters({
    cwd,
    languages: activeLanguages,
    probeCommand,
    referencesDir,
  });

  const siblings = {
    'kaira-audit': { available: Boolean(probeCommand('kaira-audit', cwd)) },
    'floor-guard.mjs': probeFloorGuard(cwd, env),
  };

  const report = {
    node: {
      version: process.version,
      major,
      supported: nodeSupported,
    },
    config: {
      exists: loaded.exists,
      mode: loaded.config.mode,
      tier: loaded.config.tier,
      languages: loaded.config.languages,
      compliance: loaded.config.compliance,
    },
    detectedLanguages: detected.languages,
    languageMatches: detected.matches,
    ignoreFile: { exists: ignoreExists },
    constraintsFile: { exists: constraintsFile.exists },
    adapters,
    doctests,
    siblings,
  };

  if (format === 'json') {
    stdout(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    stdout(formatDoctorText(report));
  }

  return nodeSupported ? EXIT_CLEAN : EXIT_ERROR;
}
