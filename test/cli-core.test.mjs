import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  EXIT_CLEAN,
  EXIT_VIOLATION,
  EXIT_ERROR,
  OperationalError,
  createFinding,
  resolveExitCode,
  formatFindings,
} from '../src/findings.mjs';
import {
  DEFAULT_CONFIG,
  ConfigError,
  validateConfig,
  loadConfig,
  loadIgnoreMatchers,
  detectConstraintsFile,
} from '../src/config.mjs';
import { runCli } from '../src/cli.mjs';

function makeTempDir(prefix = 'kaira-doc-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('findings model and formatters', () => {
  it('exports standard 0/1/2 exit codes and normalizes findings with POSIX paths', () => {
    assert.equal(EXIT_CLEAN, 0);
    assert.equal(EXIT_VIOLATION, 1);
    assert.equal(EXIT_ERROR, 2);

    const finding = createFinding({
      ruleId: 'core/no-utf8-bom',
      severity: 'error',
      message: 'File must not start with a UTF-8 BOM',
      file: 'docs\\guide\\intro.md',
      line: 1,
      remediation: 'Save the file as BOM-free UTF-8.',
    });

    assert.deepEqual(finding, {
      ruleId: 'core/no-utf8-bom',
      severity: 'error',
      message: 'File must not start with a UTF-8 BOM',
      file: 'docs/guide/intro.md',
      line: 1,
      column: null,
      remediation: 'Save the file as BOM-free UTF-8.',
      status: 'fail',
    });
  });

  it('resolves exit 0 for clean/warning-only/skipped findings and exit 1 for errors', () => {
    assert.equal(resolveExitCode([]), EXIT_CLEAN);
    assert.equal(
      resolveExitCode([
        createFinding({ ruleId: 'docs/freshness', severity: 'warning', message: 'Stale doc' }),
        createFinding({ ruleId: 'adapter/vale', severity: 'note', message: 'Skipped', status: 'skipped' }),
      ]),
      EXIT_CLEAN,
    );
    assert.equal(
      resolveExitCode([
        createFinding({ ruleId: 'docs/freshness', severity: 'warning', message: 'Stale doc' }),
        createFinding({ ruleId: 'core/no-utf8-bom', severity: 'error', message: 'BOM detected' }),
      ]),
      EXIT_VIOLATION,
    );
  });

  it('formats findings as text, json, and SARIF 2.1.0, and throws OperationalError on unknown format', () => {
    const findings = [
      createFinding({
        ruleId: 'core/no-utf8-bom',
        severity: 'error',
        message: 'UTF-8 BOM detected',
        file: 'README.md',
        line: 1,
      }),
      createFinding({
        ruleId: 'adapter/vale',
        severity: 'note',
        message: 'Optional adapter not installed',
        status: 'skipped',
      }),
    ];

    const textOut = formatFindings(findings, { format: 'text', version: '0.1.0' });
    assert.match(textOut, /core\/no-utf8-bom/);
    assert.match(textOut, /README\.md:1/);

    const jsonOut = JSON.parse(formatFindings(findings, { format: 'json', version: '0.1.0' }));
    assert.equal(jsonOut.exitCode, EXIT_VIOLATION);
    assert.equal(jsonOut.summary.errors, 1);
    assert.equal(jsonOut.summary.skipped, 1);
    assert.equal(jsonOut.findings.length, 2);

    const sarif = JSON.parse(formatFindings(findings, { format: 'sarif', version: '0.1.0' }));
    assert.equal(
      sarif.$schema,
      'https://raw.githubusercontent.com/oasis-tcs/sarif-spec/main/Schemata/sarif-schema-2.1.0.json',
    );
    assert.equal(sarif.version, '2.1.0');
    assert.equal(sarif.runs[0].tool.driver.name, 'doc-guard');
    assert.equal(sarif.runs[0].tool.driver.version, '0.1.0');
    assert.equal(sarif.runs[0].results.length, 1);
    assert.equal(sarif.runs[0].results[0].ruleId, 'core/no-utf8-bom');
    assert.equal(sarif.runs[0].results[0].level, 'error');
    assert.equal(
      sarif.runs[0].results[0].locations[0].physicalLocation.artifactLocation.uri,
      'README.md',
    );
    assert.equal(
      sarif.runs[0].results[0].locations[0].physicalLocation.region.startLine,
      1,
    );

    assert.throws(
      () => formatFindings(findings, { format: 'xml' }),
      OperationalError,
    );
  });
});

describe('config, .docguardignore, and CONSTRAINTS.md detection', () => {
  it('validates DEFAULT_CONFIG and rejects invalid mode, tier, compliance, or array fields', () => {
    const clean = validateConfig({
      mode: 'commercial',
      tier: 2,
      languages: ['typescript'],
      compliance: ['cra', 'soc2'],
      require: ['lychee'],
      bannedTerms: ['internal.corp'],
    });
    assert.equal(clean.mode, 'commercial');
    assert.equal(clean.tier, 2);
    assert.deepEqual(clean.compliance, ['cra', 'soc2']);
    assert.deepEqual(DEFAULT_CONFIG.compliance, []);

    assert.throws(() => validateConfig({ mode: 'enterprise' }), ConfigError);
    assert.throws(() => validateConfig({ tier: 0 }), ConfigError);
    assert.throws(() => validateConfig({ tier: 4 }), ConfigError);
    assert.throws(() => validateConfig({ tier: '2' }), ConfigError);
    assert.throws(() => validateConfig({ compliance: ['hipaa'] }), ConfigError);
    assert.throws(() => validateConfig({ languages: 'typescript' }), ConfigError);
    assert.throws(() => validateConfig({ require: 'vale' }), ConfigError);
    assert.throws(() => validateConfig({ bannedTerms: 'secret' }), ConfigError);
  });

  it('loads defaults when .doc-guard.json is absent, parses valid JSON, and rejects malformed JSON', () => {
    const dir = makeTempDir();
    try {
      const absent = loadConfig(dir);
      assert.equal(absent.exists, false);
      assert.deepEqual(absent.config, DEFAULT_CONFIG);

      fs.writeFileSync(
        path.join(dir, '.doc-guard.json'),
        JSON.stringify({ mode: 'open-core', tier: 3, compliance: ['soc2'] }),
        'utf8',
      );
      const loaded = loadConfig(dir);
      assert.equal(loaded.exists, true);
      assert.equal(loaded.config.mode, 'open-core');
      assert.equal(loaded.config.tier, 3);
      assert.deepEqual(loaded.config.compliance, ['soc2']);

      fs.writeFileSync(path.join(dir, '.doc-guard.json'), '{ bad json', 'utf8');
      assert.throws(() => loadConfig(dir), ConfigError);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('matches .docguardignore comments, globs, and directory prefixes, and detects CONSTRAINTS.md', () => {
    const dir = makeTempDir();
    try {
      assert.equal(detectConstraintsFile(dir).exists, false);
      fs.writeFileSync(path.join(dir, 'CONSTRAINTS.md'), '# Constraints\n', 'utf8');
      assert.equal(detectConstraintsFile(dir).exists, true);

      fs.writeFileSync(
        path.join(dir, '.docguardignore'),
        '# comment\n\ndist/\n*.generated.md\ndocs/legacy/**\n',
        'utf8',
      );
      const isIgnored = loadIgnoreMatchers(dir);
      assert.equal(isIgnored('dist/bundle.js'), true);
      assert.equal(isIgnored('api.generated.md'), true);
      assert.equal(isIgnored('docs\\legacy\\old\\page.md'), true);
      assert.equal(isIgnored('docs/guide.md'), false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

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

describe('doc-guard init command', () => {
  it('writes BOM-free LF .doc-guard.json with explicit mode/tier/languages and keeps compliance empty by default', async () => {
    const dir = makeTempDir();
    try {
      const io = createIo();
      const code = await runCli(
        ['init', '--mode', 'commercial', '--tier', '2', '--languages', 'typescript,python'],
        { cwd: dir, stdout: io.stdout, stderr: io.stderr },
      );
      assert.equal(code, EXIT_CLEAN);

      const configPath = path.join(dir, '.doc-guard.json');
      const raw = fs.readFileSync(configPath);
      assert.equal(raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf, false);
      const text = raw.toString('utf8');
      assert.equal(text.includes('\r\n'), false);

      const parsed = JSON.parse(text);
      assert.equal(parsed.mode, 'commercial');
      assert.equal(parsed.tier, 2);
      assert.deepEqual(parsed.languages, ['typescript', 'python']);
      assert.deepEqual(parsed.compliance, []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refuses overwrite without --force, overwrites with --force, and rejects invalid flags with exit 2', async () => {
    const dir = makeTempDir();
    try {
      const io1 = createIo();
      assert.equal(
        await runCli(['init'], { cwd: dir, stdout: io1.stdout, stderr: io1.stderr }),
        EXIT_CLEAN,
      );

      const io2 = createIo();
      assert.equal(
        await runCli(['init', '--tier', '2'], { cwd: dir, stdout: io2.stdout, stderr: io2.stderr }),
        EXIT_ERROR,
      );

      const io3 = createIo();
      assert.equal(
        await runCli(['init', '--tier', '2', '--force'], { cwd: dir, stdout: io3.stdout, stderr: io3.stderr }),
        EXIT_CLEAN,
      );
      assert.equal(JSON.parse(fs.readFileSync(path.join(dir, '.doc-guard.json'), 'utf8')).tier, 2);

      const io4 = createIo();
      assert.equal(
        await runCli(['init', '--force', '--mode', 'invalid'], { cwd: dir, stdout: io4.stdout, stderr: io4.stderr }),
        EXIT_ERROR,
      );

      const io5 = createIo();
      assert.equal(
        await runCli(['init', '--force', '--tier', '9'], { cwd: dir, stdout: io5.stdout, stderr: io5.stderr }),
        EXIT_ERROR,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('doc-guard doctor command', () => {
  it('reports Node runtime, config/constraints status, optional adapters, and sibling tools as json and text', async () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(path.join(dir, 'CONSTRAINTS.md'), '# Constraints\n', 'utf8');
      fs.writeFileSync(path.join(dir, '.docguardignore'), 'dist/\n', 'utf8');

      const fakeKitDir = path.join(dir, 'fake-kaira-kit');
      fs.mkdirSync(path.join(fakeKitDir, 'scripts'), { recursive: true });
      fs.writeFileSync(path.join(fakeKitDir, 'scripts', 'floor-guard.mjs'), '// stub\n', 'utf8');

      const probeCommand = (cmd) => cmd === 'lychee' || cmd === 'kaira-audit';

      const ioJson = createIo();
      const exitJson = await runCli(['doctor', '--format', 'json'], {
        cwd: dir,
        env: { ...process.env, KAIRA_KIT_ROOT: fakeKitDir },
        stdout: ioJson.stdout,
        stderr: ioJson.stderr,
        probeCommand,
      });
      assert.equal(exitJson, EXIT_CLEAN);

      const report = JSON.parse(ioJson.getOut());
      assert.equal(report.node.supported, true);
      assert.equal(report.config.exists, false);
      assert.equal(report.ignoreFile.exists, true);
      assert.equal(report.constraintsFile.exists, true);
      assert.equal(report.adapters.find((a) => a.name === 'lychee').available, true);
      assert.equal(report.adapters.find((a) => a.name === 'vale').available, false);
      assert.equal(report.siblings['kaira-audit'].available, true);
      assert.equal(report.siblings['floor-guard.mjs'].available, true);

      const ioText = createIo();
      const exitText = await runCli(['doctor'], {
        cwd: dir,
        env: { ...process.env, KAIRA_KIT_ROOT: fakeKitDir },
        stdout: ioText.stdout,
        stderr: ioText.stderr,
        probeCommand,
      });
      assert.equal(exitText, EXIT_CLEAN);
      assert.match(ioText.getOut(), /lychee: available/);
      assert.match(ioText.getOut(), /kaira-audit: available/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exits 2 when .doc-guard.json is corrupt', async () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(path.join(dir, '.doc-guard.json'), '{ invalid', 'utf8');
      const io = createIo();
      const code = await runCli(['doctor', '--format', 'json'], {
        cwd: dir,
        stdout: io.stdout,
        stderr: io.stderr,
        probeCommand: () => false,
      });
      assert.equal(code, EXIT_ERROR);
      assert.match(io.getErr(), /Malformed \.doc-guard\.json/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

function gitExec(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

describe('doc-guard check command and bin entrypoint', () => {
  it('exits 0 on a clean repo across text, json, and sarif formats', async () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(path.join(dir, 'README.md'), '# Clean\n', 'utf8');
      for (const fmt of ['text', 'json', 'sarif']) {
        const io = createIo();
        const code = await runCli(['check', '--format', fmt], {
          cwd: dir,
          stdout: io.stdout,
          stderr: io.stderr,
          probeCommand: () => false,
        });
        assert.equal(code, EXIT_CLEAN);
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('detects UTF-8 BOMs with core/no-utf8-bom (exit 1) and respects .docguardignore (exit 0)', async () => {
    const dir = makeTempDir();
    try {
      const bomBytes = Buffer.concat([
        Buffer.from([0xef, 0xbb, 0xbf]),
        Buffer.from('# Bad BOM\n', 'utf8'),
      ]);
      fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'docs', 'bom.md'), bomBytes);

      const ioFail = createIo();
      const failCode = await runCli(['check', '--format', 'json'], {
        cwd: dir,
        stdout: ioFail.stdout,
        stderr: ioFail.stderr,
        probeCommand: () => false,
      });
      assert.equal(failCode, EXIT_VIOLATION);
      const parsed = JSON.parse(ioFail.getOut());
      const bomFinding = parsed.findings.find((f) => f.ruleId === 'core/no-utf8-bom');
      assert.ok(bomFinding);
      assert.equal(bomFinding.file, 'docs/bom.md');
      assert.equal(bomFinding.line, 1);

      fs.writeFileSync(path.join(dir, '.docguardignore'), 'docs/bom.md\n', 'utf8');
      const ioIgnored = createIo();
      const cleanCode = await runCli(['check', '--format', 'json'], {
        cwd: dir,
        stdout: ioIgnored.stdout,
        stderr: ioIgnored.stderr,
        probeCommand: () => false,
      });
      assert.equal(cleanCode, EXIT_CLEAN);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fails closed on --require or config.require missing adapters while keeping optional adapters skipped', async () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(path.join(dir, 'README.md'), '# Hello\n', 'utf8');

      const ioSkipped = createIo();
      const cleanCode = await runCli(['check', '--format', 'json'], {
        cwd: dir,
        stdout: ioSkipped.stdout,
        stderr: ioSkipped.stderr,
        probeCommand: () => false,
      });
      assert.equal(cleanCode, EXIT_CLEAN);
      const skippedReport = JSON.parse(ioSkipped.getOut());
      assert.ok(skippedReport.findings.some((f) => f.status === 'skipped'));

      const ioReqFlag = createIo();
      const reqFlagCode = await runCli(['check', '--format', 'json', '--require', 'lychee'], {
        cwd: dir,
        stdout: ioReqFlag.stdout,
        stderr: ioReqFlag.stderr,
        probeCommand: () => false,
      });
      assert.equal(reqFlagCode, EXIT_VIOLATION);
      const reqFlagReport = JSON.parse(ioReqFlag.getOut());
      assert.ok(
        reqFlagReport.findings.some(
          (f) => f.ruleId === 'adapter/required-missing' && f.severity === 'error',
        ),
      );

      fs.writeFileSync(
        path.join(dir, '.doc-guard.json'),
        JSON.stringify({ mode: 'oss', tier: 1, require: ['vale'] }),
        'utf8',
      );
      const ioReqCfg = createIo();
      const reqCfgCode = await runCli(['check', '--format', 'json'], {
        cwd: dir,
        stdout: ioReqCfg.stdout,
        stderr: ioReqCfg.stderr,
        probeCommand: () => false,
      });
      assert.equal(reqCfgCode, EXIT_VIOLATION);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('scopes file checks to changed files with --base and --changed-only, preserving repo checks unless --changed-only is set', async () => {
    const dir = makeTempDir();
    try {
      gitExec(['init', '-b', 'main'], dir);
      gitExec(['config', 'user.email', 'test@example.com'], dir);
      gitExec(['config', 'user.name', 'Test User'], dir);

      const bomBytes = Buffer.concat([
        Buffer.from([0xef, 0xbb, 0xbf]),
        Buffer.from('# Legacy BOM\n', 'utf8'),
      ]);
      fs.writeFileSync(path.join(dir, 'legacy.md'), bomBytes);
      gitExec(['add', 'legacy.md'], dir);
      gitExec(['commit', '-m', 'base commit with legacy bom'], dir);

      fs.writeFileSync(path.join(dir, 'clean-new.md'), '# Clean New File\n', 'utf8');

      let repoCheckRuns = 0;
      const stubRepoCheck = () => {
        repoCheckRuns++;
        return [];
      };

      const ioBase = createIo();
      const baseCode = await runCli(['check', '--base', 'main', '--format', 'json'], {
        cwd: dir,
        stdout: ioBase.stdout,
        stderr: ioBase.stderr,
        probeCommand: () => false,
        repoChecks: [stubRepoCheck],
      });
      assert.equal(baseCode, EXIT_CLEAN);
      assert.equal(repoCheckRuns, 1);

      const ioChangedOnly = createIo();
      const changedOnlyCode = await runCli(
        ['check', '--base', 'main', '--changed-only', '--format', 'json'],
        {
          cwd: dir,
          stdout: ioChangedOnly.stdout,
          stderr: ioChangedOnly.stderr,
          probeCommand: () => false,
          repoChecks: [stubRepoCheck],
        },
      );
      assert.equal(changedOnlyCode, EXIT_CLEAN);
      assert.equal(repoCheckRuns, 1);

      const ioBadBase = createIo();
      const badBaseCode = await runCli(['check', '--base', 'nonexistent-ref'], {
        cwd: dir,
        stdout: ioBadBase.stdout,
        stderr: ioBadBase.stderr,
        probeCommand: () => false,
      });
      assert.equal(badBaseCode, EXIT_ERROR);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('executes bin/doc-guard.mjs via subprocess for --help, --version, check, and unknown commands', () => {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const binPath = path.join(repoRoot, 'bin', 'doc-guard.mjs');

    const helpOut = execFileSync(process.execPath, [binPath, '--help'], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    assert.match(helpOut, /Usage:/);

    const verOut = execFileSync(process.execPath, [binPath, '--version'], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    assert.match(verOut.trim(), /^\d+\.\d+\.\d+$/);

    const checkOut = execFileSync(process.execPath, [binPath, 'check', '--format', 'json'], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    const parsed = JSON.parse(checkOut);
    assert.equal(parsed.exitCode, EXIT_CLEAN);

    assert.throws(
      () =>
        execFileSync(process.execPath, [binPath, 'nope'], {
          cwd: repoRoot,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        }),
      (err) => err.status === EXIT_ERROR,
    );
  });
});
