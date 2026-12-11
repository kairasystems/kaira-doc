import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkLeaks } from '../src/checks/leaks.mjs';
import { checkAdr } from '../src/checks/adr.mjs';
import { checkRepoHygiene } from '../src/checks/hygiene.mjs';
import { validateConfig, ConfigError } from '../src/config.mjs';

function makeTmpDir(prefix, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  }
  return dir;
}

describe('stale-pattern, ADR SSoT drift, and repo-hygiene checks', () => {
  it('flags configured stalePatterns as warnings without affecting clean docs', () => {
    const dir = makeTmpDir('kaira-doc-stale-', {
      'index.html': '<h1>priima-kit v0.1.0</h1>\n',
      'README.md': '<h1>Kaira Kit</h1>\n',
    });
    try {
      const config = validateConfig({
        rules: { stalePatterns: ['priima-kit', 'v0.1.0'] },
      });
      const findings = checkLeaks({
        cwd: dir,
        config,
        targetFiles: ['index.html', 'README.md'],
      });
      assert.equal(findings.length, 2);
      assert.ok(findings.every((f) => f.ruleId === 'leaks/stale-pattern' && f.severity === 'warning'));
      assert.ok(findings.every((f) => f.file === 'index.html'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags missing SSoT keys for Accepted ADRs and passes when keys exist', () => {
    const adrContent = [
      '# ADR-0001: Brand Contract',
      '',
      '- **Status:** Accepted',
      '- **Date:** 2026-12-09',
      '',
      '## Context',
      'Lock brand tokens.',
      '',
    ].join('\n');
    const dir = makeTmpDir('kaira-doc-ssot-', {
      'docs/adr/0001-brand-contract.md': adrContent,
      'docs/adr/README.md': [
        '# Architecture Decision Records',
        '',
        '## Active Decisions',
        '',
        '| ID | Title | Status | Date |',
        '| --- | --- | --- | --- |',
        '| ADR-0001 | [Brand Contract](0001-brand-contract.md) | Accepted | 2026-12-09 |',
        '',
      ].join('\n'),
      'brand/TOKENS.json': JSON.stringify({ inverted: { bg: '#0F172A' } }),
    });

    try {
      const config = validateConfig({
        rules: {
          adrRequiredKeys: {
            '0001': {
              file: 'brand/TOKENS.json',
              keys: ['inverted.bg', 'inverted.accent'],
            },
          },
        },
      });
      const missingFindings = checkAdr({ cwd: dir, config });
      const ssotWarnings = missingFindings.filter((f) => f.ruleId === 'adr/ssot-key-missing');
      assert.equal(ssotWarnings.length, 1);
      assert.match(ssotWarnings[0].message, /inverted\.accent/);

      fs.writeFileSync(
        path.join(dir, 'brand/TOKENS.json'),
        JSON.stringify({ inverted: { bg: '#0F172A', accent: '#60A5FA' } }),
        'utf8',
      );
      const cleanFindings = checkAdr({ cwd: dir, config });
      assert.equal(cleanFindings.filter((f) => f.ruleId === 'adr/ssot-key-missing').length, 0);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags unignored deploy zips, sqlite DBs, and local tool dirs in git working tree', () => {
    const dir = makeTmpDir('kaira-doc-hygiene-', {
      '.gitignore': 'ignored.sqlite\n',
      'README.md': '# Demo\n',
      'site-deploy.zip': 'zip',
      'data/cache.sqlite': 'db',
      'ignored.sqlite': 'ignored',
      '.gemini/settings.json': '{}',
      'stitch-pack/export.png': 'png',
    });
    try {
      execFileSync('git', ['init'], { cwd: dir, stdio: 'ignore' });
      const findings = checkRepoHygiene({ cwd: dir, config: validateConfig({}) });
      const flaggedFiles = findings.map((f) => f.file).sort();
      assert.deepEqual(flaggedFiles, ['.gemini/', 'data/cache.sqlite', 'site-deploy.zip', 'stitch-pack/']);
      assert.ok(findings.every((f) => f.ruleId === 'hygiene/unignored-artifact' && f.severity === 'warning'));
      assert.deepEqual(
        checkRepoHygiene({ cwd: dir, config: validateConfig({ rules: { hygiene: false } }) }),
        [],
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('validates stalePatterns, adrRequiredKeys, and hygiene config fields', () => {
    assert.throws(() => validateConfig({ rules: { stalePatterns: [''] } }), ConfigError);
    assert.throws(() => validateConfig({ rules: { hygiene: 'no' } }), ConfigError);
    assert.throws(
      () => validateConfig({ rules: { adrRequiredKeys: { '1': { file: 'a.json', keys: ['x'] } } } }),
      ConfigError,
    );
    assert.throws(
      () => validateConfig({ rules: { adrRequiredKeys: { '0001': { file: 'a.json', keys: [] } } } }),
      ConfigError,
    );
  });
});
