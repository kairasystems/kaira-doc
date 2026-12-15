import fs from 'node:fs';
import path from 'node:path';
import {
  CONFIG_FILENAME,
  DEFAULT_CONFIG,
  ConfigError,
  loadIgnoreMatchers,
  validateConfig,
} from '../config.mjs';
import { EXIT_CLEAN } from '../findings.mjs';
import { detectLanguages, loadLanguageProfiles } from '../profiles.mjs';
import { parseCsvList, resolveContainedPath } from '../utils.mjs';
import { DEFAULT_TEMPLATES_DIR, copyTemplateFile } from './template.mjs';

/** Scaffold a BOM-free LF .doc-guard.json file in cwd. */
export function runInitCommand(options, { cwd, stdout, referencesDir }) {
  const targetPath = resolveContainedPath(cwd, CONFIG_FILENAME);
  if (!targetPath) {
    throw new ConfigError(
      `Refusing ${CONFIG_FILENAME} write through symbolic link or outside repository root.`,
    );
  }
  let existingStat = null;
  try {
    existingStat = fs.lstatSync(targetPath);
  } catch (err) {
    if (!err || err.code !== 'ENOENT') throw err;
  }
  if (existingStat?.isSymbolicLink()) {
    throw new ConfigError(`Refusing to overwrite symlinked ${CONFIG_FILENAME}.`);
  }
  if (existingStat && !options.force) {
    throw new ConfigError(
      `${CONFIG_FILENAME} already exists. Pass --force to overwrite it.`,
    );
  }

  let tier = DEFAULT_CONFIG.tier;
  if (options.tier !== undefined) {
    const parsedTier = Number(options.tier);
    if (!Number.isInteger(parsedTier)) {
      throw new ConfigError(`Invalid --tier value "${options.tier}". Expected 1, 2, or 3.`);
    }
    tier = parsedTier;
  }

  const profiles = loadLanguageProfiles(referencesDir);
  const validLanguages = new Set(profiles.map((p) => p.language));

  let languages;
  let detectedAutomatically = false;
  if (options.languages !== undefined) {
    const requested = parseCsvList(options.languages);
    for (const lang of requested) {
      if (!validLanguages.has(lang)) {
        throw new ConfigError(
          `Unknown language "${lang}". Expected one of: ${[...validLanguages].sort().join(', ')}.`,
        );
      }
    }
    languages = [...new Set(requested)];
  } else {
    const detected = detectLanguages(cwd, {
      referencesDir,
      isIgnored: loadIgnoreMatchers(cwd),
    });
    languages = detected.languages;
    detectedAutomatically = true;
  }

  const config = validateConfig({
    mode: options.mode ?? DEFAULT_CONFIG.mode,
    tier,
    languages,
    compliance: [],
    require: options.require ? parseCsvList(options.require) : [],
    rules: {},
    bannedTerms: [],
  });

  const serialized = `${JSON.stringify(config, null, 2)}\n`;
  fs.writeFileSync(targetPath, serialized, 'utf8');

  const scaffolded = [];
  if (options.scaffold) {
    const starterMap = [
      ['root/README.md', 'README.md'],
      ['root/SECURITY.md', 'SECURITY.md'],
      ...(config.mode !== 'commercial' ? [['root/CHANGELOG.md', 'CHANGELOG.md']] : []),
      ...(config.tier >= 2
        ? [
            ['root/CONTRIBUTING.md', 'CONTRIBUTING.md'],
            ['root/SUPPORT.md', 'SUPPORT.md'],
            ['governance/CODEOWNERS', '.github/CODEOWNERS'],
          ]
        : []),
    ];
    for (const [tplRel, destRel] of starterMap) {
      const written = copyTemplateFile({
        templatesDir: DEFAULT_TEMPLATES_DIR,
        templateId: tplRel,
        cwd,
        targetRel: destRel,
        skipExisting: true,
      });
      if (written) scaffolded.push(destRel);
    }
  }

  const langSummary =
    config.languages.length > 0
      ? `, languages=${config.languages.join(',')}${detectedAutomatically ? ' (auto-detected)' : ''}`
      : '';
  const scaffoldSummary = scaffolded.length > 0 ? `, scaffolded=${scaffolded.join(',')}` : '';
  stdout(`doc-guard: wrote ${CONFIG_FILENAME} (mode=${config.mode}, tier=${config.tier}${langSummary}${scaffoldSummary})\n`);
  return EXIT_CLEAN;
}
