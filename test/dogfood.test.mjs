import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const BIN_PATH = path.join(REPO_ROOT, 'bin', 'doc-guard.mjs');

function runDocGuard(args) {
  return execFileSync(process.execPath, [BIN_PATH, ...args], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
}

describe('kaira-doc dogfooding & forge governance verification', () => {
  it('passes doc-guard doctor with explicit OSS Tier 2 config, ignore, and constraints', () => {
    const stdout = runDocGuard(['doctor', '--format', 'json']);
    const report = JSON.parse(stdout);

    assert.equal(report.node.supported, true);
    assert.equal(report.config.exists, true);
    assert.equal(report.config.mode, 'oss');
    assert.equal(report.config.tier, 2);
    assert.equal(report.ignoreFile.exists, true);
    assert.equal(report.constraintsFile.exists, true);
  });

  it('passes doc-guard check --strict-freshness --compliance osps with zero errors and zero warnings', () => {
    const stdout = runDocGuard(['check', '--strict-freshness', '--compliance', 'osps', '--no-doctests', '--format', 'json']);
    const report = JSON.parse(stdout);

    assert.equal(report.exitCode, 0);
    const activeErrors = report.findings.filter(
      (f) => f.status !== 'skipped' && f.severity === 'error',
    );
    const activeWarnings = report.findings.filter(
      (f) => f.status !== 'skipped' && f.severity === 'warning',
    );
    assert.deepEqual(activeErrors, []);
    assert.deepEqual(activeWarnings, []);
  });

  it('keeps llms.txt in sync via doc-guard sync --llms --check', () => {
    const stdout = runDocGuard(['sync', '--llms', '--check']);
    assert.match(stdout, /in sync/);
  });

  it('emits valid SARIF 2.1.0 output with automationDetails and zero error-level results', () => {
    const stdout = runDocGuard(['check', '--no-doctests', '--format', 'sarif']);
    const sarif = JSON.parse(stdout);

    assert.equal(sarif.version, '2.1.0');
    assert.ok(Array.isArray(sarif.runs) && sarif.runs.length === 1);
    assert.equal(sarif.runs[0].automationDetails.id, 'kaira-doc/');
    assert.equal(sarif.runs[0].tool.driver.name, 'doc-guard');
    const errorResults = sarif.runs[0].results.filter((r) => r.level === 'error');
    assert.deepEqual(errorResults, []);
  });

  it('maintains BOM-free LF GitHub and Forgejo CI workflows and issue/PR templates', () => {
    const requiredForgeFiles = [
      'action.yml',
      '.github/CODEOWNERS',
      '.github/PULL_REQUEST_TEMPLATE.md',
      '.github/dependabot.yml',
      '.github/ISSUE_TEMPLATE/bug_report.yml',
      '.github/ISSUE_TEMPLATE/feature_request.yml',
      '.github/ISSUE_TEMPLATE/config.yml',
      '.github/workflows/ci.yml',
      '.forgejo/PULL_REQUEST_TEMPLATE.md',
      '.forgejo/ISSUE_TEMPLATE/bug_report.yml',
      '.forgejo/ISSUE_TEMPLATE/feature_request.yml',
      '.forgejo/ISSUE_TEMPLATE/config.yml',
      '.forgejo/workflows/ci.yml',
    ];

    for (const relPath of requiredForgeFiles) {
      const absPath = path.join(REPO_ROOT, relPath);
      assert.ok(fs.existsSync(absPath), `Missing expected forge file: ${relPath}`);
      const raw = fs.readFileSync(absPath);
      const hasBom = raw.length >= 3 && raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf;
      assert.equal(hasBom, false, `${relPath} must not have a UTF-8 BOM`);
      const text = raw.toString('utf8');
      assert.equal(text.includes('\r\n'), false, `${relPath} must use LF line endings`);
    }
  });
});
