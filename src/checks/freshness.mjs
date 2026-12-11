import fs from 'node:fs';
import path from 'node:path';
import { createFinding, toPosixPath } from '../findings.mjs';
import { parseFrontmatter } from '../parsers/frontmatter.mjs';
import { resolveContainedPath, resolveNowUtc } from '../utils.mjs';
import { isGovernedDoc, parseIsoDateUtc } from './frontmatter.mjs';

const MS_PER_DAY = 86_400_000;

/**
 * Diff-scoped freshness ratchet check:
 * - Warns on stale docs during full-repo runs.
 * - Escalates to blocking error under --base <ref> (touched files) or --strict-freshness.
 */
export function checkFreshness({ cwd, config, targetFiles, options = {}, now }) {
  const findings = [];
  const tier = config?.tier ?? 1;
  const nowUtc = resolveNowUtc(now);
  const blockOnStale = Boolean(options.base || options['strict-freshness']);
  const severity = blockOnStale ? 'error' : 'warning';

  for (const relFile of targetFiles) {
    const posix = toPosixPath(relFile);
    if (!isGovernedDoc(posix)) continue;

    const absPath = resolveContainedPath(cwd, posix);
    if (!absPath || !fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) continue;

    const parsed = parseFrontmatter(fs.readFileSync(absPath, 'utf8'));
    if (!parsed.hasFrontmatter || parsed.error || !parsed.data) continue;

    const { data, keyLines } = parsed;
    const isRunbook = data.record_type === 'runbook' || posix.startsWith('docs/runbooks/');
    const dateField =
      isRunbook && data.last_tested !== undefined ? 'last_tested' : 'last_reviewed';
    const rawDate = data[dateField];
    const reviewedUtc = parseIsoDateUtc(rawDate);
    if (!reviewedUtc) continue;

    const defaultCadence = isRunbook || tier >= 2 ? 90 : 180;
    const cadenceDays =
      Number.isInteger(data.review_cadence_days) && data.review_cadence_days > 0
        ? data.review_cadence_days
        : defaultCadence;

    const ageDays = Math.floor((nowUtc.getTime() - reviewedUtc.getTime()) / MS_PER_DAY);
    if (ageDays < 0) {
      findings.push(
        createFinding({
          ruleId: 'docs/freshness-stale',
          severity: 'error',
          message: `Document "${posix}" has a future ${dateField} date (${rawDate}).`,
          file: posix,
          line: keyLines[dateField] ?? 1,
          remediation: `Set "${dateField}" to today or an earlier valid calendar date.`,
        }),
      );
      continue;
    }
    if (ageDays > cadenceDays) {
      findings.push(
        createFinding({
          ruleId: 'docs/freshness-stale',
          severity,
          message: `Document "${posix}" is stale (${ageDays} days since ${dateField}=${rawDate}; cadence ${cadenceDays} days).`,
          file: posix,
          line: keyLines[dateField] ?? 1,
          remediation: `Review and update "${dateField}" in YAML frontmatter.`,
        }),
      );
    }
  }

  return findings;
}
