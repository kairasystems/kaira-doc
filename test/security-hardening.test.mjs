import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { runAdapters } from '../src/adapters/runner.mjs';
import { runCli } from '../src/cli.mjs';
import { loadIgnoreMatchers } from '../src/config.mjs';
import { EXIT_ERROR, EXIT_VIOLATION, OperationalError } from '../src/findings.mjs';
import { parseFrontmatter } from '../src/parsers/frontmatter.mjs';
import { parseRootManifestLicenses } from '../src/parsers/manifests.mjs';
import { parseSpdxExpression } from '../src/parsers/spdx.mjs';
import { checkCodeowners } from '../src/checks/codeowners.mjs';
import { checkCompliance } from '../src/checks/compliance.mjs';
import { checkLicense } from '../src/checks/license.mjs';
import { checkWorkflows } from '../src/checks/workflows.mjs';
import { assertContainedRealpath, resolveContainedPath } from '../src/utils.mjs';
import { exportSkills } from '../scripts/export-skills.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeTempDir(prefix = 'kaira-sec-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeDirLink(targetDir, linkPath) {
  fs.symlinkSync(targetDir, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
}

function createIo() {
  let out = '';
  let err = '';
  return {
    stdout: (s) => {
      out += s;
    },
    stderr: (s) => {
      err += s;
    },
    getOut: () => out,
    getErr: () => err,
  };
}

function gitExec(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

describe('security hardening: option injection, symlink containment, and execution safety', () => {
  it('blocks argument injection via leading-dash filenames, unanchored workflow paths, unknown require entries, and --base flags', async () => {
    const dir = makeTempDir();
    try {
      gitExec(['init', '-b', 'main'], dir);
      gitExec(['config', 'user.email', 'test@example.com'], dir);
      gitExec(['config', 'user.name', 'Test User'], dir);
      fs.writeFileSync(path.join(dir, 'README.md'), '# Demo\n', 'utf8');
      gitExec(['add', 'README.md'], dir);
      gitExec(['commit', '-m', 'init'], dir);

      const execCalls = [];
      const probed = [];
      const findings = runAdapters({
        cwd: dir,
        config: { languages: ['unknown-lang'], require: ['evil-binary', 'doctest'] },
        targetFiles: ['-config=evil.md', 'nested/.github/workflows/evil.yml', '.github/workflows/ci.yml'],
        options: { base: 'main', 'no-doctests': true },
        probeCommand: (cmd) => {
          probed.push(cmd);
          return true;
        },
        execAdapter: (binary, args) => {
          execCalls.push({ binary, args });
          return { exitCode: 0, stdout: '[]', stderr: '' };
        },
      });

      assert.equal(probed.includes('evil-binary'), false);
      assert.ok(findings.some((f) => f.ruleId === 'adapter/required-missing' && /evil-binary/.test(f.message)));
      assert.ok(findings.some((f) => f.ruleId === 'adapter/required-missing' && /doctest/.test(f.message)));

      const valeCall = execCalls.find((c) => c.binary === 'vale');
      assert.ok(valeCall);
      assert.ok(valeCall.args.includes('--'));
      assert.ok(valeCall.args.includes('./-config=evil.md'));

      const actionlintCall = execCalls.find((c) => c.binary === 'actionlint');
      assert.ok(actionlintCall);
      assert.ok(actionlintCall.args.includes('.github/workflows/ci.yml'));
      assert.equal(actionlintCall.args.includes('nested/.github/workflows/evil.yml'), false);

      const ioBadBase = createIo();
      const badCode = await runCli(['check', '--base', '--upload-pack=evil'], {
        cwd: dir,
        stdout: ioBadBase.stdout,
        stderr: ioBadBase.stderr,
        probeCommand: () => false,
      });
      assert.equal(badCode, EXIT_ERROR);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('allows filenames starting with .. inside root while blocking symlink escapes and dangling links in exportSkills and adr', async () => {
    const dir = makeTempDir();
    const outside = makeTempDir('kaira-outside-');
    try {
      fs.writeFileSync(path.join(dir, '..notes.md'), '# Notes\n', 'utf8');
      assert.equal(
        resolveContainedPath(dir, '..notes.md'),
        path.resolve(dir, '..notes.md'),
      );

      const linkedDir = path.join(dir, 'linked-out');
      makeDirLink(outside, linkedDir);
      assert.equal(assertContainedRealpath(dir, path.join(linkedDir, 'secret.json')), null);

      const danglingDir = path.join(dir, 'dangling-out');
      const goneTarget = path.join(outside, 'gone');
      fs.mkdirSync(goneTarget);
      makeDirLink(goneTarget, danglingDir);
      fs.rmSync(goneTarget, { recursive: true, force: true });
      assert.equal(assertContainedRealpath(dir, path.join(danglingDir, 'file.txt')), null);

      const targetDest = path.join(outside, 'export-target');
      const danglingSkillDir = path.join(targetDest, '.agents', 'skills', 'adr-architect');
      fs.mkdirSync(path.dirname(danglingSkillDir), { recursive: true });
      const goneSkillTarget = path.join(outside, 'gone-skill');
      fs.mkdirSync(goneSkillTarget);
      makeDirLink(goneSkillTarget, danglingSkillDir);
      fs.rmSync(goneSkillTarget, { recursive: true, force: true });

      assert.throws(
        () =>
          exportSkills({
            sourceRoot: REPO_ROOT,
            targetRoot: targetDest,
            clients: ['agents'],
            skills: ['adr-architect'],
            clean: false,
          }),
        /symbolic link/i,
      );

      fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
      const adrLink = path.join(dir, 'docs', 'adr');
      makeDirLink(outside, adrLink);
      const ioAdr = createIo();
      const adrCode = await runCli(['adr', 'new', 'Escape Test'], {
        cwd: dir,
        stdout: ioAdr.stdout,
        stderr: ioAdr.stderr,
      });
      assert.equal(adrCode, EXIT_ERROR);
      assert.equal(fs.existsSync(path.join(outside, '0001-escape-test.md')), false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
});

describe('security hardening: ReDoS, prototype keys, CODEOWNERS, workflows, SOC 2, and SPDX/license fixes', () => {
  it('handles pathological wildcard patterns linearly without ReDoS and blocks __proto__ frontmatter keys', () => {
    const dir = makeTempDir();
    try {
      const evilPattern = `${'*'.repeat(20)}a${'*'.repeat(20)}b`;
      fs.writeFileSync(path.join(dir, '.docguardignore'), `${evilPattern}\n::GLOBSTAR::\n`, 'utf8');
      const isIgnored = loadIgnoreMatchers(dir);
      const start = performance.now();
      assert.equal(isIgnored(`${'a'.repeat(40)}c`), false);
      assert.equal(isIgnored('literal/file.md'), false);
      assert.ok(performance.now() - start < 250);

      const protoFm = parseFrontmatter('---\n__proto__:\n  - admin\n---\n# Doc\n');
      assert.equal(protoFm.data, null);
      assert.match(protoFm.error, /Forbidden prototype key/i);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('catches CODEOWNERS directory subpath overrides and ignores .docguardignore in SOC 2 CODEOWNERS validation', () => {
    const dir = makeTempDir();
    try {
      fs.mkdirSync(path.join(dir, '.github'), { recursive: true });
      fs.writeFileSync(path.join(dir, '.docguardignore'), '.github/CODEOWNERS\n', 'utf8');
      fs.writeFileSync(
        path.join(dir, '.github', 'CODEOWNERS'),
        [
          '/.github/ @sec',
          '/.github/workflows/ @sec',
          '/AGENTS.md @core',
          '/CLAUDE.md @core',
          '/GEMINI.md @core',
          '/skills/ @core',
          '/.github/workflows/release.yml @attacker',
          '',
        ].join('\n'),
        'utf8',
      );

      const coFindings = checkCodeowners({ cwd: dir });
      assert.ok(coFindings.some((f) => f.ruleId === 'codeowners/lock-overridden' && /release\.yml/.test(f.message)));

      fs.writeFileSync(path.join(dir, '.github', 'CODEOWNERS'), '* @anyone\n', 'utf8');
      const soc2Findings = checkCompliance({
        cwd: dir,
        config: { mode: 'commercial', tier: 2, compliance: ['soc2'] },
        isIgnored: loadIgnoreMatchers(dir),
      });
      assert.ok(soc2Findings.some((f) => f.ruleId === 'compliance/soc2-codeowners-locks'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('detects quoted "on", with-before-uses, github.head_ref, run: |2, escaped quotes, and quoted write-all in workflows', () => {
    const dir = makeTempDir();
    try {
      fs.mkdirSync(path.join(dir, '.github', 'workflows'), { recursive: true });
      const wfRel = '.github/workflows/hard.yml';
      fs.writeFileSync(
        path.join(dir, wfRel),
        [
          'name: Bypass Test',
          '"on":',
          '  pull_request_target:',
          'permissions: "write-all"',
          'jobs:',
          '  build:',
          '    runs-on: ubuntu-latest',
          '    steps:',
          '      - with:',
          '          ref: ${{ github.head_ref }}',
          '        uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683',
          '      - run: |2',
          '          echo "escaped \\" # ${{ github.event.issue.title }}"',
          '        env:',
          '          SAFE: ok',
          '',
        ].join('\n'),
        'utf8',
      );

      const findings = checkWorkflows({ cwd: dir, targetFiles: [wfRel] });
      const rules = new Set(findings.map((f) => f.ruleId));
      assert.ok(rules.has('workflows/excessive-permissions'));
      assert.ok(rules.has('workflows/pull-request-target-checkout'));
      assert.ok(rules.has('workflows/untrusted-expression'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('enforces SPDX depth/token caps, AST operator/exception parity, non-bare subtree licenses, and block-scoped POM parsing', () => {
    const deepExpr = `${'('.repeat(20)}MIT${')'.repeat(20)}`;
    const deepRes = parseSpdxExpression(deepExpr);
    assert.equal(deepRes.ok, false);
    assert.match(deepRes.error, /nesting depth/i);

    const dir = makeTempDir();
    try {
      fs.writeFileSync(
        path.join(dir, 'package.json'),
        JSON.stringify({ name: 'demo', license: 'MIT AND Apache-2.0' }),
        'utf8',
      );
      const opMismatch = checkLicense({
        cwd: dir,
        config: { mode: 'oss', tier: 1, rules: { license: { expected: 'MIT OR Apache-2.0' } } },
      });
      assert.ok(opMismatch.some((f) => f.ruleId === 'license/manifest-mismatch'));

      fs.rmSync(path.join(dir, 'package.json'));
      fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'docs', 'LICENSE'),
        'Unrecognized custom prose without a valid license declaration\n',
        'utf8',
      );
      const badSubtree = checkLicense({
        cwd: dir,
        config: {
          mode: 'oss',
          tier: 1,
          rules: { license: { multiArtifactPaths: { 'docs/': 'CC-BY-4.0' } } },
        },
      });
      assert.ok(badSubtree.some((f) => f.ruleId === 'license/multi-artifact-missing'));

      fs.writeFileSync(
        path.join(dir, 'pom.xml'),
        [
          '<project>',
          '  <licenses>',
          '    <license><url>https://example.invalid</url></license>',
          '    <license><name>The Apache Software License, Version 2.0</name></license>',
          '  </licenses>',
          '</project>',
          '',
        ].join('\n'),
        'utf8',
      );
      const pom = parseRootManifestLicenses(dir);
      assert.equal(pom[0].expression, 'Apache-2.0');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
