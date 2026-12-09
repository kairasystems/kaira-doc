import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  parseRootManifestLicenses,
  parseReuseToml,
} from '../src/parsers/manifests.mjs';
import { checkLicense } from '../src/checks/license.mjs';
import { resolveExitCode, EXIT_CLEAN, EXIT_VIOLATION } from '../src/findings.mjs';
import { runCli } from '../src/cli.mjs';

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

const VALID_MIT_TEXT = fs.readFileSync(
  path.resolve(import.meta.dirname, '../LICENSE'),
  'utf8',
);

const VALID_APACHE_2_0_TEXT = [
  'Apache License',
  'Version 2.0, January 2004',
  'http://www.apache.org/licenses/',
  '',
  'TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION',
  'Subject to the terms and conditions of this License, each Contributor hereby grants to You a perpetual, worldwide, non-exclusive, no-charge, royalty-free, irrevocable copyright license to reproduce and distribute the Work.',
  '',
].join('\n');

const VALID_GPL_3_TEXT = [
  'GNU GENERAL PUBLIC LICENSE',
  'Version 3, 29 June 2007',
  '',
  'Copyright (C) 2007 Free Software Foundation, Inc.',
  'Everyone is permitted to copy and distribute verbatim copies of this license document, but changing it is not allowed.',
  '',
].join('\n');

function makeTempDir(prefix = 'kaira-manifests-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('7-language root manifest license parser', () => {
  it('parses package.json, Cargo.toml, pyproject.toml, *.csproj/Directory.Build.props, pom.xml, and vcpkg.json at root only', () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(
        path.join(dir, 'package.json'),
        JSON.stringify({ name: 'demo', license: '(MIT OR Apache-2.0)' }),
        'utf8',
      );
      fs.writeFileSync(
        path.join(dir, 'Cargo.toml'),
        [
          '[package]',
          'name = "demo"',
          'version = "0.1.0"',
          'license = "MIT OR Apache-2.0"',
          'license-file = "LICENSE-MIT"',
          '',
          '[dependencies]',
          'serde = "1.0"',
          '',
        ].join('\n'),
        'utf8',
      );
      fs.writeFileSync(
        path.join(dir, 'pyproject.toml'),
        [
          '[project]',
          'name = "demo"',
          'license-expression = "Apache-2.0"',
          'license = "MIT"',
          '',
        ].join('\n'),
        'utf8',
      );
      fs.writeFileSync(
        path.join(dir, 'Demo.csproj'),
        [
          '<Project Sdk="Microsoft.NET.Sdk">',
          '  <!-- <PackageLicenseExpression>GPL-3.0-only</PackageLicenseExpression> -->',
          '  <PropertyGroup>',
          '    <PackageLicenseExpression>BSD-3-Clause</PackageLicenseExpression>',
          '  </PropertyGroup>',
          '</Project>',
          '',
        ].join('\n'),
        'utf8',
      );
      fs.writeFileSync(
        path.join(dir, 'Directory.Build.props'),
        [
          '<Project>',
          '  <PropertyGroup>',
          '    <PackageLicenseFile>LICENSE.txt</PackageLicenseFile>',
          '  </PropertyGroup>',
          '</Project>',
          '',
        ].join('\n'),
        'utf8',
      );
      fs.writeFileSync(
        path.join(dir, 'pom.xml'),
        [
          '<project>',
          '  <modelVersion>4.0.0</modelVersion>',
          '  <licenses>',
          '    <license>',
          '      <name>Apache-2.0</name>',
          '      <url>https://www.apache.org/licenses/LICENSE-2.0.txt</url>',
          '    </license>',
          '  </licenses>',
          '</project>',
          '',
        ].join('\n'),
        'utf8',
      );
      fs.writeFileSync(
        path.join(dir, 'vcpkg.json'),
        JSON.stringify({ name: 'demo', license: 'Zlib' }),
        'utf8',
      );

      fs.mkdirSync(path.join(dir, 'packages', 'sub'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'packages', 'sub', 'package.json'),
        JSON.stringify({ name: 'sub', license: 'GPL-3.0-only' }),
        'utf8',
      );

      const parsed = parseRootManifestLicenses(dir);
      const byFile = new Map(parsed.map((item) => [item.file, item]));

      assert.deepEqual(byFile.get('package.json'), {
        file: 'package.json',
        ecosystem: 'typescript',
        expression: '(MIT OR Apache-2.0)',
        licenseFile: null,
      });
      assert.deepEqual(byFile.get('Cargo.toml'), {
        file: 'Cargo.toml',
        ecosystem: 'rust',
        expression: 'MIT OR Apache-2.0',
        licenseFile: 'LICENSE-MIT',
      });
      assert.deepEqual(byFile.get('pyproject.toml'), {
        file: 'pyproject.toml',
        ecosystem: 'python',
        expression: 'Apache-2.0',
        licenseFile: null,
      });
      assert.deepEqual(byFile.get('Demo.csproj'), {
        file: 'Demo.csproj',
        ecosystem: 'csharp',
        expression: 'BSD-3-Clause',
        licenseFile: null,
      });
      assert.deepEqual(byFile.get('Directory.Build.props'), {
        file: 'Directory.Build.props',
        ecosystem: 'csharp',
        expression: null,
        licenseFile: 'LICENSE.txt',
      });
      assert.deepEqual(byFile.get('pom.xml'), {
        file: 'pom.xml',
        ecosystem: 'java',
        expression: 'Apache-2.0',
        licenseFile: null,
      });
      assert.deepEqual(byFile.get('vcpkg.json'), {
        file: 'vcpkg.json',
        ecosystem: 'cpp',
        expression: 'Zlib',
        licenseFile: null,
      });
      assert.equal(byFile.has('packages/sub/package.json'), false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('handles Cargo workspace inheritance, legacy pyproject.toml license forms, Go-only repos, and manifests without license fields', () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(path.join(dir, 'go.mod'), 'module example.com/demo\ngo 1.24\n', 'utf8');
      assert.deepEqual(parseRootManifestLicenses(dir), []);

      fs.writeFileSync(
        path.join(dir, 'Cargo.toml'),
        [
          '[package]',
          'name = "demo"',
          'license.workspace = true',
          '',
          '[workspace.package]',
          'license = "MIT"',
          '',
        ].join('\n'),
        'utf8',
      );
      fs.writeFileSync(
        path.join(dir, 'pyproject.toml'),
        [
          '[project]',
          'name = "demo"',
          'license = { text = "MIT" }',
          '',
        ].join('\n'),
        'utf8',
      );
      fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'no-lic' }), 'utf8');

      const parsed = parseRootManifestLicenses(dir);
      const byFile = new Map(parsed.map((item) => [item.file, item]));
      assert.equal(byFile.has('Cargo.toml'), false);
      assert.equal(byFile.has('package.json'), false);
      assert.deepEqual(byFile.get('pyproject.toml'), {
        file: 'pyproject.toml',
        ecosystem: 'python',
        expression: 'MIT',
        licenseFile: null,
      });

      fs.writeFileSync(
        path.join(dir, 'pyproject.toml'),
        ['[project]', 'name = "demo"', '', '[project.license]', 'file = "LICENSE.txt"', ''].join('\n'),
        'utf8',
      );
      const pyFileParsed = parseRootManifestLicenses(dir);
      assert.deepEqual(pyFileParsed[0], {
        file: 'pyproject.toml',
        ecosystem: 'python',
        expression: null,
        licenseFile: 'LICENSE.txt',
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('read-only REUSE.toml parser', () => {
  it('returns exists=false when absent and parses version=1 and [[annotations]] scalar/array paths', () => {
    const dir = makeTempDir();
    try {
      assert.deepEqual(parseReuseToml(dir), { exists: false, version: null, annotations: [] });

      fs.writeFileSync(
        path.join(dir, 'REUSE.toml'),
        [
          'version = 1',
          '',
          '[[annotations]]',
          'path = "docs/**"',
          'precedence = "aggregate"',
          'SPDX-License-Identifier = "CC-BY-4.0"',
          '',
          '[[annotations]]',
          'path = [',
          '  "models/**",',
          '  "weights/*.bin",',
          ']',
          'SPDX-License-Identifier = "OpenMDW-1.1"',
          '',
        ].join('\n'),
        'utf8',
      );

      const reuse = parseReuseToml(dir);
      assert.equal(reuse.exists, true);
      assert.equal(reuse.version, 1);
      assert.equal(reuse.annotations.length, 2);
      assert.deepEqual(reuse.annotations[0], {
        line: 3,
        paths: ['docs/**'],
        spdx: 'CC-BY-4.0',
      });
      assert.deepEqual(reuse.annotations[1], {
        line: 8,
        paths: ['models/**', 'weights/*.bin'],
        spdx: 'OpenMDW-1.1',
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('preserves invalid version and missing annotation fields for downstream validation', () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(
        path.join(dir, 'REUSE.toml'),
        [
          'version = 2',
          '[[annotations]]',
          'path = "docs/**"',
          '',
        ].join('\n'),
        'utf8',
      );
      const reuse = parseReuseToml(dir);
      assert.equal(reuse.exists, true);
      assert.equal(reuse.version, 2);
      assert.equal(reuse.annotations.length, 1);
      assert.deepEqual(reuse.annotations[0], {
        line: 2,
        paths: ['docs/**'],
        spdx: null,
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('checkLicense manifest parity, CC-* blocking, and NOTICE checks', () => {
  it('flags license/manifest-mismatch across ecosystems and respects manifestParity=false, GNU family, and OR dual-licensing', () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(path.join(dir, 'LICENSE'), VALID_MIT_TEXT, 'utf8');
      fs.writeFileSync(
        path.join(dir, 'package.json'),
        JSON.stringify({ name: 'demo', license: 'BSD-3-Clause' }),
        'utf8',
      );
      fs.writeFileSync(
        path.join(dir, 'Cargo.toml'),
        '[package]\nname = "demo"\nlicense = "MIT OR Apache-2.0"\n',
        'utf8',
      );

      const mismatch = checkLicense({ cwd: dir, config: { mode: 'oss', tier: 1, rules: {} } });
      assert.equal(
        mismatch.filter((f) => f.ruleId === 'license/manifest-mismatch').length,
        1,
      );
      assert.ok(
        mismatch.some(
          (f) =>
            f.ruleId === 'license/manifest-mismatch' &&
            f.severity === 'error' &&
            f.file === 'package.json',
        ),
      );

      const disabled = checkLicense({
        cwd: dir,
        config: { mode: 'oss', tier: 1, rules: { license: { manifestParity: false } } },
      });
      assert.equal(
        disabled.some((f) => f.ruleId === 'license/manifest-mismatch'),
        false,
      );

      fs.rmSync(path.join(dir, 'package.json'));
      fs.rmSync(path.join(dir, 'Cargo.toml'));
      fs.writeFileSync(path.join(dir, 'LICENSE'), VALID_GPL_3_TEXT, 'utf8');
      fs.writeFileSync(
        path.join(dir, 'pom.xml'),
        '<project><licenses><license><name>GPL-3.0-only</name></license></licenses></project>\n',
        'utf8',
      );
      const gnuMatch = checkLicense({ cwd: dir, config: { mode: 'oss', tier: 1, rules: {} } });
      assert.deepEqual(gnuMatch, []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags license/cc-on-code-manifest for CC-* and CC0-1.0 while allowing 0BSD and MIT-0', () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(path.join(dir, 'LICENSE'), VALID_MIT_TEXT, 'utf8');
      fs.writeFileSync(
        path.join(dir, 'package.json'),
        JSON.stringify({ name: 'demo', license: 'CC-BY-4.0' }),
        'utf8',
      );
      fs.writeFileSync(
        path.join(dir, 'vcpkg.json'),
        JSON.stringify({ name: 'demo', license: 'CC0-1.0' }),
        'utf8',
      );

      const ccFindings = checkLicense({
        cwd: dir,
        config: { mode: 'commercial', tier: 1, rules: {} },
      });
      const ccFiles = ccFindings
        .filter((f) => f.ruleId === 'license/cc-on-code-manifest' && f.severity === 'error')
        .map((f) => f.file)
        .sort();
      assert.deepEqual(ccFiles, ['package.json', 'vcpkg.json']);

      const zeroBsdText = [
        'Zero-Clause BSD',
        'Copyright (c) 2026 Example Author',
        'Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted.',
        'THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE.',
      ].join('\n');
      fs.writeFileSync(path.join(dir, 'LICENSE'), zeroBsdText, 'utf8');
      fs.writeFileSync(
        path.join(dir, 'package.json'),
        JSON.stringify({ name: 'demo', license: '0BSD' }),
        'utf8',
      );
      fs.rmSync(path.join(dir, 'vcpkg.json'));

      const cleanZeroBsd = checkLicense({ cwd: dir, config: { mode: 'oss', tier: 1, rules: {} } });
      assert.deepEqual(cleanZeroBsd, []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags license/missing-notice as warning by default and error when requireNotice=true', () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(path.join(dir, 'LICENSE'), VALID_APACHE_2_0_TEXT, 'utf8');

      const warnFindings = checkLicense({ cwd: dir, config: { mode: 'oss', tier: 1, rules: {} } });
      assert.ok(
        warnFindings.some((f) => f.ruleId === 'license/missing-notice' && f.severity === 'warning'),
      );
      assert.equal(resolveExitCode(warnFindings), EXIT_CLEAN);

      const errFindings = checkLicense({
        cwd: dir,
        config: { mode: 'oss', tier: 1, rules: { license: { requireNotice: true } } },
      });
      assert.ok(
        errFindings.some((f) => f.ruleId === 'license/missing-notice' && f.severity === 'error'),
      );
      assert.equal(resolveExitCode(errFindings), EXIT_VIOLATION);

      fs.writeFileSync(path.join(dir, 'NOTICE'), '   \n', 'utf8');
      const emptyNotice = checkLicense({
        cwd: dir,
        config: { mode: 'oss', tier: 1, rules: { license: { requireNotice: true } } },
      });
      assert.ok(emptyNotice.some((f) => f.ruleId === 'license/missing-notice'));

      fs.writeFileSync(path.join(dir, 'NOTICE'), 'Example Project\nCopyright 2026 Example Corp\n', 'utf8');
      const clean = checkLicense({
        cwd: dir,
        config: { mode: 'oss', tier: 1, rules: { license: { requireNotice: true } } },
      });
      assert.deepEqual(clean, []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('checkLicense open-core boundary, REUSE.toml, and multiArtifactPaths', () => {
  it('enforces license/open-core-boundary as warning at Tier 1 and error at Tier 2+, passing with distinct ee/LICENSE and DCO/CLA', () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(path.join(dir, 'LICENSE'), VALID_MIT_TEXT, 'utf8');

      const t1Findings = checkLicense({
        cwd: dir,
        config: { mode: 'open-core', tier: 1, rules: {} },
      });
      assert.ok(
        t1Findings.some((f) => f.ruleId === 'license/open-core-boundary' && f.severity === 'warning'),
      );
      assert.equal(resolveExitCode(t1Findings), EXIT_CLEAN);

      const t2Findings = checkLicense({
        cwd: dir,
        config: { mode: 'open-core', tier: 2, rules: {} },
      });
      assert.ok(
        t2Findings.some((f) => f.ruleId === 'license/open-core-boundary' && f.severity === 'error'),
      );
      assert.equal(resolveExitCode(t2Findings), EXIT_VIOLATION);

      fs.mkdirSync(path.join(dir, 'ee'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'ee', 'LICENSE'), VALID_MIT_TEXT, 'utf8');
      fs.writeFileSync(
        path.join(dir, 'CONTRIBUTING.md'),
        '# Contributing\n\nPlease sign commits with `git commit -s` (DCO Signed-off-by).\n',
        'utf8',
      );
      const identicalEe = checkLicense({
        cwd: dir,
        config: { mode: 'open-core', tier: 2, rules: {} },
      });
      assert.ok(
        identicalEe.some((f) => f.ruleId === 'license/open-core-boundary' && f.severity === 'error'),
      );

      fs.writeFileSync(
        path.join(dir, 'ee', 'LICENSE'),
        'Commercial Enterprise Edition License\nCopyright (c) 2026 Example Corp. All rights reserved.\n',
        'utf8',
      );
      const clean = checkLicense({
        cwd: dir,
        config: { mode: 'open-core', tier: 2, rules: {} },
      });
      assert.deepEqual(clean, []);

      assert.deepEqual(
        checkLicense({ cwd: dir, config: { mode: 'oss', tier: 2, rules: {} } }),
        [],
      );
      assert.deepEqual(
        checkLicense({ cwd: dir, config: { mode: 'commercial', tier: 2, rules: {} } }),
        [],
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('validates REUSE.toml structurally and checks multiArtifactPaths via <prefix>/LICENSE* or REUSE.toml without blocking CC-* on non-code paths', () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(path.join(dir, 'LICENSE'), VALID_MIT_TEXT, 'utf8');
      fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'models'), { recursive: true });

      const multiConfig = {
        mode: 'oss',
        tier: 1,
        rules: {
          license: {
            multiArtifactPaths: {
              'docs/': 'CC-BY-4.0',
              'models/': 'OpenMDW-1.1',
            },
          },
        },
      };

      const missingMulti = checkLicense({ cwd: dir, config: multiConfig });
      assert.equal(
        missingMulti.filter((f) => f.ruleId === 'license/multi-artifact-missing').length,
        2,
      );
      assert.equal(
        missingMulti.some((f) => f.ruleId === 'license/cc-on-code-manifest'),
        false,
      );
      assert.equal(
        missingMulti.some((f) => f.ruleId === 'license/non-osi-in-oss'),
        false,
      );

      fs.writeFileSync(
        path.join(dir, 'docs', 'LICENSE'),
        'Creative Commons Attribution 4.0 International\n',
        'utf8',
      );
      fs.writeFileSync(
        path.join(dir, 'REUSE.toml'),
        'version = 1\n\n[[annotations]]\npath = "models/**"\nSPDX-License-Identifier = "OpenMDW-1.1"\n',
        'utf8',
      );
      const satisfied = checkLicense({ cwd: dir, config: multiConfig });
      assert.deepEqual(satisfied, []);

      fs.writeFileSync(
        path.join(dir, 'REUSE.toml'),
        'version = 2\n\n[[annotations]]\npath = "models/**"\nSPDX-License-Identifier = "GPL-3.0"\n',
        'utf8',
      );
      const badReuse = checkLicense({ cwd: dir, config: multiConfig });
      assert.ok(badReuse.some((f) => f.ruleId === 'license/reuse-toml-invalid'));
      assert.ok(badReuse.some((f) => f.ruleId === 'license/deprecated-spdx-id'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('surfaces Slice 2 manifest, NOTICE, and open-core findings through doc-guard check CLI', async () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(
        path.join(dir, '.doc-guard.json'),
        JSON.stringify({ mode: 'oss', tier: 1, languages: ['typescript'] }),
        'utf8',
      );
      fs.writeFileSync(path.join(dir, 'LICENSE'), VALID_APACHE_2_0_TEXT, 'utf8');
      fs.writeFileSync(path.join(dir, 'README.md'), '# Demo\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'SECURITY.md'), '# Security\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), '# Changelog\n', 'utf8');
      fs.writeFileSync(
        path.join(dir, 'package.json'),
        JSON.stringify({ name: 'demo', license: 'CC-BY-4.0' }),
        'utf8',
      );

      const io = createIo();
      const code = await runCli(['check', '--format', 'json'], {
        cwd: dir,
        stdout: io.stdout,
        stderr: io.stderr,
        probeCommand: () => false,
      });
      assert.equal(code, EXIT_VIOLATION);
      const report = JSON.parse(io.getOut());
      const rules = new Set(report.findings.map((f) => f.ruleId));
      assert.ok(rules.has('license/cc-on-code-manifest'));
      assert.ok(rules.has('license/manifest-mismatch'));
      assert.ok(rules.has('license/missing-notice'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('parses PEP 639 license-files, handles quoted brackets in REUSE.toml, and enforces exact rules.license.expected parity', () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(
        path.join(dir, 'pyproject.toml'),
        [
          '[project]',
          'name = "demo"',
          'license-expression = "MIT"',
          'license-files = [',
          '  "LICENSE",',
          '  "LICENSES/*.txt",',
          ']',
          '',
        ].join('\n'),
        'utf8',
      );
      const pyManifests = parseRootManifestLicenses(dir);
      assert.deepEqual(pyManifests[0].licenseFiles, ['LICENSE', 'LICENSES/*.txt']);

      fs.writeFileSync(
        path.join(dir, 'REUSE.toml'),
        [
          'version = 1',
          '',
          '[[annotations]]',
          'path = [',
          '  "docs/[0-9]*.md",',
          '  "docs/guide.md",',
          ']',
          'SPDX-License-Identifier = "CC-BY-4.0"',
          '',
        ].join('\n'),
        'utf8',
      );
      const reuse = parseReuseToml(dir);
      assert.deepEqual(reuse.annotations[0].paths, ['docs/[0-9]*.md', 'docs/guide.md']);

      fs.rmSync(path.join(dir, 'pyproject.toml'));
      fs.writeFileSync(
        path.join(dir, 'package.json'),
        JSON.stringify({ name: 'demo', license: 'MIT OR GPL-3.0-only' }),
        'utf8',
      );
      const strictExpected = checkLicense({
        cwd: dir,
        config: { mode: 'oss', tier: 1, rules: { license: { expected: 'MIT' } } },
      });
      assert.ok(strictExpected.some((f) => f.ruleId === 'license/manifest-mismatch'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
