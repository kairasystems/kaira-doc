import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { EXIT_CLEAN, EXIT_VIOLATION, EXIT_ERROR, OperationalError } from '../src/findings.mjs';
import { runCli } from '../src/cli.mjs';
import {
  CANONICAL_LANGUAGES,
  loadLanguageProfiles,
  getProfileByLanguage,
  matchManifestGlob,
  parseCommandString,
  detectLanguages,
} from '../src/profiles.mjs';
import {
  OPTIONAL_ADAPTERS,
  discoverAdapters,
  runAdapters,
} from '../src/adapters/runner.mjs';

function makeTempDir(prefix = 'kaira-doc-slice4-') {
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

describe('language SSoT profiles loader and parser (src/profiles.mjs)', () => {
  it('loads all 7 canonical profiles from references/lang-*.md with required frontmatter fields', () => {
    const profiles = loadLanguageProfiles();
    assert.deepEqual(
      profiles.map((p) => p.language).sort(),
      [...CANONICAL_LANGUAGES].sort(),
    );

    const rust = getProfileByLanguage('rust', profiles);
    assert.ok(rust);
    assert.deepEqual(rust.manifests, ['Cargo.toml', 'Cargo.lock']);
    assert.deepEqual(rust.doctestCmd, ['cargo test --doc', 'mdbook test']);
    assert.equal(rust.apiDiffTool, 'cargo-semver-checks');
    assert.equal(rust.sbomTool, 'cargo cyclonedx --format json');
    assert.equal(rust.oidcRegistry, 'crates.io Trusted Publishing (OIDC)');

    const csharp = getProfileByLanguage('csharp', profiles);
    assert.ok(csharp);
    assert.ok(csharp.manifests.includes('*.csproj'));
    assert.ok(csharp.manifests.includes('*.sln'));
    assert.deepEqual(csharp.doctestCmd, ['dotnet test']);
  });

  it('throws OperationalError on malformed frontmatter, missing fields, or language mismatch', () => {
    const dir = makeTempDir('kaira-bad-profiles-');
    try {
      fs.writeFileSync(
        path.join(dir, 'lang-typescript.md'),
        '---\nlanguage: python\nmanifests:\n  - package.json\n---\n# Mismatch\n',
        'utf8',
      );
      assert.throws(() => loadLanguageProfiles(dir), OperationalError);

      fs.writeFileSync(
        path.join(dir, 'lang-typescript.md'),
        '---\nlanguage: typescript\nmanifests:\n  - package.json\n---\n# Missing fields\n',
        'utf8',
      );
      assert.throws(() => loadLanguageProfiles(dir), OperationalError);

      fs.writeFileSync(
        path.join(dir, 'lang-typescript.md'),
        '---\nlanguage: typescript\n# unterminated\n',
        'utf8',
      );
      assert.throws(() => loadLanguageProfiles(dir), OperationalError);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('detects single and multi-language repos at root and depth-2 monorepo dirs, matching globs and ignoring ignored/vendor dirs', () => {
    const dir = makeTempDir('kaira-detect-');
    try {
      fs.writeFileSync(path.join(dir, 'Cargo.toml'), '[package]\nname = "demo"\n', 'utf8');
      fs.mkdirSync(path.join(dir, 'services', 'ml'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'services', 'ml', 'pyproject.toml'), '[project]\n', 'utf8');
      fs.mkdirSync(path.join(dir, 'apps', 'dotnet-api'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'apps', 'dotnet-api', 'Api.csproj'), '<Project />\n', 'utf8');

      fs.mkdirSync(path.join(dir, 'a', 'b', 'c'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'a', 'b', 'c', 'go.mod'), 'module deep\n', 'utf8');

      fs.mkdirSync(path.join(dir, 'node_modules', 'pkg'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'node_modules', 'pkg', 'package.json'), '{}', 'utf8');

      const result = detectLanguages(dir);
      assert.deepEqual(result.languages, ['csharp', 'python', 'rust']);
      assert.ok(result.matches.some((m) => m.language === 'csharp' && m.file === 'apps/dotnet-api/Api.csproj'));
      assert.ok(result.matches.some((m) => m.language === 'python' && m.file === 'services/ml/pyproject.toml'));
      assert.ok(result.matches.some((m) => m.language === 'rust' && m.file === 'Cargo.toml'));

      assert.equal(matchManifestGlob('apps/dotnet-api/Api.csproj', '*.csproj'), true);
      assert.equal(matchManifestGlob('apps\\dotnet-api\\Api.sln', '*.sln'), true);
      assert.equal(matchManifestGlob('README.md', '*.csproj'), false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('splits command strings cleanly including quoted arguments without shell interpolation', () => {
    assert.deepEqual(parseCommandString('cargo test --doc'), {
      binary: 'cargo',
      args: ['test', '--doc'],
    });
    assert.deepEqual(parseCommandString('pytest --doctest-modules "src/my pkg"'), {
      binary: 'pytest',
      args: ['--doctest-modules', 'src/my pkg'],
    });
    assert.throws(() => parseCommandString('   '), OperationalError);
  });
});

describe('doc-guard init language auto-detection seam', () => {
  it('auto-detects languages from manifests when --languages is omitted and allows explicit override', async () => {
    const dir = makeTempDir('kaira-init-detect-');
    try {
      fs.writeFileSync(path.join(dir, 'Cargo.toml'), '[package]\nname = "demo"\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'pyproject.toml'), '[project]\nname = "demo"\n', 'utf8');

      const ioAuto = createIo();
      const autoCode = await runCli(['init'], {
        cwd: dir,
        stdout: ioAuto.stdout,
        stderr: ioAuto.stderr,
      });
      assert.equal(autoCode, EXIT_CLEAN);
      const autoCfg = JSON.parse(fs.readFileSync(path.join(dir, '.doc-guard.json'), 'utf8'));
      assert.deepEqual(autoCfg.languages, ['python', 'rust']);
      assert.deepEqual(autoCfg.compliance, []);

      const ioOverride = createIo();
      const overrideCode = await runCli(
        ['init', '--force', '--languages', 'typescript,go'],
        { cwd: dir, stdout: ioOverride.stdout, stderr: ioOverride.stderr },
      );
      assert.equal(overrideCode, EXIT_CLEAN);
      const overrideCfg = JSON.parse(fs.readFileSync(path.join(dir, '.doc-guard.json'), 'utf8'));
      assert.deepEqual(overrideCfg.languages, ['typescript', 'go']);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exits 2 when --languages specifies an unknown language identifier', async () => {
    const dir = makeTempDir('kaira-init-bad-lang-');
    try {
      const io = createIo();
      const code = await runCli(['init', '--languages', 'cobol'], {
        cwd: dir,
        stdout: io.stdout,
        stderr: io.stderr,
      });
      assert.equal(code, EXIT_ERROR);
      assert.match(io.getErr(), /cobol/);
      assert.match(io.getErr(), /typescript/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('external adapter discovery and runner (src/adapters/runner.mjs)', () => {
  it('discovers all 6 optional adapters and native doctest runners from language profiles', () => {
    const discovery = discoverAdapters({
      languages: ['rust', 'python'],
      probeCommand: (cmd) => cmd === 'lychee' || cmd === 'cargo',
    });

    assert.deepEqual(
      discovery.adapters.map((a) => a.name),
      OPTIONAL_ADAPTERS,
    );
    assert.equal(discovery.adapters.find((a) => a.name === 'lychee').available, true);
    assert.equal(discovery.adapters.find((a) => a.name === 'vale').available, false);

    assert.equal(discovery.doctests.length, 3);
    const cargoDoc = discovery.doctests.find((d) => d.command === 'cargo test --doc');
    assert.deepEqual(cargoDoc, {
      language: 'rust',
      command: 'cargo test --doc',
      binary: 'cargo',
      available: true,
    });
    const pytestDoc = discovery.doctests.find((d) => d.language === 'python');
    assert.equal(pytestDoc.binary, 'pytest');
    assert.equal(pytestDoc.available, false);
  });

  it('normalizes markdownlint-cli2, vale, lychee, actionlint, zizmor, oasdiff, and unparseable fallback findings', () => {
    const dir = makeTempDir('kaira-adapters-norm-');
    try {
      fs.mkdirSync(path.join(dir, '.github', 'workflows'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'README.md'), '# Demo\n', 'utf8');
      fs.writeFileSync(path.join(dir, '.github', 'workflows', 'ci.yml'), 'name: CI\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'openapi.yaml'), 'openapi: 3.1.0\n', 'utf8');

      const execCalls = [];
      const execAdapter = (binary, args) => {
        execCalls.push({ binary, args });
        if (binary === 'markdownlint-cli2') {
          return {
            exitCode: 1,
            stdout: '',
            stderr: 'README.md:3:1 MD013/line-length Line length [Expected: 80; Actual: 120]\n',
          };
        }
        if (binary === 'vale') {
          return {
            exitCode: 1,
            stdout: JSON.stringify({
              'README.md': [
                {
                  Line: 4,
                  Span: [2, 10],
                  Check: 'Vale.Spelling',
                  Message: 'Did you really mean "teh"?',
                  Severity: 'error',
                },
              ],
            }),
            stderr: '',
          };
        }
        if (binary === 'lychee') {
          return {
            exitCode: 2,
            stdout: JSON.stringify({
              fail_map: {
                'README.md': [
                  {
                    url: 'https://example.invalid/404',
                    status: { text: '404 Not Found' },
                  },
                ],
              },
            }),
            stderr: '',
          };
        }
        if (binary === 'actionlint') {
          return {
            exitCode: 1,
            stdout: JSON.stringify([
              {
                filepath: '.github/workflows/ci.yml',
                line: 2,
                column: 3,
                kind: 'syntax-check',
                message: 'unexpected key "foo"',
              },
            ]),
            stderr: '',
          };
        }
        if (binary === 'zizmor') {
          return {
            exitCode: 1,
            stdout: 'not-valid-json-output',
            stderr: 'zizmor failed with unparseable output',
          };
        }
        if (binary === 'oasdiff') {
          return {
            exitCode: 1,
            stdout: JSON.stringify([
              {
                id: 'endpoint-removed',
                level: 3,
                text: 'GET /v1/users was removed',
              },
            ]),
            stderr: '',
          };
        }
        return { exitCode: 0, stdout: '', stderr: '' };
      };

      const findings = runAdapters({
        cwd: dir,
        config: { languages: [], require: [] },
        targetFiles: ['README.md', '.github/workflows/ci.yml', 'openapi.yaml'],
        options: { base: 'main' },
        probeCommand: (cmd) => ['markdownlint-cli2', 'vale', 'lychee', 'actionlint', 'zizmor', 'oasdiff'].includes(cmd),
        execAdapter,
      });

      assert.equal(execCalls.length, 6);

      const md = findings.find((f) => f.ruleId === 'adapter/markdownlint-cli2');
      assert.ok(md);
      assert.equal(md.severity, 'error');
      assert.equal(md.file, 'README.md');
      assert.equal(md.line, 3);

      const vale = findings.find((f) => f.ruleId === 'adapter/vale');
      assert.ok(vale);
      assert.equal(vale.line, 4);
      assert.equal(vale.column, 2);
      assert.match(vale.message, /Vale\.Spelling/);

      const lychee = findings.find((f) => f.ruleId === 'adapter/lychee');
      assert.ok(lychee);
      assert.equal(lychee.file, 'README.md');
      assert.match(lychee.message, /example\.invalid/);

      const actionlint = findings.find((f) => f.ruleId === 'adapter/actionlint');
      assert.ok(actionlint);
      assert.equal(actionlint.file, '.github/workflows/ci.yml');
      assert.equal(actionlint.line, 2);
      assert.equal(actionlint.column, 3);

      const zizmor = findings.find((f) => f.ruleId === 'adapter/zizmor');
      assert.ok(zizmor);
      assert.equal(zizmor.severity, 'error');
      assert.match(zizmor.message, /zizmor failed/);

      const oasdiff = findings.find((f) => f.ruleId === 'adapter/oasdiff');
      assert.ok(oasdiff);
      assert.equal(oasdiff.severity, 'error');
      assert.equal(oasdiff.file, 'openapi.yaml');
      assert.match(oasdiff.message, /endpoint-removed/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('skips irrelevant adapters (oasdiff without --base/spec, workflow tools without workflows) and runs native doctests', () => {
    const dir = makeTempDir('kaira-adapters-doctest-');
    try {
      fs.writeFileSync(path.join(dir, 'README.md'), '# Only MD\n', 'utf8');

      const executed = [];
      const findings = runAdapters({
        cwd: dir,
        config: { languages: ['rust', 'python'], require: ['doctest:python'] },
        targetFiles: ['README.md'],
        options: {},
        probeCommand: (cmd) => cmd === 'cargo' || cmd === 'zizmor' || cmd === 'oasdiff',
        execAdapter: (binary, args) => {
          executed.push(`${binary} ${args.join(' ')}`);
          if (binary === 'cargo') {
            return { exitCode: 101, stdout: 'test result: FAILED. 1 failed\n', stderr: '' };
          }
          return { exitCode: 0, stdout: '', stderr: '' };
        },
      });

      assert.ok(executed.includes('cargo test --doc'));
      assert.ok(!executed.some((c) => c.startsWith('zizmor')));
      assert.ok(!executed.some((c) => c.startsWith('oasdiff')));

      const doctestFail = findings.find((f) => f.ruleId === 'adapter/doctest-rust');
      assert.ok(doctestFail);
      assert.equal(doctestFail.severity, 'error');
      assert.match(doctestFail.message, /cargo test --doc/);

      const mdbookSkip = findings.find(
        (f) => f.ruleId === 'adapter/doctest-rust' && f.status === 'skipped',
      );
      assert.ok(mdbookSkip);

      const reqMissing = findings.find(
        (f) => f.ruleId === 'adapter/required-missing' && f.message.includes('doctest:python'),
      );
      assert.ok(reqMissing);
      assert.equal(reqMissing.severity, 'error');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('skips repo-wide doctests and disk OpenAPI fallback under --changed-only and surfaces invalid JSON from exit-0 adapters', () => {
    const dir = makeTempDir('kaira-adapters-changed-only-');
    try {
      fs.writeFileSync(path.join(dir, 'openapi.yaml'), 'openapi: 3.1.0\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'README.md'), '# Only MD\n', 'utf8');

      const executed = [];
      const findings = runAdapters({
        cwd: dir,
        config: { languages: ['rust'], require: [] },
        targetFiles: ['README.md'],
        options: { base: 'main', 'changed-only': true },
        probeCommand: (cmd) => cmd === 'cargo' || cmd === 'oasdiff' || cmd === 'vale',
        execAdapter: (binary) => {
          executed.push(binary);
          if (binary === 'vale') {
            return { exitCode: 0, stdout: '{not-valid-json', stderr: '' };
          }
          return { exitCode: 0, stdout: '', stderr: '' };
        },
      });

      assert.deepEqual(executed, ['vale']);
      assert.ok(findings.some((f) => f.ruleId === 'adapter/vale' && f.severity === 'error' && /invalid JSON/i.test(f.message)));
      assert.ok(findings.some((f) => f.ruleId === 'adapter/oasdiff' && f.status === 'skipped'));
      assert.ok(findings.some((f) => f.ruleId === 'adapter/doctest-rust' && f.status === 'skipped'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('doctor and check CLI wiring for Slice 4', () => {
  it('reports detectedLanguages, languageMatches, and doctests in doc-guard doctor json and text', async () => {
    const dir = makeTempDir('kaira-doctor-lang-');
    try {
      fs.writeFileSync(path.join(dir, 'go.mod'), 'module example.com/demo\n', 'utf8');
      const ioJson = createIo();
      const exitJson = await runCli(['doctor', '--format', 'json'], {
        cwd: dir,
        stdout: ioJson.stdout,
        stderr: ioJson.stderr,
        probeCommand: (cmd) => cmd === 'go' || cmd === 'vale',
      });
      assert.equal(exitJson, EXIT_CLEAN);

      const report = JSON.parse(ioJson.getOut());
      assert.deepEqual(report.detectedLanguages, ['go']);
      assert.ok(report.languageMatches.some((m) => m.language === 'go' && m.file === 'go.mod'));
      assert.ok(
        report.doctests.some(
          (d) => d.language === 'go' && d.command === 'go test ./...' && d.available === true,
        ),
      );
      assert.equal(report.adapters.find((a) => a.name === 'vale').available, true);

      const ioText = createIo();
      const exitText = await runCli(['doctor'], {
        cwd: dir,
        stdout: ioText.stdout,
        stderr: ioText.stderr,
        probeCommand: (cmd) => cmd === 'go',
      });
      assert.equal(exitText, EXIT_CLEAN);
      assert.match(ioText.getOut(), /detected languages: go/);
      assert.match(ioText.getOut(), /go \(go test \.\/\.\.\.\): available/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('executes adapters and doctests in doc-guard check, emitting json/sarif findings and failing closed on --require', async () => {
    const dir = makeTempDir('kaira-check-adapters-');
    try {
      fs.writeFileSync(path.join(dir, 'README.md'), '# Demo\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'Cargo.toml'), '[package]\nname = "demo"\n', 'utf8');
      fs.writeFileSync(
        path.join(dir, '.doc-guard.json'),
        JSON.stringify({ mode: 'oss', tier: 1, languages: ['rust'] }),
        'utf8',
      );
      fs.writeFileSync(
        path.join(dir, 'LICENSE'),
        fs.readFileSync(path.resolve(import.meta.dirname, '../LICENSE'), 'utf8'),
        'utf8',
      );
      fs.writeFileSync(path.join(dir, 'SECURITY.md'), '# Security\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), '# Changelog\n', 'utf8');

      const ioFail = createIo();
      const failCode = await runCli(['check', '--format', 'sarif'], {
        cwd: dir,
        stdout: ioFail.stdout,
        stderr: ioFail.stderr,
        probeCommand: (cmd) => cmd === 'lychee' || cmd === 'cargo',
        execAdapter: (binary) => {
          if (binary === 'lychee') {
            return {
              exitCode: 2,
              stdout: JSON.stringify({
                fail_map: {
                  'README.md': [{ url: 'https://broken.example', status: { text: '404' } }],
                },
              }),
              stderr: '',
            };
          }
          if (binary === 'cargo') {
            return { exitCode: 101, stdout: 'doctest failed', stderr: '' };
          }
          return { exitCode: 0, stdout: '', stderr: '' };
        },
      });
      assert.equal(failCode, EXIT_VIOLATION);

      const sarif = JSON.parse(ioFail.getOut());
      const ruleIds = sarif.runs[0].results.map((r) => r.ruleId);
      assert.ok(ruleIds.includes('adapter/lychee'));
      assert.ok(ruleIds.includes('adapter/doctest-rust'));

      const ioClean = createIo();
      const cleanCode = await runCli(['check', '--format', 'json'], {
        cwd: dir,
        stdout: ioClean.stdout,
        stderr: ioClean.stderr,
        probeCommand: (cmd) => cmd === 'cargo',
        execAdapter: () => ({ exitCode: 0, stdout: 'ok', stderr: '' }),
      });
      assert.equal(cleanCode, EXIT_CLEAN);

      const ioReqMissing = createIo();
      const reqMissingCode = await runCli(
        ['check', '--format', 'json', '--require', 'doctest:rust'],
        {
          cwd: dir,
          stdout: ioReqMissing.stdout,
          stderr: ioReqMissing.stderr,
          probeCommand: () => false,
        },
      );
      assert.equal(reqMissingCode, EXIT_VIOLATION);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
