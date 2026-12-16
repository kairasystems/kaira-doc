import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  IGNORE_FILENAME,
  KAIRA_IGNORE_FILENAME,
  detectConstraintsFile,
  loadConfig,
  loadIgnoreMatchers,
} from '../config.mjs';
import { resolveContainedPath } from '../utils.mjs';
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

export function getCapabilitiesPayload(version = '0.3.0') {
  return {
    protocol: 'kaira-spoke/v1',
    tool: 'doc-guard',
    version,
    ownedCategories: [
      'docs-frontmatter',
      'diataxis',
      'adr-lifecycle',
      'spdx-license',
      'github-workflows',
      'codeowners',
      'advisory-hygiene',
      'brand-contract',
      'living-truth-drift',
      'compliance-cra',
      'compliance-soc2',
      'compliance-osps',
    ],
    formats: ['text', 'json', 'sarif', 'markdown', 'github'],
    subcommands: ['check', 'init', 'doctor', 'adr', 'sync', 'template', 'mcp', 'verify-examples'],
  };
}

function probeFloorGuard(cwd, env, probeCommand, allowLocalBins = false) {
  if (probeCommand && probeCommand('floor-guard', cwd, { allowLocalBins })) {
    return { available: true, path: 'floor-guard', source: 'PATH' };
  }
  const home = os.homedir();
  const candidates = [];
  if (env.KAIRA_KIT_ROOT) {
    candidates.push({ path: path.join(env.KAIRA_KIT_ROOT, 'scripts', 'floor-guard.mjs'), source: 'KAIRA_KIT_ROOT' });
  }
  candidates.push({ path: path.join(cwd, 'scripts', 'floor-guard.mjs'), source: 'cwd' });
  candidates.push({ path: path.resolve(cwd, '..', 'kaira-kit', 'scripts', 'floor-guard.mjs'), source: 'sibling' });
  if (home) {
    candidates.push({
      path: path.join(home, '.gemini', 'config', 'plugins', 'kaira-kit', 'scripts', 'floor-guard.mjs'),
      source: 'gemini-plugin',
    });
    candidates.push({
      path: path.join(home, '.agents', 'plugins', 'kaira-kit', 'scripts', 'floor-guard.mjs'),
      source: 'agents-plugin',
    });
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate.path)) {
      return { available: true, path: candidate.path, source: candidate.source };
    }
  }
  return { available: false, path: null, source: null };
}

function probeKairaAudit(cwd, probeCommand, allowLocalBins = false) {
  if (probeCommand('kaira-audit', cwd, { allowLocalBins })) {
    return { available: true, path: 'kaira-audit', source: 'PATH' };
  }
  const sibling = path.resolve(cwd, '..', 'kaira-audit', 'cli', 'kaira-audit.mjs');
  if (fs.existsSync(sibling)) {
    return { available: true, path: sibling, source: 'sibling' };
  }
  return { available: false, path: null, source: null };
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

  const configLabel = report.config.source ?? '.doc-guard.json';
  const ignoreLabel =
    Array.isArray(report.ignoreFile.sources) && report.ignoreFile.sources.length > 0
      ? report.ignoreFile.sources.join(', ')
      : IGNORE_FILENAME;

  const lines = [
    `doc-guard doctor (Node ${report.node.version}, supported=${report.node.supported})`,
    `config (${configLabel}): ${report.config.exists ? `present (mode=${report.config.mode}, tier=${report.config.tier})` : 'absent (using defaults)'}`,
    `detected languages: ${langLabel}`,
    `ignore (${ignoreLabel}): ${report.ignoreFile.exists ? 'present' : 'absent'}`,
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
    version = '0.3.0',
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

  const allowLocalBins = Boolean(options['local-bins']);
  const loaded = loadConfig(cwd);
  const constraintsFile = detectConstraintsFile(cwd);
  const ignoreSources = [];
  for (const candidate of [IGNORE_FILENAME, KAIRA_IGNORE_FILENAME]) {
    const abs = resolveContainedPath(cwd, candidate);
    if (abs && fs.existsSync(abs)) ignoreSources.push(candidate);
  }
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
    allowLocalBins,
  });

  const siblings = {
    'kaira-audit': probeKairaAudit(cwd, probeCommand, allowLocalBins),
    'floor-guard.mjs': probeFloorGuard(cwd, env, probeCommand, allowLocalBins),
  };

  const report = {
    node: {
      version: process.version,
      major,
      supported: nodeSupported,
    },
    capabilities: getCapabilitiesPayload(version),
    config: {
      exists: loaded.exists,
      source: loaded.source ?? null,
      mode: loaded.config.mode,
      tier: loaded.config.tier,
      languages: loaded.config.languages,
      compliance: loaded.config.compliance,
    },
    detectedLanguages: detected.languages,
    languageMatches: detected.matches,
    ignoreFile: { exists: ignoreSources.length > 0, sources: ignoreSources },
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
