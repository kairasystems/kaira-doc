import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { ConfigError, validateConfig } from '../src/config.mjs';
import { LICENSE_VARIANTS, checkMatrix } from '../src/checks/matrix.mjs';
import {
  findRootLicenseFile,
  identifyLicenseText,
  checkLicense,
} from '../src/checks/license.mjs';
import { loadLicenseCatalog, parseSpdxExpression } from '../src/parsers/spdx.mjs';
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

function gitExec(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

function makeTempDir(prefix = 'kaira-license-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('SPDX 3.29 license catalog SSoT', () => {
  it('loads catalog.json with 3.29.0 taxonomy, deprecated GNU IDs, high-risk IDs, and required entry schema', () => {
    const catalog = loadLicenseCatalog();
    assert.equal(catalog.spdxListVersion, '3.29.0');

    for (const gnuId of ['GPL-2.0', 'GPL-3.0', 'LGPL-2.1', 'LGPL-3.0', 'AGPL-3.0']) {
      assert.ok(catalog.deprecatedGnuIds.includes(gnuId), `missing deprecated GNU ID ${gnuId}`);
    }
    for (const riskId of ['BSD-4-Clause', 'JSON', 'OpenSSL', 'RPL-1.5']) {
      assert.ok(catalog.highRiskIds.includes(riskId), `missing high-risk ID ${riskId}`);
    }

    assert.ok(Array.isArray(catalog.licenses) && catalog.licenses.length >= 25);
    const requiredKeys = [
      'id',
      'name',
      'osi',
      'category',
      'deprecatedAliases',
      'requiresNotice',
      'codeSuitable',
      'highRisk',
      'fingerprints',
      'placeholders',
      'templateFile',
      'spdxUrl',
    ];
    for (const entry of catalog.licenses) {
      for (const key of requiredKeys) {
        assert.ok(Object.hasOwn(entry, key), `entry ${entry.id} missing key ${key}`);
      }
      assert.equal(typeof entry.id, 'string');
      assert.equal(typeof entry.osi, 'boolean');
      assert.equal(typeof entry.requiresNotice, 'boolean');
      assert.equal(typeof entry.codeSuitable, 'boolean');
      assert.equal(typeof entry.highRisk, 'boolean');
      assert.ok(Array.isArray(entry.deprecatedAliases));
      assert.ok(Array.isArray(entry.fingerprints));
      assert.ok(Array.isArray(entry.placeholders));
    }

    assert.equal(catalog.byId.get('BSL-1.0')?.osi, true);
    assert.equal(catalog.byId.get('BUSL-1.1')?.osi, false);
    assert.equal(catalog.byId.get('MIT')?.osi, true);
    assert.equal(catalog.byId.get('Apache-2.0')?.osi, true);
    assert.equal(catalog.byId.get('Apache-2.0')?.requiresNotice, true);
    assert.equal(catalog.byId.get('GPL-3.0-or-later')?.osi, true);

    for (const nonOsiId of [
      'FSL-1.1-ALv2',
      'FSL-1.1-MIT',
      'Elastic-2.0',
      'SSPL-1.0',
      'SUL-1.0',
      'PolyForm-Noncommercial-1.0.0',
    ]) {
      assert.equal(catalog.byId.get(nonOsiId)?.osi, false, `${nonOsiId} must be non-OSI`);
    }

    for (const nonCodeId of ['CC-BY-4.0', 'CC0-1.0', 'OFL-1.1', 'OpenMDW-1.1']) {
      assert.equal(
        catalog.byId.get(nonCodeId)?.codeSuitable,
        false,
        `${nonCodeId} must have codeSuitable: false`,
      );
    }
  });
});

describe('SPDX 3.29 recursive-descent expression parser', () => {
  it('parses simple IDs, +, OR/AND/WITH, parentheses, and LicenseRef/DocumentRef', () => {
    const simple = parseSpdxExpression('MIT');
    assert.equal(simple.ok, true);
    assert.deepEqual(simple.licenses, ['MIT']);
    assert.deepEqual(simple.exceptions, []);
    assert.deepEqual(simple.deprecatedGnuIds, []);

    const plus = parseSpdxExpression('GPL-2.0+');
    assert.equal(plus.ok, true);
    assert.deepEqual(plus.licenses, ['GPL-2.0+']);
    assert.deepEqual(plus.deprecatedGnuIds, []);

    const dual = parseSpdxExpression('(MIT OR Apache-2.0)');
    assert.equal(dual.ok, true);
    assert.deepEqual(dual.licenses, ['MIT', 'Apache-2.0']);
    assert.equal(dual.hasOr, true);
    assert.equal(dual.hasAnd, false);

    const withEx = parseSpdxExpression('GPL-2.0-or-later WITH Classpath-exception-2.0');
    assert.equal(withEx.ok, true);
    assert.deepEqual(withEx.licenses, ['GPL-2.0-or-later']);
    assert.deepEqual(withEx.exceptions, ['Classpath-exception-2.0']);

    const precedence = parseSpdxExpression('MIT OR Apache-2.0 AND BSD-3-Clause WITH LLVM-exception');
    assert.equal(precedence.ok, true);
    assert.equal(precedence.ast.type, 'binary');
    assert.equal(precedence.ast.operator, 'OR');
    assert.equal(precedence.ast.right.type, 'binary');
    assert.equal(precedence.ast.right.operator, 'AND');
    assert.equal(precedence.ast.right.right.type, 'with');

    const nested = parseSpdxExpression('MIT AND (Apache-2.0 OR BSD-3-Clause)');
    assert.equal(nested.ok, true);
    assert.deepEqual(nested.licenses, ['MIT', 'Apache-2.0', 'BSD-3-Clause']);
    assert.equal(nested.hasAnd, true);
    assert.equal(nested.hasOr, true);

    const customRef = parseSpdxExpression('LicenseRef-Custom-1.0');
    assert.equal(customRef.ok, true);
    assert.deepEqual(customRef.licenses, ['LicenseRef-Custom-1.0']);

    const docRef = parseSpdxExpression('DocumentRef-spdx-tool-1.2:LicenseRef-MIT-Style-2');
    assert.equal(docRef.ok, true);
    assert.deepEqual(docRef.licenses, ['DocumentRef-spdx-tool-1.2:LicenseRef-MIT-Style-2']);
  });

  it('flags deprecated bare GNU IDs while returning ok: true', () => {
    for (const id of ['GPL-2.0', 'GPL-3.0', 'LGPL-2.1', 'LGPL-3.0', 'AGPL-3.0']) {
      const parsed = parseSpdxExpression(id);
      assert.equal(parsed.ok, true, `${id} should parse syntactically`);
      assert.deepEqual(parsed.deprecatedGnuIds, [id]);
    }

    const combo = parseSpdxExpression('MIT OR GPL-3.0');
    assert.equal(combo.ok, true);
    assert.deepEqual(combo.deprecatedGnuIds, ['GPL-3.0']);
  });

  it('rejects malformed SPDX expressions with ok: false and position without throwing', () => {
    const invalidCases = [
      '',
      '   ',
      null,
      'mit or apache-2.0',
      'MIT or Apache-2.0',
      'MIT OR',
      'AND MIT',
      'MIT Apache-2.0',
      '(MIT',
      '()',
      'MIT)',
      '(MIT OR Apache-2.0) WITH LLVM-exception',
      'MIT WITH',
      'MIT/Apache-2.0',
      'MIT, Apache-2.0',
      'MIT WITH ',
      'LicenseRef-',
    ];
    for (const expr of invalidCases) {
      const res = parseSpdxExpression(expr);
      assert.equal(res.ok, false, `expected invalid for ${JSON.stringify(expr)}`);
      assert.equal(typeof res.error, 'string');
      assert.equal(typeof res.position, 'number');
    }
  });
});

describe('rules.license config validation and COPYING LICENSE variant', () => {
  it('preserves 7-key top-level schema and validates rules.license.*', () => {
    const valid = validateConfig({
      mode: 'oss',
      tier: 1,
      rules: {
        license: {
          allowNonOsiInOss: false,
          requireNotice: true,
          manifestParity: true,
          expected: 'MIT OR Apache-2.0',
          multiArtifactPaths: {
            'docs/': 'CC-BY-4.0',
            'fonts/': 'OFL-1.1',
          },
        },
      },
    });

    assert.deepEqual(Object.keys(valid), [
      'mode',
      'tier',
      'languages',
      'compliance',
      'require',
      'rules',
      'bannedTerms',
    ]);
    assert.equal(valid.rules.license.requireNotice, true);
    assert.equal(valid.rules.license.expected, 'MIT OR Apache-2.0');

    const badConfigs = [
      { rules: { license: 'MIT' } },
      { rules: { license: [] } },
      { rules: { license: null } },
      { rules: { license: { allowNonOsiInOss: 'yes' } } },
      { rules: { license: { requireNotice: 1 } } },
      { rules: { license: { manifestParity: 'true' } } },
      { rules: { license: { expected: '' } } },
      { rules: { license: { expected: 123 } } },
      { rules: { license: { multiArtifactPaths: ['docs/'] } } },
      { rules: { license: { multiArtifactPaths: { 'docs/': '' } } } },
      { rules: { license: { multiArtifactPaths: { 'docs/': 42 } } } },
      { rules: { license: { multiArtifactPaths: { '': 'CC-BY-4.0' } } } },
    ];
    for (const bad of badConfigs) {
      assert.throws(() => validateConfig(bad), ConfigError);
    }
  });

  it('recognizes COPYING in LICENSE_VARIANTS and checkMatrix', () => {
    assert.deepEqual(LICENSE_VARIANTS, ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'COPYING']);

    const dir = makeTempDir();
    try {
      fs.writeFileSync(path.join(dir, 'README.md'), '# App\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'COPYING'), 'GNU GENERAL PUBLIC LICENSE\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'SECURITY.md'), '# Security\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), '# Changelog\n', 'utf8');

      const findings = checkMatrix({
        cwd: dir,
        config: { mode: 'oss', tier: 1 },
        configExists: true,
      });
      assert.deepEqual(findings, []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

const VALID_MIT_TEXT = fs.readFileSync(
  path.resolve(import.meta.dirname, '../LICENSE'),
  'utf8',
);

const VALID_BSL_1_0_TEXT = [
  'Boost Software License - Version 1.0 - August 17th, 2003',
  '',
  'Permission is hereby granted, free of charge, to any person or organization',
  'obtaining a copy of the software and accompanying documentation covered by',
  'this license (the "Software") to use, reproduce, display, distribute,',
  'execute, and transmit the Software, and to prepare derivative works of the',
  'Software, and to permit third-parties to whom the Software is furnished to',
  'do so, all subject to the following terms and conditions.',
  '',
].join('\n');

const VALID_BUSL_1_1_TEXT = [
  'Business Source License 1.1',
  '',
  'Licensor: Example Corp',
  'Licensed Work: Example Engine',
  'Additional Use Grant: None',
  'Change Date: 2029-01-01',
  'Change License: Apache-2.0',
  '',
  'Subject to the terms and conditions of this License, Licensor grants',
  'Licensee a non-exclusive, worldwide right to use and modify the Licensed Work.',
  '',
].join('\n');

describe('checkLicense core hygiene rules', () => {
  it('passes clean full MIT LICENSE in oss and ignores missing LICENSE in commercial or oss', () => {
    const dir = makeTempDir();
    try {
      assert.equal(findRootLicenseFile(dir), null);
      assert.deepEqual(
        checkLicense({ cwd: dir, config: { mode: 'commercial', tier: 1, rules: {} } }),
        [],
      );
      assert.deepEqual(
        checkLicense({ cwd: dir, config: { mode: 'oss', tier: 1, rules: {} } }),
        [],
      );

      fs.writeFileSync(path.join(dir, 'LICENSE'), VALID_MIT_TEXT, 'utf8');
      fs.writeFileSync(path.join(dir, 'README.md'), '# App\n\nOpen source tool.\n', 'utf8');
      assert.equal(findRootLicenseFile(dir), 'LICENSE');
      assert.deepEqual(identifyLicenseText(VALID_MIT_TEXT), ['MIT']);
      assert.deepEqual(
        checkLicense({ cwd: dir, config: { mode: 'oss', tier: 1, rules: {} } }),
        [],
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags license/bare-or-empty on empty or bare IDs while passing short valid texts like 0BSD', () => {
    const dir = makeTempDir();
    try {
      for (const badText of ['', '   \n', 'MIT\n', 'Apache-2.0\n', '# LICENSE\n', 'SPDX-License-Identifier: MIT\n']) {
        fs.writeFileSync(path.join(dir, 'LICENSE'), badText, 'utf8');
        const findings = checkLicense({ cwd: dir, config: { mode: 'oss', tier: 1, rules: {} } });
        assert.ok(
          findings.some((f) => f.ruleId === 'license/bare-or-empty' && f.severity === 'error'),
          `expected bare-or-empty for ${JSON.stringify(badText)}`,
        );
      }

      const shortZeroBsd = [
        'Zero-Clause BSD',
        '',
        'Copyright (c) 2026 Example Author',
        '',
        'Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted.',
        'THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE.',
      ].join('\n');
      fs.writeFileSync(path.join(dir, 'LICENSE'), shortZeroBsd, 'utf8');
      const clean = checkLicense({ cwd: dir, config: { mode: 'oss', tier: 1, rules: {} } });
      assert.deepEqual(clean, []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags license/unpopulated-placeholder with line numbers across MIT, BUSL-1.1, and FSL-1.1', () => {
    const dir = makeTempDir();
    try {
      const mitWithPlaceholder = VALID_MIT_TEXT.replace('2026 Mika Odell', '[yyyy] [fullname]');
      fs.writeFileSync(path.join(dir, 'LICENSE'), mitWithPlaceholder, 'utf8');
      const mitFindings = checkLicense({ cwd: dir, config: { mode: 'oss', tier: 1, rules: {} } });
      assert.equal(mitFindings.length, 1);
      assert.equal(mitFindings[0].ruleId, 'license/unpopulated-placeholder');
      assert.equal(mitFindings[0].severity, 'error');
      assert.equal(mitFindings[0].line, 3);

      const buslPlaceholder = [
        'Business Source License 1.1',
        '',
        'Licensor: <LICENSOR>',
        'Licensed Work: <LICENSED_WORK>',
        'Additional Use Grant: <ADDITIONAL_USE_GRANT>',
        'Change Date: <CHANGE_DATE>',
        'Change License: <CHANGE_LICENSE>',
        'Terms and conditions apply to the software provided hereunder in full.',
      ].join('\n');
      fs.writeFileSync(path.join(dir, 'LICENSE'), buslPlaceholder, 'utf8');
      const buslFindings = checkLicense({
        cwd: dir,
        config: { mode: 'commercial', tier: 1, rules: {} },
      });
      assert.ok(
        buslFindings.some((f) => f.ruleId === 'license/unpopulated-placeholder' && f.line === 3),
      );

      const fslPlaceholder = [
        'Functional Source License, Version 1.1, MIT Future License',
        'Copyright (c) 2026 Example Corp',
        'Permitted Purpose: <PERMITTED_PURPOSE>',
        'The software is made available for the permitted purpose described above under these terms.',
      ].join('\n');
      fs.writeFileSync(path.join(dir, 'LICENSE'), fslPlaceholder, 'utf8');
      const fslFindings = checkLicense({
        cwd: dir,
        config: { mode: 'commercial', tier: 1, rules: {} },
      });
      assert.ok(
        fslFindings.some((f) => f.ruleId === 'license/unpopulated-placeholder' && f.line === 3),
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags license/non-osi-in-oss unless allowNonOsiInOss is true, and allows non-OSI in commercial/open-core', () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(path.join(dir, 'LICENSE'), VALID_BUSL_1_1_TEXT, 'utf8');

      const ossFindings = checkLicense({ cwd: dir, config: { mode: 'oss', tier: 1, rules: {} } });
      assert.ok(
        ossFindings.some((f) => f.ruleId === 'license/non-osi-in-oss' && f.severity === 'error'),
      );

      const allowedFindings = checkLicense({
        cwd: dir,
        config: { mode: 'oss', tier: 1, rules: { license: { allowNonOsiInOss: true } } },
      });
      assert.equal(
        allowedFindings.some((f) => f.ruleId === 'license/non-osi-in-oss'),
        false,
      );

      const commercialFindings = checkLicense({
        cwd: dir,
        config: { mode: 'commercial', tier: 1, rules: {} },
      });
      assert.deepEqual(commercialFindings, []);

      const openCoreFindings = checkLicense({
        cwd: dir,
        config: { mode: 'open-core', tier: 1, rules: {} },
      });
      assert.equal(
        openCoreFindings.some((f) => f.ruleId === 'license/non-osi-in-oss'),
        false,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags license/readme-open-source-mismatch while ignoring negated phrasing', () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(path.join(dir, 'LICENSE'), VALID_BUSL_1_1_TEXT, 'utf8');
      fs.writeFileSync(
        path.join(dir, 'README.md'),
        '# Product\n\nThis project is open-source software.\n',
        'utf8',
      );
      const mismatch = checkLicense({
        cwd: dir,
        config: { mode: 'commercial', tier: 1, rules: {} },
      });
      assert.ok(
        mismatch.some(
          (f) =>
            f.ruleId === 'license/readme-open-source-mismatch' &&
            f.severity === 'error' &&
            f.file === 'README.md' &&
            f.line === 3,
        ),
      );

      fs.writeFileSync(
        path.join(dir, 'README.md'),
        '# Product\n\nThis project is source-available, not open source.\n',
        'utf8',
      );
      const negated = checkLicense({
        cwd: dir,
        config: { mode: 'commercial', tier: 1, rules: {} },
      });
      assert.equal(
        negated.some((f) => f.ruleId === 'license/readme-open-source-mismatch'),
        false,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags license/bsl-busl-collision while passing pure BSL-1.0 in oss', () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(path.join(dir, 'LICENSE'), VALID_BSL_1_0_TEXT, 'utf8');
      const cleanBsl = checkLicense({ cwd: dir, config: { mode: 'oss', tier: 1, rules: {} } });
      assert.deepEqual(cleanBsl, []);

      fs.writeFileSync(
        path.join(dir, 'LICENSE'),
        `${VALID_BUSL_1_1_TEXT}\nSPDX-License-Identifier: BSL-1.0\n`,
        'utf8',
      );
      const textCollision = checkLicense({
        cwd: dir,
        config: { mode: 'commercial', tier: 1, rules: {} },
      });
      assert.ok(
        textCollision.some(
          (f) => f.ruleId === 'license/bsl-busl-collision' && f.severity === 'error',
        ),
      );

      fs.writeFileSync(path.join(dir, 'LICENSE'), VALID_BUSL_1_1_TEXT, 'utf8');
      const expectedCollision = checkLicense({
        cwd: dir,
        config: { mode: 'commercial', tier: 1, rules: { license: { expected: 'BSL-1.0' } } },
      });
      assert.ok(
        expectedCollision.some(
          (f) => f.ruleId === 'license/bsl-busl-collision' && f.severity === 'error',
        ),
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags license/invalid-spdx-expression and license/deprecated-spdx-id', () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(path.join(dir, 'LICENSE'), VALID_MIT_TEXT, 'utf8');
      const invalidExpected = checkLicense({
        cwd: dir,
        config: { mode: 'oss', tier: 1, rules: { license: { expected: 'MIT OR' } } },
      });
      assert.ok(
        invalidExpected.some(
          (f) => f.ruleId === 'license/invalid-spdx-expression' && f.severity === 'error',
        ),
      );

      const deprecatedExpected = checkLicense({
        cwd: dir,
        config: { mode: 'oss', tier: 1, rules: { license: { expected: 'GPL-3.0' } } },
      });
      assert.ok(
        deprecatedExpected.some(
          (f) => f.ruleId === 'license/deprecated-spdx-id' && f.severity === 'error',
        ),
      );

      fs.writeFileSync(
        path.join(dir, 'LICENSE'),
        `${VALID_MIT_TEXT}\nSPDX-License-Identifier: AGPL-3.0\n`,
        'utf8',
      );
      const deprecatedInFile = checkLicense({
        cwd: dir,
        config: { mode: 'oss', tier: 1, rules: {} },
      });
      assert.ok(
        deprecatedInFile.some(
          (f) =>
            f.ruleId === 'license/deprecated-spdx-id' &&
            f.severity === 'error' &&
            f.file === 'LICENSE',
        ),
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('emits warning-only license/high-risk-advisory on high-risk IDs and AND-vs-OR heuristics', () => {
    const dir = makeTempDir();
    try {
      const bsd4Text = [
        'Copyright (c) 2026 Example Corp. All rights reserved.',
        'Redistribution and use in source and binary forms are permitted provided that:',
        'All advertising materials mentioning features or use of this software must display the following acknowledgement: This product includes software developed by Example Corp.',
      ].join('\n');
      fs.writeFileSync(path.join(dir, 'LICENSE'), bsd4Text, 'utf8');
      const bsd4Findings = checkLicense({
        cwd: dir,
        config: { mode: 'commercial', tier: 1, rules: {} },
      });
      assert.ok(
        bsd4Findings.some(
          (f) => f.ruleId === 'license/high-risk-advisory' && f.severity === 'warning',
        ),
      );
      assert.equal(resolveExitCode(bsd4Findings), EXIT_CLEAN);

      fs.writeFileSync(path.join(dir, 'LICENSE'), VALID_MIT_TEXT, 'utf8');
      const andHint = checkLicense({
        cwd: dir,
        config: {
          mode: 'oss',
          tier: 1,
          rules: { license: { expected: 'MIT AND Apache-2.0' } },
        },
      });
      assert.ok(
        andHint.some(
          (f) => f.ruleId === 'license/high-risk-advisory' && f.severity === 'warning',
        ),
      );
      assert.equal(resolveExitCode(andHint), EXIT_CLEAN);

      const gplIncompat = checkLicense({
        cwd: dir,
        config: {
          mode: 'oss',
          tier: 1,
          rules: { license: { expected: 'Apache-2.0 AND GPL-2.0-only' } },
        },
      });
      assert.ok(
        gplIncompat.some(
          (f) => f.ruleId === 'license/high-risk-advisory' && f.severity === 'warning',
        ),
      );

      const disjunctiveNotIncompat = checkLicense({
        cwd: dir,
        config: {
          mode: 'oss',
          tier: 1,
          rules: { license: { expected: '(Apache-2.0 OR GPL-2.0-only) AND MIT' } },
        },
      });
      assert.equal(
        disjunctiveNotIncompat.some((f) => /incompatible/i.test(f.message)),
        false,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags LicenseRef-Proprietary, proprietary LICENSE text, <COMPANY_NAME>, and keeps running checks when LICENSE is bare', () => {
    const dir = makeTempDir();
    try {
      const proprietaryLicense = [
        'Commercial License - Acme Corp Enterprise Edition',
        'Copyright (c) 2026 Acme Corp. All rights reserved.',
        'This software is proprietary and confidential; no rights are granted without a written agreement.',
      ].join('\n');
      fs.writeFileSync(path.join(dir, 'LICENSE'), proprietaryLicense, 'utf8');
      fs.writeFileSync(path.join(dir, 'README.md'), '# Acme\n\nThis is open source.\n', 'utf8');
      const propFindings = checkLicense({ cwd: dir, config: { mode: 'oss', tier: 1, rules: {} } });
      assert.ok(propFindings.some((f) => f.ruleId === 'license/non-osi-in-oss'));
      assert.ok(propFindings.some((f) => f.ruleId === 'license/readme-open-source-mismatch'));

      fs.writeFileSync(path.join(dir, 'LICENSE'), VALID_MIT_TEXT, 'utf8');
      fs.writeFileSync(path.join(dir, 'README.md'), '# Acme\n', 'utf8');
      const licRefFindings = checkLicense({
        cwd: dir,
        config: { mode: 'oss', tier: 1, rules: { license: { expected: 'LicenseRef-Proprietary' } } },
      });
      assert.ok(licRefFindings.some((f) => f.ruleId === 'license/non-osi-in-oss'));

      const commercialPlaceholder = [
        'Commercial License — <COMPANY_NAME> Enterprise Edition',
        'Copyright (c) 2026 Acme Corp',
        'All rights reserved. Proprietary software licensed separately.',
      ].join('\n');
      fs.writeFileSync(path.join(dir, 'LICENSE'), commercialPlaceholder, 'utf8');
      const companyPlaceholder = checkLicense({
        cwd: dir,
        config: { mode: 'commercial', tier: 1, rules: {} },
      });
      assert.ok(
        companyPlaceholder.some(
          (f) => f.ruleId === 'license/unpopulated-placeholder' && f.line === 1,
        ),
      );

      fs.writeFileSync(path.join(dir, 'LICENSE'), 'MIT\n', 'utf8');
      const barePlusOpenCore = checkLicense({
        cwd: dir,
        config: { mode: 'open-core', tier: 2, rules: {} },
      });
      assert.ok(barePlusOpenCore.some((f) => f.ruleId === 'license/bare-or-empty'));
      assert.ok(barePlusOpenCore.some((f) => f.ruleId === 'license/open-core-boundary'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('doc-guard check repoChecks wiring for checkLicense', () => {
  it('surfaces license/* findings in json and sarif, runs on --base, and skips on --changed-only', async () => {
    const dir = makeTempDir();
    try {
      gitExec(['init', '-b', 'main'], dir);
      gitExec(['config', 'user.email', 'test@example.com'], dir);
      gitExec(['config', 'user.name', 'Test User'], dir);

      fs.writeFileSync(
        path.join(dir, '.doc-guard.json'),
        JSON.stringify({ mode: 'oss', tier: 1, languages: ['typescript'] }),
        'utf8',
      );
      fs.writeFileSync(path.join(dir, 'LICENSE'), VALID_BUSL_1_1_TEXT, 'utf8');
      fs.writeFileSync(path.join(dir, 'README.md'), '# App\n\nThis is open source.\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'SECURITY.md'), '# Security\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), '# Changelog\n', 'utf8');
      gitExec(['add', '.'], dir);
      gitExec(['commit', '-m', 'initial commit'], dir);

      const ioJson = createIo();
      const jsonCode = await runCli(['check', '--format', 'json'], {
        cwd: dir,
        stdout: ioJson.stdout,
        stderr: ioJson.stderr,
        probeCommand: () => false,
      });
      assert.equal(jsonCode, EXIT_VIOLATION);
      const report = JSON.parse(ioJson.getOut());
      const ruleIds = new Set(report.findings.map((f) => f.ruleId));
      assert.ok(ruleIds.has('license/non-osi-in-oss'));
      assert.ok(ruleIds.has('license/readme-open-source-mismatch'));

      const ioSarif = createIo();
      const sarifCode = await runCli(['check', '--format', 'sarif'], {
        cwd: dir,
        stdout: ioSarif.stdout,
        stderr: ioSarif.stderr,
        probeCommand: () => false,
      });
      assert.equal(sarifCode, EXIT_VIOLATION);
      const sarif = JSON.parse(ioSarif.getOut());
      const sarifRuleIds = new Set(sarif.runs[0].results.map((r) => r.ruleId));
      assert.ok(sarifRuleIds.has('license/non-osi-in-oss'));

      fs.writeFileSync(path.join(dir, 'NOTES.md'), '# Notes\n', 'utf8');
      const ioBase = createIo();
      const baseCode = await runCli(['check', '--base', 'main', '--format', 'json'], {
        cwd: dir,
        stdout: ioBase.stdout,
        stderr: ioBase.stderr,
        probeCommand: () => false,
      });
      assert.equal(baseCode, EXIT_VIOLATION);

      const ioChangedOnly = createIo();
      const changedOnlyCode = await runCli(
        ['check', '--base', 'main', '--changed-only', '--format', 'json'],
        {
          cwd: dir,
          stdout: ioChangedOnly.stdout,
          stderr: ioChangedOnly.stderr,
          probeCommand: () => false,
        },
      );
      assert.equal(changedOnlyCode, EXIT_CLEAN);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
