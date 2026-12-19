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

  it('passes doc-guard check --strict-freshness with zero errors and zero warnings', () => {
    const stdout = runDocGuard(['check', '--strict-freshness', '--format', 'json']);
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

  it('emits valid SARIF 2.1.0 output with zero error-level results', () => {
    const stdout = runDocGuard(['check', '--format', 'sarif']);
    const sarif = JSON.parse(stdout);

    assert.equal(sarif.version, '2.1.0');
    assert.ok(Array.isArray(sarif.runs) && sarif.runs.length === 1);
    assert.equal(sarif.runs[0].tool.driver.name, 'doc-guard');
    const errorResults = sarif.runs[0].results.filter((r) => r.level === 'error');
    assert.deepEqual(errorResults, []);
  });

  it('maintains BOM-free LF GitHub and Forgejo CI workflows and issue/PR templates', () => {
    const requiredForgeFiles = [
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

  it('enforces ADR-0001 brand assets, dual-theme README header, and brand rules', () => {
    const cfg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, '.doc-guard.json'), 'utf8'));
    assert.equal(cfg.rules?.brand?.forbidRoundedRx, true);
    assert.ok(Array.isArray(cfg.rules?.brand?.forbiddenHex) && cfg.rules.brand.forbiddenHex.length >= 5);

    const readme = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8');
    assert.match(
      readme,
      /<picture>[\s\S]*prefers-color-scheme:\s*dark[\s\S]*github-header-dark\.svg[\s\S]*prefers-color-scheme:\s*light[\s\S]*github-header-light\.svg[\s\S]*<\/picture>/i,
    );

    const bannedRx = /(?:(?:#|%23)(?:00ff9d|22d3ee|a78bfa|10b981|38bdf8)(?![0-9a-f]))/i;
    const expectedSvgs = [
      ['assets/logo.svg', 'daylight'],
      ['assets/github-header-light.svg', 'daylight'],
      ['assets/github-header-dark.svg', 'inverted'],
      ['assets/mark-light.svg', 'daylight'],
      ['assets/mark-dark.svg', 'inverted'],
    ];
    for (const [relSvg, polarity] of expectedSvgs) {
      const absSvg = path.join(REPO_ROOT, relSvg);
      assert.ok(fs.existsSync(absSvg), `Missing brand SVG: ${relSvg}`);
      const svg = fs.readFileSync(absSvg, 'utf8').trim();
      assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'), `${relSvg} must start with <svg and end with </svg>`);
      assert.doesNotMatch(svg, bannedRx, `${relSvg} contains banned brand hex`);
      assert.doesNotMatch(svg, /drop-shadow|filter\s*=|rx\s*=\s*["'][1-9]/i, `${relSvg} violates zero-shadow / 0px corner rule`);
      const unescapedAmp = svg.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, '');
      assert.equal(unescapedAmp.includes('&'), false, `${relSvg} contains unescaped '&'`);
      if (polarity === 'inverted') {
        assert.ok(svg.includes('#0F172A') && svg.includes('#60A5FA'), `${relSvg} missing Inverted Slate tokens`);
      } else {
        assert.ok(svg.includes('#F7F9FB') && svg.includes('#003580'), `${relSvg} missing Daylight Mineral tokens`);
      }
    }
  });
});
