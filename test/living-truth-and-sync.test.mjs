import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { EXIT_CLEAN, EXIT_VIOLATION, OperationalError } from '../src/findings.mjs';
import { runCli } from '../src/cli.mjs';
import { checkLinks, extractMarkdownLinks } from '../src/checks/links.mjs';
import { checkMatrix } from '../src/checks/matrix.mjs';
import { checkManifestVersionParity, checkGhostReferences, checkCliFlagParity, checkReadmeTrust } from '../src/checks/drift.mjs';
import { checkFrontmatter } from '../src/checks/frontmatter.mjs';
import { checkAdvisory } from '../src/checks/advisory.mjs';
import { checkCompliance } from '../src/checks/compliance.mjs';
import { renderLlmsTxt } from '../src/commands/sync.mjs';

function makeTempDir(prefix = 'kaira-s3-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function createIo() {
  let out = '';
  let err = '';
  return {
    stdout: (chunk) => {
      out += chunk;
    },
    stderr: (chunk) => {
      err += chunk;
    },
    getOut: () => out,
    getErr: () => err,
  };
}

describe('Slice 3: enhanced links (reference, HTML picture/img/a, balanced parens)', () => {
  it('validates reference links, HTML picture/img/a targets, and balanced-paren filenames', () => {
    const dir = makeTempDir('kaira-links-');
    try {
      fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'assets', 'ok.svg'), '<svg/>', 'utf8');
      fs.writeFileSync(path.join(dir, 'docs', 'foo_(bar).md'), '# Foo\n', 'utf8');
      fs.writeFileSync(
        path.join(dir, 'README.md'),
        [
          '# Demo',
          '',
          '<picture><source media="(prefers-color-scheme: dark)" srcset="assets/missing-dark.svg"><img src="assets/ok.svg" alt="ok"></picture>',
          '<a href="docs/missing-html.md">bad</a>',
          '[ok paren](docs/foo_(bar).md)',
          '[ref link][missing-ref]',
          '',
          '[missing-ref]: docs/nope.md',
        ].join('\n'),
        'utf8',
      );

      const findings = checkLinks({ cwd: dir, targetFiles: ['README.md'] });
      const msgs = findings.map((f) => f.message).join('\n');
      assert.match(msgs, /missing-dark\.svg/);
      assert.match(msgs, /missing-html\.md/);
      assert.match(msgs, /nope\.md/);
      assert.equal(msgs.includes('foo_(bar).md'), false);
      assert.equal(msgs.includes('ok.svg'), false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Slice 3: matrix empty-artifact, org-health inheritance, and OSPS compliance', () => {
  it('flags 0-byte required files and honors .kaira/org-health.lock.json inheritance', () => {
    const dir = makeTempDir('kaira-org-');
    try {
      fs.mkdirSync(path.join(dir, '.kaira'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, '.kaira', 'org-health.lock.json'),
        JSON.stringify({ org: 'kairasystems', inherited: ['SECURITY.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'SUPPORT.md'] }),
        'utf8',
      );
      fs.writeFileSync(path.join(dir, 'README.md'), '   \n', 'utf8');
      fs.writeFileSync(path.join(dir, 'LICENSE'), 'MIT License text...', 'utf8');
      fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), '# Changelog\n', 'utf8');

      const findings = checkMatrix({ cwd: dir, config: { mode: 'oss', tier: 1 }, configExists: true });
      assert.ok(findings.some((f) => f.ruleId === 'matrix/empty-artifact' && f.file === 'README.md'));
      assert.equal(findings.some((f) => f.file === 'SECURITY.md'), false);

      const osps = checkCompliance({
        cwd: dir,
        config: { mode: 'oss', tier: 2, compliance: ['osps'] },
      });
      assert.ok(osps.some((f) => f.ruleId === 'compliance/osps-ci-hygiene'));
      assert.ok(osps.some((f) => f.ruleId === 'compliance/osps-dependency-updates'));
      assert.equal(osps.some((f) => f.ruleId === 'compliance/plane-isolation'), false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Slice 3: Oracle Inversion living-truth checks, Diataxis ratios, and advisory rules', () => {
  it('detects stale SECURITY.md version, ghost file refs, tutorial table bloat, ASCII trees in AGENTS.md, and invalid SKILL.md schema', () => {
    const dir = makeTempDir('kaira-truth-');
    try {
      fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'demo', version: '0.3.0' }), 'utf8');
      fs.writeFileSync(
        path.join(dir, 'SECURITY.md'),
        '# Security\n\n| Version | Supported |\n|---|---|\n| 0.1.x | :white_check_mark: |\n',
        'utf8',
      );
      fs.writeFileSync(
        path.join(dir, 'README.md'),
        '# Demo\n\n[![Release v0.2.0](https://img.shields.io/badge/Release-v0.2.0-blue)](./CHANGELOG.md)\n\nSee `src/nonexistent-file.mjs`.\n',
        'utf8',
      );

      const verFindings = checkManifestVersionParity({ cwd: dir, config: { mode: 'oss', tier: 2 } });
      assert.ok(verFindings.some((f) => f.ruleId === 'drift/manifest-version' && f.file === 'SECURITY.md'));
      assert.ok(verFindings.some((f) => f.ruleId === 'drift/manifest-version' && f.file === 'README.md'));

      const ghostFindings = checkGhostReferences({ cwd: dir, config: {}, targetFiles: ['README.md'] });
      assert.ok(ghostFindings.some((f) => f.ruleId === 'drift/ghost-reference' && f.message.includes('src/nonexistent-file.mjs')));

      const trustFindings = checkReadmeTrust({ cwd: dir, config: { mode: 'oss', tier: 2 } });
      assert.ok(trustFindings.some((f) => f.ruleId === 'github/readme-trust'));

      fs.mkdirSync(path.join(dir, 'docs', 'tutorials'), { recursive: true });
      const bigTable = ['| Flag | Desc |', '|---|---|', ...Array.from({ length: 18 }, (_, i) => `| --f${i} | desc |`)].join('\n');
      fs.writeFileSync(
        path.join(dir, 'docs', 'tutorials', 'bad.md'),
        `---\ndiataxis: tutorial\nowner: "@me"\nlast_reviewed: "2026-12-15"\naudience: public\n---\n\n# Bad\n\n${bigTable}\n`,
        'utf8',
      );
      const fmFindings = checkFrontmatter({ cwd: dir, config: { mode: 'oss', tier: 2 }, targetFiles: ['docs/tutorials/bad.md'] });
      assert.ok(fmFindings.some((f) => f.ruleId === 'docs/diataxis-purity-ratio'));

      fs.writeFileSync(
        path.join(dir, 'AGENTS.md'),
        '# Agents\n\n```\n├── src/\n├── docs/\n├── test/\n└── bin/\n```\n',
        'utf8',
      );
      fs.mkdirSync(path.join(dir, 'skills', 'bad-skill'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'skills', 'bad-skill', 'SKILL.md'),
        '---\nname: wrong-name\ndescription: "test"\nversion: "1.0.0"\n---\n# Bad\n',
        'utf8',
      );
      const advFindings = checkAdvisory({ cwd: dir, targetFiles: ['AGENTS.md', 'skills/bad-skill/SKILL.md'] });
      assert.ok(advFindings.some((f) => f.ruleId === 'advisory/inferable-bloat'));
      assert.ok(advFindings.some((f) => f.ruleId === 'advisory/skill-schema'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Slice 3: doc-guard sync --llms and doc-guard template list/add', () => {
  it('generates and checks llms.txt deterministically and lists/adds curated templates', async () => {
    const dir = makeTempDir('kaira-sync-');
    try {
      fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'demo', description: 'Demo project.' }), 'utf8');
      fs.writeFileSync(path.join(dir, 'README.md'), '# Demo\n\nDemo project.\n', 'utf8');
      fs.mkdirSync(path.join(dir, 'docs', 'tutorials'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'docs', 'tutorials', 'start.md'),
        '---\ndiataxis: tutorial\n---\n\n# Start Here\n',
        'utf8',
      );

      const syncIo = createIo();
      const syncCode = await runCli(['sync', '--llms'], { cwd: dir, ...syncIo });
      assert.equal(syncCode, EXIT_CLEAN);
      const llms = fs.readFileSync(path.join(dir, 'llms.txt'), 'utf8');
      assert.match(llms, /# demo/);
      assert.match(llms, /docs\/tutorials\/start\.md/);

      const chkIo = createIo();
      assert.equal(await runCli(['sync', '--llms', '--check'], { cwd: dir, ...chkIo }), EXIT_CLEAN);

      const listIo = createIo();
      assert.equal(await runCli(['template', 'list', '--format', 'json'], { cwd: dir, ...listIo }), EXIT_CLEAN);
      const templates = JSON.parse(listIo.getOut());
      assert.ok(templates.includes('root/README.md'));

      const addIo = createIo();
      assert.equal(
        await runCli(['template', 'add', 'root/SUPPORT.md'], { cwd: dir, ...addIo }),
        EXIT_CLEAN,
      );
      assert.equal(fs.existsSync(path.join(dir, 'SUPPORT.md')), true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('enforces backticked SECURITY.md parity, HTML comma preservation, CLI reflection errors, skill frontmatter, and llms.txt plane isolation', () => {
    const dir = makeTempDir('kaira-reg-');
    try {
      fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'demo', version: '0.3.0' }), 'utf8');
      fs.writeFileSync(
        path.join(dir, 'SECURITY.md'),
        '# Security\n\n| Version | Supported |\n|---|---|\n| `0.2.x` | Yes |\n',
        'utf8',
      );
      const staleSec = checkManifestVersionParity({ cwd: dir, config: { mode: 'oss', tier: 2 } });
      assert.ok(staleSec.some((f) => f.ruleId === 'drift/manifest-version' && f.file === 'SECURITY.md'));

      fs.writeFileSync(
        path.join(dir, 'SECURITY.md'),
        '# Security\n\n| Version | Supported |\n|---|---|\n| `0.3.x` | Yes |\n',
        'utf8',
      );
      const freshSec = checkManifestVersionParity({ cwd: dir, config: { mode: 'oss', tier: 2 } });
      assert.equal(freshSec.some((f) => f.file === 'SECURITY.md'), false);

      const extracted = extractMarkdownLinks('<a href="docs/a,b.md">x</a><source srcset="assets/a.svg 1x, assets/b.svg 2x">');
      assert.ok(extracted.some((l) => l.target === 'docs/a,b.md'));
      assert.ok(extracted.some((l) => l.target === 'assets/a.svg'));
      assert.ok(extracted.some((l) => l.target === 'assets/b.svg'));

      const missingCmd = checkCliFlagParity({
        cwd: dir,
        config: { rules: { cliReflection: { enabled: true, command: 'bin/missing.mjs', docFiles: ['README.md'] } } },
      });
      assert.ok(missingCmd.some((f) => f.ruleId === 'drift/cli-flag-parity' && f.severity === 'error'));

      fs.mkdirSync(path.join(dir, 'bin'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'bin', 'cli.mjs'), 'console.log("--check\\n");\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'README.md'), '# CLI\n\nUse `--check-only`.\n', 'utf8');
      const boundaryDrift = checkCliFlagParity({
        cwd: dir,
        config: { rules: { cliReflection: { enabled: true, command: 'bin/cli.mjs', docFiles: ['README.md'] } } },
      });
      assert.ok(boundaryDrift.some((f) => f.ruleId === 'drift/cli-flag-parity' && f.message.includes('--check')));

      fs.mkdirSync(path.join(dir, 'skills', 'broken'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'skills', 'broken', 'SKILL.md'), '---\nname: broken\ndescription: "x"\n# no closing\n', 'utf8');
      const unterminated = checkAdvisory({ cwd: dir, targetFiles: ['skills/broken/SKILL.md'] });
      assert.ok(unterminated.some((f) => f.ruleId === 'advisory/skill-schema'));

      fs.mkdirSync(path.join(dir, '.kaira'), { recursive: true });
      fs.writeFileSync(path.join(dir, '.kaira', 'org-health.lock.json'), '{bad json', 'utf8');
      const badLock = checkMatrix({ cwd: dir, config: { mode: 'oss', tier: 1 }, configExists: true });
      assert.ok(badLock.some((f) => f.ruleId === 'matrix/invalid-org-health-lock'));

      fs.mkdirSync(path.join(dir, 'docs', 'tutorials'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'docs', 'security'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'docs', 'tutorials', 'internal.md'),
        '---\ndiataxis: tutorial\naudience: internal\n---\n\n# Secret Internal\n',
        'utf8',
      );
      fs.writeFileSync(
        path.join(dir, 'docs', 'security', 'threat-model.md'),
        '---\ndiataxis: reference\naudience: public\n---\n\n# Threat Model\n',
        'utf8',
      );
      const llms = renderLlmsTxt(dir);
      assert.equal(llms.includes('internal.md'), false);
      assert.equal(llms.includes('threat-model.md'), false);

      fs.writeFileSync(path.join(dir, 'package.json'), '{bad json', 'utf8');
      assert.throws(() => renderLlmsTxt(dir), OperationalError);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
