import { createFinding, toPosixPath } from '../findings.mjs';
import { runGitCommand } from '../utils.mjs';

const TOOL_DIR_RX = /(?:^|\/)(\.gemini|stitch-pack|\.impeccable)\//;
const SQLITE_EXT_RX = /\.(?:sqlite|sqlite3|db)$/i;
const ROOT_ZIP_RX = /^[^/]+\.zip$/i;

/** Flag untracked deploy archives, SQLite DBs, and local agent/design tool directories. */
export function checkRepoHygiene({ cwd, config, isIgnored = () => false }) {
  if (config?.rules?.hygiene === false) {
    return [];
  }

  const rawUntracked = runGitCommand(['ls-files', '--others', '--exclude-standard', '-z'], cwd);
  if (rawUntracked === null) {
    return [];
  }

  const findings = [];
  const seenToolDirs = new Set();

  const entries = rawUntracked.split('\0').filter(Boolean).sort();
  for (const raw of entries) {
    const posix = toPosixPath(raw);
    if (!posix || isIgnored(posix)) continue;

    const toolMatch = TOOL_DIR_RX.exec(posix);
    if (toolMatch) {
      const idx = posix.indexOf(`${toolMatch[1]}/`);
      const dirKey = posix.slice(0, idx + toolMatch[1].length + 1);
      if (seenToolDirs.has(dirKey)) continue;
      seenToolDirs.add(dirKey);
      findings.push(
        createFinding({
          ruleId: 'hygiene/unignored-artifact',
          severity: 'warning',
          message: `Untracked local tool/export directory "${dirKey}" is not covered by .gitignore.`,
          file: dirKey,
          line: 1,
          remediation: `Add "${toolMatch[1]}/" to .gitignore or remove the local artifact directory.`,
        }),
      );
      continue;
    }

    if (SQLITE_EXT_RX.test(posix) || ROOT_ZIP_RX.test(posix)) {
      findings.push(
        createFinding({
          ruleId: 'hygiene/unignored-artifact',
          severity: 'warning',
          message: `Untracked runtime/archive artifact "${posix}" is not covered by .gitignore.`,
          file: posix,
          line: 1,
          remediation: `Add ignore rules for "${posix}" in .gitignore or move it outside the repository.`,
        }),
      );
    }
  }

  return findings;
}
