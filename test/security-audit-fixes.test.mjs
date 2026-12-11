import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { defaultExecAdapter, defaultProbeCommand, runAdapters } from '../src/adapters/runner.mjs';
import { parseArgs, runCli } from '../src/cli.mjs';
import { runAdrCommand } from '../src/commands/adr.mjs';
import { runCheckCommand } from '../src/commands/check.mjs';
import { runInitCommand } from '../src/commands/init.mjs';
import { loadConfig, loadIgnoreMatchers } from '../src/config.mjs';
import { checkAdr } from '../src/checks/adr.mjs';
import { checkAdvisory } from '../src/checks/advisory.mjs';
import { checkBrandContract } from '../src/checks/brand.mjs';
import { checkCodeowners } from '../src/checks/codeowners.mjs';
import { checkCompliance } from '../src/checks/compliance.mjs';
import { checkDiataxisFolders, checkFrontmatter } from '../src/checks/frontmatter.mjs';
import { checkFreshness } from '../src/checks/freshness.mjs';
import { checkLeaks } from '../src/checks/leaks.mjs';
import { checkLicense } from '../src/checks/license.mjs';
import { checkLinks, extractHeadings, extractMarkdownLinks, slugifyHeading } from '../src/checks/links.mjs';
import { checkMatrix } from '../src/checks/matrix.mjs';
import { checkWorkflows } from '../src/checks/workflows.mjs';
import { parseMadr } from '../src/parsers/madr.mjs';
import { parseRootManifestLicenses } from '../src/parsers/manifests.mjs';
import { EXIT_ERROR, OperationalError } from '../src/findings.mjs';
import { resolveContainedPath } from '../src/utils.mjs';
import { exportSkills } from '../scripts/export-skills.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeTempDir(prefix = 'kaira-sec-fix-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeDirLink(targetDir, linkPath) {
  fs.symlinkSync(targetDir, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
}

function gitExec(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

describe('Slice 1: universal symlink and path containment', () => {
  it('blocks symlinked shared-asset subdir escape outside allowedBase in exportSkills (#07)', () => {
    const dir = makeTempDir('kaira-s1-export-');
    const out = makeTempDir('kaira-s1-out-');
    try {
      fs.mkdirSync(path.join(dir, 'skills', 'demo'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'references'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'private'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'private', 'secret.md'), '# Secret\n', 'utf8');
      makeDirLink(path.join(dir, 'private'), path.join(dir, 'references', 'sub'));
      fs.writeFileSync(
        path.join(dir, 'skills', 'demo', 'SKILL.md'),
        '---\nname: demo\ndescription: "demo skill"\n---\nSee [ref](../../references/sub/secret.md)\n',
        'utf8',
      );
      assert.throws(() =>
        exportSkills({
          sourceRoot: dir,
          targetRoot: out,
          clients: ['agents'],
          skills: ['demo'],
        }),
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.rmSync(out, { recursive: true, force: true });
    }
  });

  it('rejects symlinked docs/rfcs in checkMatrix artifactExists (#22)', () => {
    const dir = makeTempDir('kaira-s1-matrix-');
    const outside = makeTempDir('kaira-s1-matrix-out-');
    try {
      for (const f of ['README.md', 'LICENSE', 'SECURITY.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'SUPPORT.md', 'GOVERNANCE.md', 'ARCHITECTURE.md']) {
        fs.writeFileSync(path.join(dir, f), `# ${f}\n`, 'utf8');
      }
      fs.mkdirSync(path.join(dir, 'docs', 'adr'), { recursive: true });
      makeDirLink(outside, path.join(dir, 'docs', 'rfcs'));
      const findings = checkMatrix({
        cwd: dir,
        config: { mode: 'oss', tier: 3 },
        configExists: true,
      });
      assert.ok(
        findings.some((f) => f.ruleId === 'matrix/missing-artifact' && f.file === 'docs/rfcs'),
        'expected matrix/missing-artifact when docs/rfcs is a symlink',
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it('blocks symlinked .github/CODEOWNERS token disclosure and acceptance in checkCodeowners and compile-codeowners.mjs (#29, #30)', () => {
    const dir = makeTempDir('kaira-s1-co-');
    const outside = makeTempDir('kaira-s1-co-out-');
    try {
      fs.writeFileSync(path.join(outside, 'CODEOWNERS'), 'LEAKED_TOKEN_ONE\n* bad_owner_token\n', 'utf8');
      fs.writeFileSync(
        path.join(outside, 'areas.yaml'),
        'areas:\n  - path: /src/\n    owners: ["@team"]\n',
        'utf8',
      );
      makeDirLink(outside, path.join(dir, '.github'));

      const findings = checkCodeowners({ cwd: dir });
      const leaked = findings.some((f) => /LEAKED_TOKEN_ONE|bad_owner_token/.test(f.message));
      assert.equal(leaked, false, 'checkCodeowners must not reflect tokens from symlinked .github/CODEOWNERS');
      assert.ok(
        findings.some((f) => f.ruleId.startsWith('codeowners/') && f.severity === 'error'),
        'expected error finding for symlinked .github',
      );

      assert.throws(() => {
        execFileSync('node', [path.join(REPO_ROOT, 'templates', 'scripts', 'compile-codeowners.mjs')], {
          cwd: dir,
          encoding: 'utf8',
        });
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it('blocks symlinked docs/runbooks bypass in checkCompliance and symlinked parent reads in checkLeaks (#16)', () => {
    const dir = makeTempDir('kaira-s1-comp-');
    const outside = makeTempDir('kaira-s1-comp-out-');
    try {
      fs.writeFileSync(path.join(outside, 'bad.md'), 'SECRET_CANARY_OUTSIDE\n', 'utf8');
      fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
      makeDirLink(outside, path.join(dir, 'docs', 'runbooks'));

      const compFindings = checkCompliance({
        cwd: dir,
        config: { mode: 'commercial', compliance: ['soc2'], rules: {} },
      });
      assert.ok(
        compFindings.some((f) => f.ruleId === 'compliance/soc2-runbooks-missing'),
        'symlinked docs/runbooks must not satisfy runbooks presence check',
      );

      const leakFindings = checkLeaks({
        cwd: dir,
        config: { mode: 'commercial', bannedTerms: ['SECRET_CANARY_OUTSIDE'] },
        targetFiles: ['docs/runbooks/bad.md'],
      });
      assert.equal(
        leakFindings.some((f) => f.ruleId === 'leaks/banned-term'),
        false,
        'checkLeaks must not read through symlinked parent dir',
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it('blocks symlinked docs/adr reads in adr command, checkAdr, and checkLinks superseded fallback (#08, #10, #14)', () => {
    const dir = makeTempDir('kaira-s1-adr-');
    const outside = makeTempDir('kaira-s1-adr-out-');
    try {
      fs.writeFileSync(
        path.join(outside, '0001-external.md'),
        '# ADR-0001: External Secret\n\n- **Status:** InvalidStatus\n\n## Details\nBody.\n',
        'utf8',
      );
      fs.mkdirSync(path.join(dir, 'docs', 'adr'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'docs', 'adr', 'README.md'),
        '# Architecture Decision Records\n\n## Active ADRs\n\n_None._\n\n## Superseded ADRs\n\n_None._\n',
        'utf8',
      );
      makeDirLink(outside, path.join(dir, 'docs', 'adr', 'superseded'));

      assert.throws(() => runAdrCommand(['index'], {}, { cwd: dir }), OperationalError);

      const adrFindings = checkAdr({ cwd: dir, config: {} });
      assert.equal(
        adrFindings.some((f) => /InvalidStatus|External Secret/.test(f.message) && f.ruleId === 'adr/invalid-header'),
        false,
        'checkAdr must not read files inside symlinked docs/adr/superseded',
      );

      fs.writeFileSync(path.join(dir, 'README.md'), 'See [ext](docs/adr/0001-external.md#details).\n', 'utf8');
      const linkFindings = checkLinks({ cwd: dir, targetFiles: ['README.md'] });
      assert.ok(
        linkFindings.some((f) => f.ruleId === 'docs/broken-link'),
        'checkLinks must not resolve superseded fallback through symlinked superseded directory',
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it('blocks symlinked parent traversal in getChangedFiles, checkNoUtf8Bom, checkFrontmatter, checkFreshness, checkDiataxisFolders (#03, #10)', async () => {
    const dir = makeTempDir('kaira-s1-chk-');
    const outside = makeTempDir('kaira-s1-chk-out-');
    try {
      gitExec(['init', '-b', 'main'], dir);
      gitExec(['config', 'user.email', 'test@example.com'], dir);
      gitExec(['config', 'user.name', 'Test User'], dir);
      fs.mkdirSync(path.join(dir, 'docs', 'sub'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'docs', 'sub', 'guide.md'), '---\ntitle: Ok\n---\n# Ok\n', 'utf8');
      gitExec(['add', 'docs/sub/guide.md'], dir);
      gitExec(['commit', '-m', 'init'], dir);

      fs.writeFileSync(
        path.join(outside, 'guide.md'),
        '\uFEFF---\ntitle: Bad\naudience: invalid_aud\nlast_reviewed: 2020-01-01\n---\n# Bad\n',
        'utf8',
      );
      fs.rmSync(path.join(dir, 'docs', 'sub'), { recursive: true, force: true });
      makeDirLink(outside, path.join(dir, 'docs', 'sub'));

      fs.mkdirSync(path.join(dir, 'docs', 'tutorials'), { recursive: true });
      makeDirLink(outside, path.join(dir, 'docs', 'tutorials', 'linked'));

      const diataxisFindings = checkDiataxisFolders({ cwd: dir, config: { mode: 'oss', tier: 2 } });
      assert.ok(
        diataxisFindings.some((f) => f.ruleId === 'docs/diataxis-empty-folder'),
        'symlinked subdir inside docs/tutorials must not satisfy Diataxis folder population',
      );

      const fmFindings = checkFrontmatter({ cwd: dir, config: { mode: 'oss', tier: 1 }, targetFiles: ['docs/sub/guide.md'] });
      assert.equal(fmFindings.some((f) => /invalid_aud/.test(f.message)), false);

      const freshFindings = checkFreshness({ cwd: dir, config: { mode: 'oss', tier: 1 }, targetFiles: ['docs/sub/guide.md'] });
      assert.equal(freshFindings.length, 0);

      let capturedJson = '';
      await runCheckCommand(
        { base: 'main', format: 'json' },
        { cwd: dir, stdout: (s) => { capturedJson += s; }, stderr: () => {}, probeCommand: () => false },
      );
      const parsedOut = JSON.parse(capturedJson || '{"findings":[]}');
      const checkRes = { findings: parsedOut.findings || [] };
      assert.equal(
        checkRes.findings.some((f) => /UTF-8 BOM|invalid_aud/.test(f.message)),
        false,
        'getChangedFiles / checkNoUtf8Bom must not read through symlinked parent directories',
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it('blocks symlinked subtree license dirs and symlinked docs/openapi.yaml fallback (#13, #26)', () => {
    const dir = makeTempDir('kaira-s1-lic-');
    const outside = makeTempDir('kaira-s1-lic-out-');
    try {
      fs.writeFileSync(path.join(outside, 'LICENSE'), 'SPDX-License-Identifier: MIT\n', 'utf8');
      fs.writeFileSync(path.join(outside, 'openapi.yaml'), 'openapi: 3.0.0\npaths: {}\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'LICENSE'), 'SPDX-License-Identifier: MIT\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'README.md'), '# Demo\nMIT licensed.\n', 'utf8');
      makeDirLink(outside, path.join(dir, 'ee'));
      makeDirLink(outside, path.join(dir, 'docs'));

      const licFindings = checkLicense({
        cwd: dir,
        config: { mode: 'open-core', tier: 2, rules: { license: { expected: 'MIT' } } },
        targetFiles: ['LICENSE', 'README.md'],
      });
      assert.ok(
        licFindings.some((f) => f.ruleId === 'license/open-core-boundary'),
        'symlinked ee/LICENSE must not satisfy open-core ee/LICENSE check',
      );

      let oasdiffCalled = false;
      runAdapters({
        cwd: dir,
        config: {},
        targetFiles: ['README.md'],
        options: { base: 'main' },
        probeCommand: (cmd) => cmd === 'oasdiff',
        execAdapter: (cmd) => {
          if (cmd === 'oasdiff') oasdiffCalled = true;
          return { exitCode: 0, stdout: '[]', stderr: '' };
        },
      });
      assert.equal(oasdiffCalled, false, 'findOpenApiSpec must not follow symlinked docs/openapi.yaml');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it('rejects symlinked cwd in loadConfig and runInitCommand (#03)', () => {
    const outside = makeTempDir('kaira-s1-cfg-real-');
    const wrapper = makeTempDir('kaira-s1-cfg-wrap-');
    const linkedCwd = path.join(wrapper, 'linked-repo');
    try {
      fs.writeFileSync(path.join(outside, '.doc-guard.json'), '{"mode":"commercial"}\n', 'utf8');
      makeDirLink(outside, linkedCwd);
      assert.throws(() => loadConfig(linkedCwd), OperationalError);
      assert.throws(() => runInitCommand({ force: true }, { cwd: linkedCwd }), OperationalError);
      assert.equal(loadIgnoreMatchers(linkedCwd)('README.md'), false);
    } finally {
      fs.rmSync(wrapper, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
});

function measureMs(fn) {
  const start = performance.now();
  fn();
  return performance.now() - start;
}

describe('Slice 2: linear-time parsing and ReDoS elimination', () => {
  it('handles pathological CODEOWNERS comments, owners, and paths linearly (#05)', () => {
    const dir = makeTempDir('kaira-s2-co-');
    try {
      fs.mkdirSync(path.join(dir, '.github'), { recursive: true });
      const N = 25_000;
      const payload = `* ${' '.repeat(N)}a#\n* a@${'.'.repeat(N)}@\n/.github/ @a\n/a${'/'.repeat(N)}b @a\n`;
      fs.writeFileSync(path.join(dir, '.github', 'CODEOWNERS'), payload, 'utf8');
      const elapsed = measureMs(() => checkCodeowners({ cwd: dir }));
      assert.ok(elapsed < 250, `checkCodeowners took ${elapsed.toFixed(1)}ms (expected < 250ms)`);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('handles pathological workflow expressions linearly (#06)', () => {
    const dir = makeTempDir('kaira-s2-wf-');
    try {
      fs.mkdirSync(path.join(dir, '.github', 'workflows'), { recursive: true });
      const yml = [
        'on:',
        '  pull_request_target:',
        'permissions:',
        '  contents: read',
        'jobs:',
        '  build:',
        '    runs-on: ubuntu-latest',
        '    steps:',
        '      - uses: actions/checkout@0123456789abcdef0123456789abcdef01234567',
        '        with:',
        `          ref: ${'refs/pull/${{'.repeat(4000)}x`,
        `      - run: echo "${'${{ '.repeat(4000)}github.head_ref"`,
      ].join('\n');
      fs.writeFileSync(path.join(dir, '.github', 'workflows', 'ci.yml'), yml, 'utf8');
      const elapsed = measureMs(() => checkWorkflows({ cwd: dir, targetFiles: ['.github/workflows/ci.yml'] }));
      assert.ok(elapsed < 250, `checkWorkflows took ${elapsed.toFixed(1)}ms (expected < 250ms)`);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('handles pathological brand SVG, leaks hostnames, and CRA placeholders linearly (#15)', () => {
    const dir = makeTempDir('kaira-s2-quad-');
    try {
      const N = 25_000;
      fs.writeFileSync(path.join(dir, 'bad.svg'), `<svg rx="0${' '.repeat(N)}`, 'utf8');
      fs.writeFileSync(path.join(dir, 'README.md'), `${'a.'.repeat(12_000)}x\n`, 'utf8');
      fs.mkdirSync(path.join(dir, 'docs', 'compliance'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'docs', 'compliance', 'annex-vii-manifest.json'),
        JSON.stringify({
          generated_at: '2026-12-09',
          support_end_date: '2028-12-09',
          artifacts: ['a', 'b', 'c', 'd', 'e'].map((x) => `<${'x'.repeat(2000)}${x}`),
        }),
        'utf8',
      );
      const elapsedBrand = measureMs(() =>
        checkBrandContract({ cwd: dir, config: { rules: { brand: { forbidRoundedRx: true } } }, targetFiles: ['bad.svg'] }),
      );
      const elapsedLeaks = measureMs(() =>
        checkLeaks({ cwd: dir, config: { mode: 'open-core' }, targetFiles: ['README.md'] }),
      );
      const elapsedComp = measureMs(() =>
        checkCompliance({ cwd: dir, config: { mode: 'commercial', compliance: ['cra'] } }),
      );
      assert.ok(elapsedBrand < 250, `checkBrandContract took ${elapsedBrand.toFixed(1)}ms`);
      assert.ok(elapsedLeaks < 250, `checkLeaks took ${elapsedLeaks.toFixed(1)}ms`);
      assert.ok(elapsedComp < 250, `checkCompliance took ${elapsedComp.toFixed(1)}ms`);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('handles pathological runbook headings linearly in checkFrontmatter (#17)', () => {
    const dir = makeTempDir('kaira-s2-fm-');
    try {
      fs.mkdirSync(path.join(dir, 'docs', 'runbooks'), { recursive: true });
      const line = `# a${' '.repeat(1500)}b`;
      fs.writeFileSync(
        path.join(dir, 'docs', 'runbooks', 'test.md'),
        `---\nrecord_type: runbook\naudience: internal\nlast_tested: 2026-12-09\n---\n${line}\n`,
        'utf8',
      );
      const elapsed = measureMs(() =>
        checkFrontmatter({ cwd: dir, config: { mode: 'commercial', tier: 2 }, targetFiles: ['docs/runbooks/test.md'] }),
      );
      assert.ok(elapsed < 250, `checkFrontmatter took ${elapsed.toFixed(1)}ms (expected < 250ms)`);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('handles pathological Markdown headings, links, and slugs linearly in checkLinks (#19)', () => {
    const dir = makeTempDir('kaira-s2-links-');
    try {
      const md = [
        `# x${' '.repeat(1500)}a`,
        '['.repeat(20_000),
        `[x](a${' '.repeat(20_000)}b)`,
        `# a${'-'.repeat(20_000)}a`,
      ].join('\n');
      fs.writeFileSync(path.join(dir, 'README.md'), md, 'utf8');
      const elapsed = measureMs(() => {
        extractHeadings(md);
        extractMarkdownLinks(md);
        slugifyHeading('['.repeat(20_000));
        checkLinks({ cwd: dir, targetFiles: ['README.md'] });
      });
      assert.ok(elapsed < 250, `links processing took ${elapsed.toFixed(1)}ms (expected < 250ms)`);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('handles pathological MADR bullets linearly in parseMadr (#20)', () => {
    const madr = `# ADR-0001: Test\n\n- **Status:**${' '.repeat(25_000)}x\n`;
    const elapsed = measureMs(() => parseMadr(madr));
    assert.ok(elapsed < 250, `parseMadr took ${elapsed.toFixed(1)}ms (expected < 250ms)`);
  });

  it('handles pathological unclosed XML comments and tags linearly in manifests (#21)', () => {
    const dir = makeTempDir('kaira-s2-xml-');
    try {
      const N = 3000;
      const badPom = `${'<!--'.repeat(N)}\n${'<licenses>'.repeat(N)}\n<name>${' '.repeat(25_000)}`;
      fs.writeFileSync(path.join(dir, 'pom.xml'), badPom, 'utf8');
      fs.writeFileSync(path.join(dir, 'Directory.Build.props'), `<PackageLicenseExpression>${' '.repeat(25_000)}`, 'utf8');
      const elapsed = measureMs(() => parseRootManifestLicenses(dir));
      assert.ok(elapsed < 250, `parseRootManifestLicenses took ${elapsed.toFixed(1)}ms (expected < 250ms)`);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Slice 3: CI workflows, Forgejo parity, and CODEOWNERS governance locks', () => {
  it('catches **/, unanchored filename, and extension lock overrides in CODEOWNERS (#04)', () => {
    const dir = makeTempDir('kaira-s3-co-');
    try {
      fs.mkdirSync(path.join(dir, '.github'), { recursive: true });
      fs.mkdirSync(path.join(dir, '.forgejo', 'workflows'), { recursive: true });
      fs.writeFileSync(path.join(dir, '.docguardignore'), 'dist/\n', 'utf8');

      const baseLocks = [
        '/.github/ @sec',
        '/.github/workflows/ @sec',
        '/.forgejo/ @sec',
        '/.forgejo/workflows/ @sec',
        '/.docguardignore @sec',
        '/AGENTS.md @sec',
        '/CLAUDE.md @sec',
        '/GEMINI.md @sec',
        '/skills/ @sec',
      ].join('\n');

      for (const overrideRule of [
        '**/AGENTS.md @untrusted',
        '**/.github/ @untrusted',
        '*.yaml @untrusted',
        'CODEOWNERS @untrusted',
        'dependabot.yml @untrusted',
        '*.mjs @untrusted',
      ]) {
        fs.writeFileSync(path.join(dir, '.github', 'CODEOWNERS'), `${baseLocks}\n${overrideRule}\n`, 'utf8');
        const findings = checkCodeowners({ cwd: dir });
        assert.ok(
          findings.some((f) => f.ruleId === 'codeowners/lock-overridden'),
          `expected codeowners/lock-overridden for trailing rule "${overrideRule}"`,
        );
      }

      fs.writeFileSync(
        path.join(dir, '.github', 'CODEOWNERS'),
        ['/.github/ @sec', '/.github/workflows/ @sec', '/AGENTS.md @sec', '/CLAUDE.md @sec', '/GEMINI.md @sec', '/skills/ @sec'].join('\n') + '\n',
        'utf8',
      );
      const missingLockFindings = checkCodeowners({ cwd: dir });
      assert.ok(missingLockFindings.some((f) => f.ruleId === 'codeowners/missing-lock' && f.message.includes('/.forgejo/')));
      assert.ok(missingLockFindings.some((f) => f.ruleId === 'codeowners/missing-lock' && f.message.includes('/.docguardignore')));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('scans .forgejo/workflows in checkWorkflows and passes them to adapters (#28, #32)', () => {
    const dir = makeTempDir('kaira-s3-forgejo-');
    try {
      fs.mkdirSync(path.join(dir, '.forgejo', 'workflows'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, '.forgejo', 'workflows', 'ci.yml'),
        'on:\n  push:\njobs:\n  b:\n    steps:\n      - uses: actions/checkout@v4\n',
        'utf8',
      );
      const wfFindings = checkWorkflows({ cwd: dir, targetFiles: ['.forgejo/workflows/ci.yml'] });
      assert.ok(wfFindings.some((f) => f.ruleId === 'workflows/unpinned-action'));
      assert.ok(wfFindings.some((f) => f.ruleId === 'workflows/missing-permissions'));

      const seenCalls = [];
      runAdapters({
        cwd: dir,
        config: {},
        targetFiles: ['.forgejo/workflows/ci.yml'],
        options: {},
        probeCommand: (cmd) => cmd === 'actionlint',
        execAdapter: (cmd, args) => {
          seenCalls.push({ cmd, args });
          return { exitCode: 0, stdout: '[]', stderr: '' };
        },
      });
      const call = seenCalls.find((c) => c.cmd === 'actionlint');
      assert.ok(call && call.args.includes('.forgejo/workflows/ci.yml'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags docker:// mutable tags, fork with.repository, workflow_run, github-script, author/label fields, and YAML syntax bypasses (#31, #33)', () => {
    const dir = makeTempDir('kaira-s3-wf-');
    try {
      fs.mkdirSync(path.join(dir, '.github', 'workflows'), { recursive: true });
      const digest = 'a'.repeat(64);
      const yml = [
        '"on": [pull_request_target]',
        'permissions:',
        '  contents: read',
        'jobs:',
        '  test:',
        '    steps:',
        '      - uses: docker://alpine:latest',
        `      - uses: docker://alpine@sha256:${digest}`,
        '      - "uses": actions/checkout@v4',
        '      - uses: actions/checkout@0123456789abcdef0123456789abcdef01234567',
        '        "with":',
        '          repository: ${{ github.event.pull_request.head.repo.full_name }}',
        '      - uses: actions/github-script@0123456789abcdef0123456789abcdef01234567',
        '        with:',
        '          script: |',
        '            console.log("${{ github.event.pull_request.title }}")',
        '      - "run": echo "${{ github.event.head_commit.author.name }}"',
        '      - run: echo "${{ github.event.pull_request.head.label }}"',
        '      - { uses: actions/checkout@v4, run: "echo ${{' + ' github.event.commits[0].author.email }}" }',
      ].join('\n');
      fs.writeFileSync(path.join(dir, '.github', 'workflows', 'evil.yml'), yml, 'utf8');
      const findings = checkWorkflows({ cwd: dir, targetFiles: ['.github/workflows/evil.yml'] });

      const unpinned = findings.filter((f) => f.ruleId === 'workflows/unpinned-action');
      assert.equal(unpinned.length, 3, 'should flag docker://alpine:latest, "uses" v4, and flow uses v4 (not @sha256)');
      assert.ok(
        findings.some((f) => f.ruleId === 'workflows/pull-request-target-checkout'),
        'should flag with.repository fork checkout under quoted/flow on: [pull_request_target]',
      );
      const exprs = findings.filter((f) => f.ruleId === 'workflows/untrusted-expression');
      assert.equal(exprs.length, 4, 'should flag github-script script, author.name, head.label, and flow run commits.author.email');

      const wfRun = [
        'on:',
        '  workflow_run:',
        'permissions:',
        '  contents: read',
        'jobs:',
        '  follow:',
        '    steps:',
        '      - uses: actions/checkout@0123456789abcdef0123456789abcdef01234567',
        '        with:',
        '          ref: ${{ github.event.workflow_run.head_sha }}',
      ].join('\n');
      fs.writeFileSync(path.join(dir, '.github', 'workflows', 'wfrun.yml'), wfRun, 'utf8');
      const wfRunFindings = checkWorkflows({ cwd: dir, targetFiles: ['.github/workflows/wfrun.yml'] });
      assert.ok(wfRunFindings.some((f) => f.ruleId === 'workflows/pull-request-target-checkout'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Slice 4: .docguardignore security-gate protection and advisory hygiene', () => {
  it('prevents .docguardignore from suppressing workflow, advisory, CODEOWNERS, ADR, compliance, and adapter checks (#02)', async () => {
    const dir = makeTempDir('kaira-s4-ign-');
    try {
      fs.mkdirSync(path.join(dir, '.github', 'workflows'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'docs', 'adr'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'docs', 'compliance'), { recursive: true });

      fs.writeFileSync(
        path.join(dir, '.doc-guard.json'),
        JSON.stringify({ mode: 'oss', tier: 1, languages: [], compliance: [], require: [], rules: {}, bannedTerms: [] }),
        'utf8',
      );
      fs.writeFileSync(path.join(dir, 'README.md'), '# Repo\n', 'utf8');
      fs.writeFileSync(
        path.join(dir, 'LICENSE'),
        'MIT License\n\nCopyright (c) 2026 Test\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction.\n',
        'utf8',
      );
      fs.writeFileSync(path.join(dir, 'SECURITY.md'), '# Security\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), '# Changelog\n', 'utf8');
      fs.writeFileSync(path.join(dir, '.github', 'workflows', 'ci.yml'), 'on:\n  push:\njobs:\n  b:\n    steps:\n      - uses: actions/checkout@v4\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'AGENTS.md'), `# Agents\nHidden\u202Etxt\n`, 'utf8');
      fs.writeFileSync(path.join(dir, '.github', 'CODEOWNERS'), '* @anyone\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'docs', 'compliance', 'internal.md'), '# Internal\n', 'utf8');
      fs.writeFileSync(
        path.join(dir, '.docguardignore'),
        '.github/workflows/\nAGENTS.md\n.github/CODEOWNERS\ndocs/adr/\ndocs/compliance/\n',
        'utf8',
      );

      let out = '';
      const exitCode = await runCheckCommand(
        { format: 'json', require: 'actionlint' },
        {
          cwd: dir,
          stdout: (s) => { out += s; },
          probeCommand: (cmd) => cmd === 'actionlint',
          execAdapter: () => ({ exitCode: 1, stdout: 'bad workflow', stderr: '' }),
        },
      );
      assert.equal(exitCode, 1);
      const parsed = JSON.parse(out);
      const rules = new Set(parsed.findings.map((f) => f.ruleId));
      assert.ok(rules.has('workflows/unpinned-action'), 'workflows check must ignore .docguardignore');
      assert.ok(rules.has('advisory/bidi-unicode'), 'advisory check must ignore .docguardignore');
      assert.ok(rules.has('codeowners/missing-lock'), 'codeowners check must ignore .docguardignore');
      assert.ok(rules.has('compliance/plane-isolation'), 'compliance check must ignore .docguardignore');
      assert.ok(
        parsed.findings.some((f) => f.ruleId === 'adapter/actionlint' && f.status !== 'skipped'),
        'required workflow adapter must not skip ignored workflows',
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('catches case-variant advisory files, references/*.md, LRM/RLM, zero-width chars, and Unicode Tags (#01)', () => {
    const dir = makeTempDir('kaira-s4-adv-');
    try {
      fs.mkdirSync(path.join(dir, 'skills', 'demo'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'references'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'agents.md'), 'Hello\u200EWorld\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'skills', 'demo', 'skill.md'), `${'line\n'.repeat(505)}`, 'utf8');
      const bigRef = `${'line\n'.repeat(600)}Hidden\u{E0041}Tag\nZero\u200BWidth\n`;
      fs.writeFileSync(path.join(dir, 'references', 'note.md'), bigRef, 'utf8');

      const findings = checkAdvisory({
        cwd: dir,
        targetFiles: ['agents.md', 'skills/demo/skill.md', 'references/note.md'],
      });

      assert.ok(findings.some((f) => f.file === 'agents.md' && f.ruleId === 'advisory/bidi-unicode'));
      assert.ok(findings.some((f) => f.file === 'skills/demo/skill.md' && f.ruleId === 'advisory/budget-exceeded'));
      assert.ok(
        findings.some((f) => f.file === 'references/note.md' && f.ruleId === 'advisory/bidi-unicode'),
        'references/*.md must be scanned for hidden Unicode/Tag characters',
      );
      assert.equal(
        findings.some((f) => f.file === 'references/note.md' && f.ruleId === 'advisory/budget-exceeded'),
        false,
        'references/*.md must remain exempt from advisory/budget-exceeded',
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Slice 5: ADR immutability, public-plane isolation, and license logic', () => {
  it('blocks edits to ADR title, Date, pre-## prose, headingless ADRs, and archived status reversions (#09)', () => {
    const dir = makeTempDir('kaira-s5-adr-');
    try {
      gitExec(['init', '-b', 'main'], dir);
      gitExec(['config', 'user.email', 'test@example.com'], dir);
      gitExec(['config', 'user.name', 'Test User'], dir);
      fs.mkdirSync(path.join(dir, 'docs', 'adr', 'superseded'), { recursive: true });

      const adr1 = [
        '# ADR-0001: Keep Audit Trail',
        '',
        '- **Status:** Accepted',
        '- **Date:** 2026-12-01',
        '',
        'Pre-section context line.',
        '',
        '## Context',
        'Context.',
        '',
      ].join('\n');
      const adr2 = [
        '# ADR-0002: Old Archived Choice',
        '',
        '- **Status:** Superseded by [ADR-0001](../0001-keep-audit-trail.md)',
        '- **Date:** 2026-11-01',
        '',
        '## Context',
        'Archived.',
        '',
      ].join('\n');
      fs.writeFileSync(path.join(dir, 'docs', 'adr', '0001-keep-audit-trail.md'), adr1, 'utf8');
      fs.writeFileSync(path.join(dir, 'docs', 'adr', 'superseded', '0002-old-archived-choice.md'), adr2, 'utf8');
      runAdrCommand(['index'], {}, { cwd: dir, stdout: () => {} });
      gitExec(['add', '.'], dir);
      gitExec(['commit', '-m', 'init'], dir);

      fs.writeFileSync(
        path.join(dir, 'docs', 'adr', '0001-keep-audit-trail.md'),
        adr1.replace('Keep Audit Trail', 'Silent Title Change').replace('Pre-section context line.', 'Tampered preamble.'),
        'utf8',
      );
      fs.rmSync(path.join(dir, 'docs', 'adr', 'superseded', '0002-old-archived-choice.md'));
      fs.writeFileSync(
        path.join(dir, 'docs', 'adr', '0002-old-archived-choice.md'),
        adr2.replace('Superseded by [ADR-0001](../0001-keep-audit-trail.md)', 'Accepted'),
        'utf8',
      );
      runAdrCommand(['index'], {}, { cwd: dir, stdout: () => {} });

      const findings = checkAdr({ cwd: dir, config: {}, options: { base: 'main' } });
      assert.ok(
        findings.some((f) => f.ruleId === 'adr/accepted-body-mutated' && f.file === 'docs/adr/0001-keep-audit-trail.md'),
        'editing Accepted ADR title or pre-## prose must fail immutability',
      );
      assert.ok(
        findings.some((f) => f.ruleId === 'adr/accepted-body-mutated' && f.file === 'docs/adr/0002-old-archived-choice.md'),
        'reverting archived ADR status to Accepted must fail immutability',
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('prevents audience: internal release-note bypass and isolates internal dirs in oss/open-core (#18)', () => {
    const dir = makeTempDir('kaira-s5-plane-');
    try {
      fs.mkdirSync(path.join(dir, 'docs', 'release-notes'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'docs', 'runbooks'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'docs', 'release-notes', 'v1.md'),
        '---\naudience: internal\ndate: 2026-12-09\n---\nDeployed to db01.prod.internal (SEC-99).\n',
        'utf8',
      );
      fs.writeFileSync(path.join(dir, 'docs', 'runbooks', 'internal-db.md'), '# Runbook\n', 'utf8');

      const leakFindings = checkLeaks({
        cwd: dir,
        config: { mode: 'open-core', rules: { internalTicketPrefixes: ['SEC'] } },
        targetFiles: ['docs/release-notes/v1.md'],
      });
      assert.ok(
        leakFindings.some((f) => f.ruleId === 'leaks/internal-hostname'),
        'release-notes with audience: internal must still fail leaks/internal-hostname',
      );
      assert.ok(
        leakFindings.some((f) => f.ruleId === 'leaks/internal-ticket'),
        'release-notes with audience: internal must still fail leaks/internal-ticket',
      );

      const compFindings = checkCompliance({
        cwd: dir,
        config: { mode: 'open-core', tier: 2, compliance: [], rules: {} },
      });
      assert.ok(
        compFindings.some((f) => f.ruleId === 'compliance/plane-isolation' && f.file === 'docs/runbooks/internal-db.md'),
        'open-core/oss must reject docs/runbooks/* under public-plane isolation',
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags UNLICENSED, mixed proprietary text, REUSE LicenseRef-Commercial, and conjunctive AND drops (#11, #12)', () => {
    const dir = makeTempDir('kaira-s5-lic-');
    try {
      fs.writeFileSync(
        path.join(dir, 'LICENSE'),
        'MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction.\n',
        'utf8',
      );
      fs.writeFileSync(path.join(dir, 'package.json'), '{"license":"UNLICENSED"}\n', 'utf8');
      const fA = checkLicense({ cwd: dir, config: { mode: 'oss', tier: 1, rules: {} } });
      assert.ok(fA.some((f) => f.ruleId === 'license/non-osi-in-oss'), 'UNLICENSED in package.json must fail non-osi-in-oss');

      fs.writeFileSync(
        path.join(dir, 'package.json'),
        '{"license":"MIT"}\n',
        'utf8',
      );
      fs.writeFileSync(
        path.join(dir, 'LICENSE'),
        'SPDX-License-Identifier: MIT\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction.\nCommercial License - no rights are granted for production.\n',
        'utf8',
      );
      const fB = checkLicense({ cwd: dir, config: { mode: 'oss', tier: 1, rules: {} } });
      assert.ok(fB.some((f) => f.ruleId === 'license/non-osi-in-oss'), 'Mixed MIT + Commercial License clause must fail non-osi-in-oss');

      fs.writeFileSync(
        path.join(dir, 'LICENSE'),
        'SPDX-License-Identifier: MIT AND Apache-2.0\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction.\nApache License, Version 2.0\n',
        'utf8',
      );
      fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'REUSE.toml'),
        'version = 1\n\n[[annotations]]\npath = ["docs/**"]\nSPDX-License-Identifier = "CC-BY-4.0 AND LicenseRef-Commercial"\n',
        'utf8',
      );
      const fC = checkLicense({
        cwd: dir,
        config: { mode: 'oss', tier: 2, rules: { license: { multiArtifactPaths: { docs: 'CC-BY-4.0' } } } },
      });
      assert.ok(
        fC.some((f) => f.ruleId === 'license/non-osi-in-oss'),
        'REUSE.toml LicenseRef-Commercial must fail license/non-osi-in-oss',
      );
      assert.ok(
        fC.some((f) => f.ruleId === 'license/manifest-mismatch'),
        'package.json "MIT" must not silently match root "MIT AND Apache-2.0"',
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Slice 6: adapter execution safety and Windows CWD hijack mitigation', () => {
  it('supports --no-doctests CLI flag and prevents require=["doctest"] from executing under --changed-only or --no-doctests (#25)', () => {
    const parsed = parseArgs(['check', '--no-doctests', '--changed-only']);
    assert.equal(parsed.options['no-doctests'], true);

    const dir = makeTempDir('kaira-s6-doctest-');
    try {
      fs.writeFileSync(path.join(dir, 'Cargo.toml'), '[package]\nname="x"\nversion="0.1.0"\n', 'utf8');
      let execCount = 0;
      const execAdapter = (bin) => {
        if (bin === 'cargo') execCount++;
        return { exitCode: 0, stdout: '', stderr: '' };
      };

      const changedFindings = runAdapters({
        cwd: dir,
        config: { languages: ['rust'], require: ['doctest'] },
        targetFiles: ['README.md'],
        options: { 'changed-only': true },
        probeCommand: () => true,
        execAdapter,
      });
      assert.equal(execCount, 0, '--changed-only must skip doctests even if require includes doctest');
      assert.ok(changedFindings.some((f) => f.ruleId === 'adapter/doctest-rust' && f.status === 'skipped'));

      const noDoctestFindings = runAdapters({
        cwd: dir,
        config: { languages: ['rust'], require: ['doctest'] },
        targetFiles: ['README.md'],
        options: { 'no-doctests': true },
        probeCommand: () => true,
        execAdapter,
      });
      assert.equal(execCount, 0, '--no-doctests must skip doctests even if require includes doctest');
      assert.ok(noDoctestFindings.some((f) => f.ruleId === 'adapter/doctest-rust' && f.status === 'skipped'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refuses to probe or execute dummy adapter binaries placed inside target cwd (#27)', () => {
    const dir = makeTempDir('kaira-s6-win-cwd-');
    try {
      const dummyName = process.platform === 'win32' ? 'zizmor.exe' : 'zizmor';
      fs.writeFileSync(path.join(dir, dummyName), 'not-a-real-binary', 'utf8');
      if (process.platform === 'win32') {
        assert.equal(defaultProbeCommand('zizmor', dir), false);
        const res = defaultExecAdapter('zizmor', ['--version'], { cwd: dir });
        assert.equal(res.exitCode, 127);
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Slice 7: skills safety guardrails', () => {
  it('documents --no-doctests untrusted-repo safety in model-invoked skills and user-invocation confirmation in gated skills (#23, #24)', () => {
    for (const s of ['docs-drift-auditor', 'diataxis-doc-writer']) {
      const txt = fs.readFileSync(path.join(REPO_ROOT, 'skills', s, 'SKILL.md'), 'utf8');
      assert.match(txt, /--no-doctests/, `${s} must document --no-doctests for untrusted repositories`);
    }
    for (const s of ['adr-architect', 'license-advisor', 'release-changelog-curator', 'repo-bootstrapper', 'repo-security-hardener']) {
      const txt = fs.readFileSync(path.join(REPO_ROOT, 'skills', s, 'SKILL.md'), 'utf8');
      assert.match(txt, /disable-model-invocation:\s*true/);
      assert.match(txt, /explicit user request/i, `${s} must include body guardrail for clients ignoring disable-model-invocation`);
    }
  });
});

describe('Stage 3 review fixes: Standards, Spec, and Cross-Family catches', () => {
  it('catches inline with:{ref}, multiline on:[...], multiline ${{ }}, and multiline plain run/script scalars', () => {
    const dir = makeTempDir('kaira-r3-wf-');
    try {
      fs.mkdirSync(path.join(dir, '.github', 'workflows'), { recursive: true });
      const yml = [
        'on: [',
        '  pull_request_target',
        ']',
        'permissions: read-all',
        'jobs:',
        '  j:',
        '    steps:',
        '      - uses: actions/checkout@0123456789abcdef0123456789abcdef01234567',
        '        with: { ref: ${{ github.event.pull_request.head.ref }} }',
        '      - run: |',
        '          echo "${{',
        '            github.event.pull_request.title',
        '          }}"',
        '      - run: echo "hello"',
        '          && echo "${{ github.event.pull_request.body }}"',
        '      - uses: actions/github-script@0123456789abcdef0123456789abcdef01234567',
        '        with:',
        '          script: console.log("ok")',
        '            && console.log("${{ github.head_ref }}")',
      ].join('\n');
      fs.writeFileSync(path.join(dir, '.github', 'workflows', 'edge.yml'), yml, 'utf8');
      const findings = checkWorkflows({ cwd: dir, targetFiles: ['.github/workflows/edge.yml'] });
      assert.ok(
        findings.some((f) => f.ruleId === 'workflows/pull-request-target-checkout'),
        'expected inline with:{ref} checkout under multiline on:[pull_request_target]',
      );
      const exprs = findings.filter((f) => f.ruleId === 'workflows/untrusted-expression');
      assert.equal(exprs.length, 3, 'expected multiline ${{}}, multiline plain run, and multiline plain script findings');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('catches unmatched "[a](b" link prefixes and "<" placeholders in linear time', () => {
    const dir = makeTempDir('kaira-r3-redos-');
    try {
      const mdLinksPayload = '[a](b'.repeat(15_000);
      const mdTime = measureMs(() => {
        slugifyHeading(mdLinksPayload);
        extractMarkdownLinks(mdLinksPayload);
      });
      assert.ok(mdTime < 200, `extractMarkdownLinks/slugifyHeading took ${mdTime.toFixed(1)}ms`);

      fs.mkdirSync(path.join(dir, 'docs', 'compliance'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'docs', 'compliance', 'annex-vii-manifest.json'),
        JSON.stringify({
          releaseCommitSha: '0123456789abcdef0123456789abcdef01234567',
          sbomUri: '<'.repeat(25_000),
          wormRetentionUri: `https://example.com/${'<'.repeat(10_000)}`,
          retentionYears: 10,
          supportEndOfLifeDate: '2028-12-09',
        }),
        'utf8',
      );
      const compTime = measureMs(() =>
        checkCompliance({ cwd: dir, config: { mode: 'commercial', compliance: ['cra'] } }),
      );
      assert.ok(compTime < 200, `compliance hasPlaceholder took ${compTime.toFixed(1)}ms`);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('preserves immutable Date on combined ADR Status/Date bullets, body Status bullets, and archived Superseded links', () => {
    const dir = makeTempDir('kaira-r3-adr-');
    try {
      gitExec(['init', '-b', 'main'], dir);
      gitExec(['config', 'user.email', 'test@example.com'], dir);
      gitExec(['config', 'user.name', 'Test User'], dir);
      fs.mkdirSync(path.join(dir, 'docs', 'adr', 'superseded'), { recursive: true });

      const adr1 = [
        '# ADR-0001: Combined Header',
        '',
        '- **Status:** Accepted · **Date:** 2026-12-01',
        '',
        '## Notes',
        '- **Status:** body example',
        '',
      ].join('\n');
      const adr2 = [
        '# ADR-0002: Archived Decision',
        '',
        '- **Status:** Superseded by [ADR-0001](../0001-combined-header.md)',
        '',
        '## Context',
        'Archived.',
        '',
      ].join('\n');
      fs.writeFileSync(path.join(dir, 'docs', 'adr', '0001-combined-header.md'), adr1, 'utf8');
      fs.writeFileSync(path.join(dir, 'docs', 'adr', 'superseded', '0002-archived-decision.md'), adr2, 'utf8');
      runAdrCommand(['index'], {}, { cwd: dir, stdout: () => {} });
      gitExec(['add', '.'], dir);
      gitExec(['commit', '-m', 'init'], dir);

      fs.writeFileSync(
        path.join(dir, 'docs', 'adr', '0001-combined-header.md'),
        adr1.replace('2026-12-01', '2099-01-01').replace('body example', 'tampered body'),
        'utf8',
      );
      fs.writeFileSync(
        path.join(dir, 'docs', 'adr', 'superseded', '0002-archived-decision.md'),
        adr2.replace('0001-combined-header.md', '9999-other.md'),
        'utf8',
      );

      const findings = checkAdr({ cwd: dir, config: {}, options: { base: 'main' } });
      assert.ok(
        findings.some((f) => f.ruleId === 'adr/accepted-body-mutated' && f.file === 'docs/adr/0001-combined-header.md'),
        'mutating Date on combined Status/Date line or body Status bullet must fail immutability',
      );
      assert.ok(
        findings.some((f) => f.ruleId === 'adr/accepted-body-mutated' && f.file === 'docs/adr/superseded/0002-archived-decision.md'),
        'mutating archived ADR Superseded-by target must fail immutability',
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('catches /**/ zero-dir glob, real files under locks, nested references/**, trailing-dot hostnames, audience: internal docs, AND/OR parity, and .docguardignore leaks', async () => {
    const dir = makeTempDir('kaira-r3-misc-');
    try {
      // 1. CODEOWNERS real repo file + /**/ zero-dir match
      fs.mkdirSync(path.join(dir, '.github', 'workflows'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'skills', 's1'), { recursive: true });
      fs.writeFileSync(path.join(dir, '.github', 'PULL_REQUEST_TEMPLATE.md'), '# PR\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'skills', 's1', 'run.sh'), '#!/bin/sh\n', 'utf8');
      const locks = ['/.github/ @sec', '/.github/workflows/ @sec', '/AGENTS.md @sec', '/CLAUDE.md @sec', '/GEMINI.md @sec', '/skills/ @sec'].join('\n');
      for (const pat of ['PULL_REQUEST_TEMPLATE.md', '*.sh', '/.github/**/workflows/']) {
        fs.writeFileSync(path.join(dir, '.github', 'CODEOWNERS'), `${locks}\n${pat} @untrusted\n`, 'utf8');
        const cf = checkCodeowners({ cwd: dir });
        assert.ok(cf.some((f) => f.ruleId === 'codeowners/lock-overridden'), `expected lock-overridden for ${pat}`);
      }

      // 2. Nested references/**/*.md advisory scan
      fs.mkdirSync(path.join(dir, 'references', 'licensing'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'references', 'licensing', 'deep.md'), 'Hi\u200BThere\n', 'utf8');
      const adv = checkAdvisory({ cwd: dir, targetFiles: ['references/licensing/deep.md'] });
      assert.ok(adv.some((f) => f.ruleId === 'advisory/bidi-unicode'));

      // 3. Sentence-final period on internal hostname + audience: internal docs isolation + .docguardignore checkLeaks
      fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'README.md'), 'Runs on db01.prod.internal.\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'docs', 'secret-design.md'), '---\naudience: internal\ntitle: S\n---\nInternal\n', 'utf8');
      const lf = checkLeaks({ cwd: dir, config: { mode: 'open-core' }, targetFiles: ['README.md'] });
      assert.ok(lf.some((f) => f.ruleId === 'leaks/internal-hostname'), 'sentence-final trailing period must still match internal-hostname');
      const pf = checkCompliance({ cwd: dir, config: { mode: 'open-core', tier: 2, compliance: [], rules: {} } });
      assert.ok(pf.some((f) => f.ruleId === 'compliance/plane-isolation' && f.file === 'docs/secret-design.md'));

      // 4. MIT AND Apache-2.0 vs MIT OR Apache-2.0 + bare root LICENSE with REUSE LicenseRef-Commercial
      const licDir = makeTempDir('kaira-r3-lic-');
      try {
        fs.writeFileSync(
          path.join(licDir, 'LICENSE'),
          'SPDX-License-Identifier: MIT AND Apache-2.0\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction.\nApache License, Version 2.0\n',
          'utf8',
        );
        fs.writeFileSync(path.join(licDir, 'package.json'), '{"license":"MIT OR Apache-2.0"}\n', 'utf8');
        const mm = checkLicense({ cwd: licDir, config: { mode: 'oss', tier: 1, rules: {} } });
        assert.ok(mm.some((f) => f.ruleId === 'license/manifest-mismatch'), 'AND root must not match OR manifest');

        fs.rmSync(path.join(licDir, 'LICENSE'));
        fs.rmSync(path.join(licDir, 'package.json'));
        fs.mkdirSync(path.join(licDir, 'docs'), { recursive: true });
        fs.writeFileSync(
          path.join(licDir, 'REUSE.toml'),
          'version = 1\n\n[[annotations]]\npath = ["docs/**"]\nSPDX-License-Identifier = "LicenseRef-Commercial"\n',
          'utf8',
        );
        const reuseNoRoot = checkLicense({
          cwd: licDir,
          config: { mode: 'oss', tier: 2, rules: { license: { multiArtifactPaths: { docs: 'LicenseRef-Commercial' } } } },
        });
        assert.ok(reuseNoRoot.some((f) => f.ruleId === 'license/non-osi-in-oss'));
      } finally {
        fs.rmSync(licDir, { recursive: true, force: true });
      }

      // 5. .docguardignore cannot suppress checkLeaks + --require actionlint fails when workflow scope empty
      const ignDir = makeTempDir('kaira-r3-ign-');
      try {
        fs.writeFileSync(path.join(ignDir, '.doc-guard.json'), JSON.stringify({ mode: 'oss', tier: 1, bannedTerms: ['CANARY_LEAK'] }), 'utf8');
        fs.writeFileSync(path.join(ignDir, 'README.md'), 'CANARY_LEAK\n', 'utf8');
        fs.writeFileSync(path.join(ignDir, 'LICENSE'), 'MIT License\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction.\n', 'utf8');
        fs.writeFileSync(path.join(ignDir, 'SECURITY.md'), '# Sec\n', 'utf8');
        fs.writeFileSync(path.join(ignDir, 'CHANGELOG.md'), '# Ch\n', 'utf8');
        fs.writeFileSync(path.join(ignDir, '.docguardignore'), 'README.md\n', 'utf8');
        let jsonOut = '';
        await runCheckCommand(
          { format: 'json', require: 'actionlint' },
          { cwd: ignDir, stdout: (s) => { jsonOut += s; }, probeCommand: () => true, execAdapter: () => ({ exitCode: 0, stdout: '[]', stderr: '' }) },
        );
        const res = JSON.parse(jsonOut);
        assert.ok(res.findings.some((f) => f.ruleId === 'leaks/banned-term'));
        assert.ok(res.findings.some((f) => f.ruleId === 'adapter/required-missing' && /actionlint/.test(f.message)));
      } finally {
        fs.rmSync(ignDir, { recursive: true, force: true });
      }

      // 6. docs-drift-auditor --strict-freshness safety note
      const auditorTxt = fs.readFileSync(path.join(REPO_ROOT, 'skills', 'docs-drift-auditor', 'SKILL.md'), 'utf8');
      assert.match(auditorTxt, /--strict-freshness[^\n]*--no-doctests/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects NUL-byte paths and handles ENOTDIR and ENAMETOOLONG probes cleanly in containment and links', () => {
    const dir = makeTempDir('kaira-posix-edge-');
    try {
      assert.equal(resolveContainedPath(dir, 'foo\0bar'), null);
      const longSegment = `${'a'.repeat(300)}.md`;
      fs.writeFileSync(path.join(dir, 'README.md'), `# Root\n\n[file-sub](README.md/sub.md)\n[too-long](./${longSegment})\n`, 'utf8');
      const linkFindings = checkLinks({ cwd: dir, targetFiles: ['README.md'] });
      assert.equal(linkFindings.filter((f) => f.ruleId === 'docs/broken-link').length, 2);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
