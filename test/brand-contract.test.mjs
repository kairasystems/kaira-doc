import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkBrandContract } from '../src/checks/brand.mjs';
import { validateConfig, ConfigError } from '../src/config.mjs';

function makeTmpRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaira-doc-brand-'));
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  }
  return dir;
}

describe('brand contract checks (ADR-0001)', () => {
  it('flags forbidden hex colors and rx>0 rounded SVG corners', () => {
    const dir = makeTmpRepo({
      'assets/logo.svg': '<svg viewBox="0 0 64 64"><rect rx="24" fill="#00ff9d"/></svg>\n',
      'README.md': 'Accent color `#38BDF8` is legacy.\n',
      'assets/clean.svg': '<svg viewBox="0 0 64 64"><rect rx="0" fill="#0F172A"/><path stroke="#60A5FA"/></svg>\n',
    });

    try {
      const config = validateConfig({
        rules: {
          brand: {
            forbiddenHex: ['#00ff9d', '#38BDF8', '#10B981'],
            forbidRoundedRx: true,
          },
        },
      });
      const findings = checkBrandContract({
        cwd: dir,
        config,
        targetFiles: ['assets/logo.svg', 'README.md', 'assets/clean.svg'],
      });

      assert.equal(findings.length, 3);
      assert.deepEqual(
        findings.map((f) => [f.ruleId, f.file]),
        [
          ['brand/forbidden-hex', 'assets/logo.svg'],
          ['brand/rounded-corners', 'assets/logo.svg'],
          ['brand/forbidden-hex', 'README.md'],
        ],
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('emits zero findings when rules.brand is absent or hex has longer suffix', () => {
    const dir = makeTmpRepo({
      'assets/logo.svg': '<svg><rect rx="8" fill="#00ff9d00"/></svg>\n',
    });
    try {
      assert.deepEqual(
        checkBrandContract({
          cwd: dir,
          config: validateConfig({}),
          targetFiles: ['assets/logo.svg'],
        }),
        [],
      );
      const findings = checkBrandContract({
        cwd: dir,
        config: validateConfig({ rules: { brand: { forbiddenHex: ['#00ff9d'] } } }),
        targetFiles: ['assets/logo.svg'],
      });
      assert.deepEqual(findings, []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('validates rules.brand configuration fields strictly', () => {
    assert.throws(() => validateConfig({ rules: { brand: 'bad' } }), ConfigError);
    assert.throws(
      () => validateConfig({ rules: { brand: { forbiddenHex: ['not-hex'] } } }),
      ConfigError,
    );
    assert.throws(
      () => validateConfig({ rules: { brand: { forbidRoundedRx: 'yes' } } }),
      ConfigError,
    );
    assert.throws(
      () => validateConfig({ rules: { brand: { includeExtensions: ['svg'] } } }),
      ConfigError,
    );
  });
});
