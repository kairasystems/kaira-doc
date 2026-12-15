import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { execFileSync } from 'node:child_process';
import {
  EXIT_CLEAN,
  EXIT_ERROR,
  EXIT_VIOLATION,
  createFinding,
  computeFindingFingerprint,
  formatFindings,
} from '../src/findings.mjs';
import { ConfigError, loadConfig, loadIgnoreMatchers, validateConfig } from '../src/config.mjs';
import { runCli } from '../src/cli.mjs';
import { OPTIONAL_ADAPTERS, runAdapters } from '../src/adapters/runner.mjs';
import { resolveSafeExecutable, resolveWindowsCmdShim } from '../src/utils.mjs';
import { loadLicenseCatalog } from '../src/parsers/spdx.mjs';
import { renderActionOutputs } from '../scripts/render-action-outputs.mjs';

function makeTempDir(prefix = 'kaira-eco-') {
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

describe('Slice 1: GitHub-compliant SARIF 2.1.0, formatters, and fingerprints', () => {
  it('emits SARIF 2.1.0 with automationDetails, kaira/v1 fingerprints, remediation, and fallback locations for file=null', () => {
    const repoFinding = createFinding({
      ruleId: 'adapter/required-missing',
      severity: 'error',
      message: 'Required adapter missing',
      file: null,
      remediation: 'Install adapter or remove from require.',
    });
    const fileFinding = createFinding({
      ruleId: 'core/no-utf8-bom',
      severity: 'error',
      message: 'BOM found',
      file: 'README.md',
      line: 1,
      remediation: 'Save without BOM.',
    });

    const fp = computeFindingFingerprint(fileFinding);
    assert.match(fp, /^[0-9a-f]{32}$/);
    assert.equal(fp, computeFindingFingerprint(fileFinding));

    const sarif = JSON.parse(formatFindings([repoFinding, fileFinding], { format: 'sarif', version: '0.3.0' }));
    const run = sarif.runs[0];
    assert.equal(run.automationDetails.id, 'kaira-doc/');
    assert.equal(run.tool.driver.informationUri, 'https://github.com/kairasystems/kaira-doc');
    assert.equal(run.results.length, 2);

    const r0 = run.results[0];
    assert.ok(Array.isArray(r0.locations) && r0.locations.length === 1);
    assert.equal(r0.locations[0].physicalLocation.artifactLocation.uriBaseId, '%SRCROOT%');
    assert.equal(r0.partialFingerprints['kaira/v1'], computeFindingFingerprint(repoFinding));
    assert.equal(r0.properties.remediation, 'Install adapter or remove from require.');
    assert.equal(typeof r0.ruleIndex, 'number');

    const r1 = run.results[1];
    assert.equal(r1.locations[0].physicalLocation.artifactLocation.uri, 'README.md');
    assert.equal(r1.locations[0].physicalLocation.artifactLocation.uriBaseId, '%SRCROOT%');
  });

  it('supports markdown, github annotation, and quietSkipped text formats', () => {
    const findings = [
      createFinding({
        ruleId: 'core/no-utf8-bom',
        severity: 'error',
        message: 'UTF-8 BOM detected',
        file: 'README.md',
        line: 1,
        column: 1,
        remediation: 'Strip BOM',
      }),
      createFinding({
        ruleId: 'adapter/vale',
        severity: 'note',
        message: 'Optional adapter skipped',
        status: 'skipped',
      }),
    ];

    const md = formatFindings(findings, { format: 'markdown', version: '0.3.0' });
    assert.match(md, /doc-guard/i);
    assert.match(md, /core\/no-utf8-bom/);
    assert.match(md, /README\.md:1/);

    const gh = formatFindings(findings, { format: 'github', version: '0.3.0' });
    assert.match(gh, /^::error file=README\.md,line=1,col=1::\[core\/no-utf8-bom\] UTF-8 BOM detected$/m);

    const quiet = formatFindings(findings, { format: 'text', quietSkipped: true });
    assert.equal(quiet.includes('[skipped]'), false);
    assert.match(quiet, /1 skipped/);
  });
});

describe('Slice 1: .kaira.json fallback, .kaira/ignore, --capabilities, --out, --exclude-rules, and --baseline', () => {
  it('loads doc config from .kaira.json when .doc-guard.json is absent and honors .kaira/ignore', () => {
    const dir = makeTempDir('kaira-cfg-');
    try {
      fs.writeFileSync(
        path.join(dir, '.kaira.json'),
        JSON.stringify({ doc: { mode: 'commercial', tier: 2, compliance: ['osps'] } }, null, 2),
        'utf8',
      );
      fs.mkdirSync(path.join(dir, '.kaira'), { recursive: true });
      fs.writeFileSync(path.join(dir, '.kaira', 'ignore'), 'generated/\n', 'utf8');

      const loaded = loadConfig(dir);
      assert.equal(loaded.exists, true);
      assert.equal(loaded.source, '.kaira.json');
      assert.equal(loaded.config.mode, 'commercial');
      assert.equal(loaded.config.tier, 2);
      assert.deepEqual(loaded.config.compliance, ['osps']);

      const isIgnored = loadIgnoreMatchers(dir);
      assert.equal(isIgnored('generated/out.md'), true);
      assert.equal(isIgnored('docs/guide.md'), false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('supports --capabilities, --out, --exclude-rules, and --update-baseline / --baseline ratcheting', async () => {
    const dir = makeTempDir('kaira-cli-');
    try {
      fs.writeFileSync(path.join(dir, '.doc-guard.json'), JSON.stringify({ mode: 'oss', tier: 1 }), 'utf8');
      fs.writeFileSync(path.join(dir, 'README.md'), '# Demo\n\nQuickstart.\n', 'utf8');

      const capIo = createIo();
      const capCode = await runCli(['--capabilities'], { cwd: dir, ...capIo });
      assert.equal(capCode, EXIT_CLEAN);
      const cap = JSON.parse(capIo.getOut());
      assert.equal(cap.protocol, 'kaira-spoke/v1');
      assert.equal(cap.tool, 'doc-guard');

      const outIo = createIo();
      const outCode = await runCli(
        ['check', '--format', 'sarif', '--out', '.kaira/reports/doc.sarif.json'],
        { cwd: dir, ...outIo, probeCommand: () => false },
      );
      assert.equal(outCode, EXIT_VIOLATION);
      const sarifFile = path.join(dir, '.kaira', 'reports', 'doc.sarif.json');
      assert.equal(fs.existsSync(sarifFile), true);
      const parsedSarif = JSON.parse(fs.readFileSync(sarifFile, 'utf8'));
      assert.equal(parsedSarif.runs[0].automationDetails.id, 'kaira-doc/');

      const exclIo = createIo();
      const exclCode = await runCli(
        ['check', '--format', 'json', '--exclude-rules', 'matrix/*'],
        { cwd: dir, ...exclIo, probeCommand: () => false },
      );
      assert.equal(exclCode, EXIT_CLEAN);

      const upIo = createIo();
      await runCli(
        ['check', '--update-baseline', '--baseline', '.kaira/doc-baseline.json', '--format', 'json'],
        { cwd: dir, ...upIo, probeCommand: () => false },
      );
      assert.equal(fs.existsSync(path.join(dir, '.kaira', 'doc-baseline.json')), true);

      const baseIo = createIo();
      const baseCode = await runCli(
        ['check', '--baseline', '.kaira/doc-baseline.json', '--format', 'json'],
        { cwd: dir, ...baseIo, probeCommand: () => false },
      );
      assert.equal(baseCode, EXIT_CLEAN);
      const baseReport = JSON.parse(baseIo.getOut());
      assert.ok(baseReport.findings.some((f) => f.severity === 'note' && f.message.startsWith('[baselined] ')));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Slice 1: adapters (rumdl/cspell/pinact/reuse, zizmor row 0, local bins, Windows .cmd shim)', () => {
  it('registers modern optional adapters and preserves zizmor line 1 (row 0)', () => {
    for (const tool of ['rumdl', 'cspell', 'pinact', 'reuse']) {
      assert.ok(OPTIONAL_ADAPTERS.includes(tool), `Expected ${tool} in OPTIONAL_ADAPTERS`);
    }

    const dir = makeTempDir('kaira-ziz-');
    try {
      const findings = runAdapters({
        cwd: dir,
        config: { languages: [] },
        targetFiles: ['.github/workflows/ci.yml'],
        probeCommand: (cmd) => cmd === 'zizmor',
        execAdapter: () => ({
          exitCode: 1,
          stdout: JSON.stringify([
            {
              ident: 'unpinned-uses',
              desc: 'Unpinned action',
              determinations: { severity: 'high' },
              locations: [
                {
                  symbolic: { key: { Local: { given_path: '.github/workflows/ci.yml' } } },
                  concrete: { location: { start_point: { row: 0, col: 0 } } },
                },
              ],
            },
          ]),
          stderr: '',
          spawnError: null,
        }),
      });
      const hit = findings.find((f) => f.ruleId === 'adapter/zizmor');
      assert.ok(hit);
      assert.equal(hit.line, 1);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('resolves Windows npm .cmd shims to their contained JS script and gates local bins behind allowLocalBins', () => {
    const dir = makeTempDir('kaira-shim-');
    try {
      const binDir = path.join(dir, 'node_modules', '.bin');
      const pkgDir = path.join(dir, 'node_modules', 'demo-tool');
      fs.mkdirSync(binDir, { recursive: true });
      fs.mkdirSync(pkgDir, { recursive: true });
      const jsTarget = path.join(pkgDir, 'cli.js');
      fs.writeFileSync(jsTarget, 'console.log("ok");\n', 'utf8');
      const cmdShim = path.join(binDir, 'demo-tool.cmd');
      fs.writeFileSync(
        cmdShim,
        '@ECHO off\r\n"%_prog%"  "%dp0%\\..\\demo-tool\\cli.js" %*\r\n',
        'utf8',
      );
      fs.writeFileSync(path.join(dir, 'demo-tool.exe'), 'fake', 'utf8');

      assert.equal(resolveWindowsCmdShim(cmdShim), fs.realpathSync(jsTarget));
      assert.equal(resolveSafeExecutable('demo-tool', dir), null, 'allowLocalBins=false must block repo binaries');
      if (process.platform === 'win32') {
        assert.equal(resolveSafeExecutable('demo-tool', dir, { allowLocalBins: true }), fs.realpathSync(cmdShim));
      } else {
        fs.chmodSync(jsTarget, 0o755);
        const posixLink = path.join(binDir, 'demo-tool');
        fs.symlinkSync(path.relative(binDir, jsTarget), posixLink);
        assert.equal(resolveSafeExecutable('demo-tool', dir, { allowLocalBins: true }), fs.realpathSync(jsTarget));
      }

      const escapeJs = path.join(dir, 'escape.js');
      fs.writeFileSync(escapeJs, 'console.log("escape");\n', 'utf8');
      const evilShim = path.join(binDir, 'evil-tool.cmd');
      fs.writeFileSync(evilShim, '@ECHO off\r\n"%_prog%"  "%dp0%\\..\\..\\escape.js" %*\r\n', 'utf8');
      assert.equal(resolveWindowsCmdShim(evilShim), null);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects malformed .kaira.json and baseline schemas, forwards --local-bins in doctor, and skips oasdiff for new specs', async () => {
    const dir = makeTempDir('kaira-bounds-');
    try {
      fs.writeFileSync(path.join(dir, '.kaira.json'), '[]\n', 'utf8');
      assert.throws(() => loadConfig(dir), ConfigError);

      fs.writeFileSync(path.join(dir, '.kaira.json'), JSON.stringify({ doc: 'bad' }), 'utf8');
      assert.throws(() => loadConfig(dir), ConfigError);

      fs.rmSync(path.join(dir, '.kaira.json'));
      fs.writeFileSync(path.join(dir, '.doc-guard.json'), JSON.stringify({ mode: 'oss', tier: 1 }), 'utf8');
      fs.mkdirSync(path.join(dir, '.kaira'), { recursive: true });
      fs.writeFileSync(path.join(dir, '.kaira', 'ignore'), 'dist/\n', 'utf8');

      fs.writeFileSync(path.join(dir, '.kaira', 'null-base.json'), JSON.stringify({ fingerprints: null }), 'utf8');
      const nullIo = createIo();
      assert.equal(
        await runCli(['check', '--baseline', '.kaira/null-base.json', '--format', 'json'], { cwd: dir, ...nullIo, probeCommand: () => false }),
        EXIT_ERROR,
      );

      fs.writeFileSync(path.join(dir, '.kaira', 'arr-base.json'), JSON.stringify({ fingerprints: [] }), 'utf8');
      const arrIo = createIo();
      assert.equal(
        await runCli(['check', '--baseline', '.kaira/arr-base.json', '--format', 'json'], { cwd: dir, ...arrIo, probeCommand: () => false }),
        EXIT_ERROR,
      );

      let sawAllowLocalBins = false;
      const docIo = createIo();
      const docCode = await runCli(['doctor', '--local-bins', '--format', 'json'], {
        cwd: dir,
        ...docIo,
        probeCommand: (_cmd, _cwd, opts) => {
          if (opts?.allowLocalBins) sawAllowLocalBins = true;
          return false;
        },
      });
      assert.equal(docCode, EXIT_CLEAN);
      assert.equal(sawAllowLocalBins, true);
      const docReport = JSON.parse(docIo.getOut());
      assert.equal(docReport.ignoreFile.exists, true);
      assert.ok(docReport.ignoreFile.sources.includes('.kaira/ignore'));

      execFileSync('git', ['init', '-b', 'main'], { cwd: dir, stdio: 'ignore' });
      execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'ignore' });
      execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir, stdio: 'ignore' });
      fs.writeFileSync(path.join(dir, 'README.md'), '# Repo\n', 'utf8');
      execFileSync('git', ['add', 'README.md'], { cwd: dir, stdio: 'ignore' });
      execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, stdio: 'ignore' });
      fs.writeFileSync(path.join(dir, 'openapi.yaml'), 'openapi: 3.0.0\n', 'utf8');

      let oasExecuted = false;
      const oasFindings = runAdapters({
        cwd: dir,
        config: { languages: [] },
        targetFiles: ['openapi.yaml'],
        options: { base: 'main' },
        probeCommand: (cmd) => cmd === 'oasdiff',
        execAdapter: () => {
          oasExecuted = true;
          return { exitCode: 0, stdout: '', stderr: '' };
        },
      });
      assert.equal(oasExecuted, false);
      assert.ok(oasFindings.some((f) => f.ruleId === 'adapter/oasdiff' && f.status === 'skipped'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('has 100% SPDX catalog fingerprint coverage and renders single-pass action outputs', () => {
    const catalog = loadLicenseCatalog();
    const empty = catalog.licenses.filter((entry) => !Array.isArray(entry.fingerprints) || entry.fingerprints.length === 0);
    assert.equal(empty.length, 0, `Expected 0 empty fingerprints, found: ${empty.map((e) => e.id).join(', ')}`);

    const dir = makeTempDir('kaira-action-');
    try {
      const resultsPath = path.join(dir, 'results.json');
      const summaryPath = path.join(dir, 'summary.md');
      fs.writeFileSync(
        resultsPath,
        JSON.stringify({
          version: '0.3.0',
          findings: [createFinding({ ruleId: 'docs/test', severity: 'warning', message: 'Sample', file: 'README.md', line: 2 })],
        }),
        'utf8',
      );
      const io = createIo();
      renderActionOutputs({
        resultsPath,
        cwd: dir,
        sarifFile: '.kaira/reports/action.sarif.json',
        annotations: true,
        stepSummary: true,
        stepSummaryPath: summaryPath,
        stdout: io.stdout,
      });
      assert.equal(fs.existsSync(path.join(dir, '.kaira', 'reports', 'action.sarif.json')), true);
      assert.match(io.getOut(), /::warning file=README\.md,line=2::\[docs\/test\] Sample/);
      assert.match(fs.readFileSync(summaryPath, 'utf8'), /doc-guard Verification Summary/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
