import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { EXIT_CLEAN, EXIT_ERROR, EXIT_VIOLATION } from '../src/findings.mjs';
import { runCli } from '../src/cli.mjs';
import { checkCompliance } from '../src/checks/compliance.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeTempDir(prefix = 'kaira-doc-s5-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeRepoFile(dir, relPath, content) {
  const abs = path.join(dir, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
}

describe('checkCompliance: opt-in default & public plane isolation', () => {
  it('returns zero findings when compliance is empty in oss mode without compliance artifacts', () => {
    const dir = makeTempDir();
    try {
      writeRepoFile(dir, 'README.md', '# Example\n');
      const findings = checkCompliance({
        cwd: dir,
        config: { mode: 'oss', tier: 1, compliance: [], rules: {} },
      });
      assert.deepEqual(findings, []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects internal compliance artifacts on oss and open-core public planes even when compliance is []', () => {
    for (const mode of ['oss', 'open-core']) {
      const dir = makeTempDir();
      try {
        writeRepoFile(dir, 'docs/compliance/cra-scope-and-conformity.md', '# Scope\n');
        writeRepoFile(dir, 'docs/runbooks/cra-reporting.md', '# Reporting\n');
        writeRepoFile(dir, 'docs/security/threat-model.md', '# Threat Model\n');

        const findings = checkCompliance({
          cwd: dir,
          config: { mode, tier: 2, compliance: [], rules: {} },
        });

        assert.equal(findings.length, 3, `expected 3 plane-isolation errors for ${mode}`);
        assert.ok(findings.every((f) => f.ruleId === 'compliance/plane-isolation' && f.severity === 'error'));
        assert.deepEqual(
          findings.map((f) => f.file).sort(),
          [
            'docs/compliance/cra-scope-and-conformity.md',
            'docs/runbooks/cra-reporting.md',
            'docs/security/threat-model.md',
          ],
        );
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('rejects enabling cra or soc2 compliance packs on oss and open-core modes without emitting missing-file findings', () => {
    for (const mode of ['oss', 'open-core']) {
      const dir = makeTempDir();
      try {
        const findings = checkCompliance({
          cwd: dir,
          config: { mode, tier: 2, compliance: ['cra', 'soc2'], rules: {} },
        });

        assert.equal(findings.length, 1);
        assert.equal(findings[0].ruleId, 'compliance/plane-isolation');
        assert.equal(findings[0].severity, 'error');
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });
});

function seedValidCraCore(dir) {
  writeRepoFile(
    dir,
    'docs/compliance/cra-scope-and-conformity.md',
    [
      '---',
      'record_type: compliance',
      'owner: "@security-team"',
      'last_reviewed: 2026-12-01',
      'audience: internal',
      '---',
      '# CRA Scope',
      'Article 2 remote data processing applicability: In Scope.',
      'Product Class: Important Class I.',
      '',
    ].join('\n'),
  );
  writeRepoFile(
    dir,
    'docs/runbooks/cra-reporting.md',
    [
      '---',
      'record_type: runbook',
      'owner: "@security-oncall"',
      'last_tested: 2026-12-01',
      'audience: internal',
      'alert_ids: [CRA_VULN]',
      '---',
      '# CRA Reporting',
      '## Symptoms',
      'Active exploitation alert.',
      '## Triage',
      'Use ENISA Single Reporting Platform (SRP).',
      'Submit 24h early warning, 72h notification, and final report within 14 days or 1 month.',
      '## Mitigation',
      'Deploy patch.',
      '## Rollback',
      'Revert mitigation.',
      '## Escalation',
      'Notify legal.',
      '',
    ].join('\n'),
  );
  writeRepoFile(
    dir,
    'docs/security/threat-model.md',
    [
      '---',
      'record_type: compliance',
      'owner: "@security-team"',
      'last_reviewed: 2026-12-01',
      'review_cadence_days: 90',
      'audience: internal',
      '---',
      '# Threat Model',
      'STRIDE analysis.',
      '',
    ].join('\n'),
  );
  writeRepoFile(
    dir,
    'docs/compliance/annex-vii-manifest.json',
    JSON.stringify(
      {
        releaseCommitSha: '0123456789abcdef0123456789abcdef01234567',
        sbomUri: 's3://worm-bucket/sbom.cdx.json',
        wormRetentionUri: 's3://worm-bucket/annex-vii.tar.zst',
        retentionYears: 10,
        supportEndOfLifeDate: '2030-12-31',
      },
      null,
      2,
    ) + '\n',
  );
}

describe('checkCompliance: CRA core artifacts (Art. 2, Art. 14, threat model, Annex VII)', () => {
  it('passes a complete commercial repo satisfying all CRA core invariants', () => {
    const dir = makeTempDir();
    try {
      seedValidCraCore(dir);

      const findings = checkCompliance({
        cwd: dir,
        config: { mode: 'commercial', tier: 3, compliance: ['cra'], rules: {} },
        now: '2026-12-09',
      });

      assert.deepEqual(findings, []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags missing CRA core artifacts when commercial repo enables cra pack', () => {
    const dir = makeTempDir();
    try {
      const findings = checkCompliance({
        cwd: dir,
        config: { mode: 'commercial', tier: 3, compliance: ['cra'], rules: {} },
        now: '2026-12-09',
      });

      assert.deepEqual(
        findings.map((f) => f.ruleId).sort(),
        [
          'compliance/cra-annex-vii-missing',
          'compliance/cra-reporting-missing',
          'compliance/cra-scope-missing',
          'compliance/cra-threat-model-missing',
        ],
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('validates Art. 2 scope gate, Art. 14 ENISA SRP runbook invariants, threat model freshness, and Annex VII WORM/EOL fields', () => {
    const dir = makeTempDir();
    try {
      writeRepoFile(
        dir,
        'docs/compliance/cra-scope-and-conformity.md',
        [
          '---',
          'record_type: compliance',
          'owner: "@security-team"',
          'last_reviewed: 2026-12-01',
          'audience: public',
          '---',
          '# Scope',
          'Missing scope details.',
          '',
        ].join('\n'),
      );
      writeRepoFile(
        dir,
        'docs/runbooks/cra-reporting.md',
        [
          '---',
          'record_type: runbook',
          'owner: ""',
          'last_tested: 2026-02-30',
          'audience: public',
          'alert_ids: []',
          '---',
          '# Reporting',
          'Only 24h mentioned here.',
          '',
        ].join('\n'),
      );
      writeRepoFile(
        dir,
        'docs/security/threat-model.md',
        [
          '---',
          'record_type: compliance',
          'owner: "@security-team"',
          'last_reviewed: 2026-01-01',
          'review_cadence_days: 90',
          'audience: internal',
          '---',
          '# Threat Model',
          'Stale.',
          '',
        ].join('\n'),
      );
      writeRepoFile(
        dir,
        'docs/compliance/annex-vii-manifest.json',
        JSON.stringify({
          releaseCommitSha: 'not-a-sha',
          sbomUri: '<placeholder-sbom-uri>',
          wormRetentionUri: 'ftp://insecure/worm',
          retentionYears: 5,
          supportEndOfLifeDate: '2030-02-30',
        }),
      );

      const findings = checkCompliance({
        cwd: dir,
        config: { mode: 'commercial', tier: 3, compliance: ['cra'], rules: {} },
        now: '2026-12-09',
      });

      const ruleIds = new Set(findings.map((f) => f.ruleId));
      assert.ok(ruleIds.has('compliance/cra-scope-invalid'));
      assert.ok(ruleIds.has('compliance/cra-scope-incomplete'));
      assert.ok(ruleIds.has('compliance/cra-reporting-runbook'));
      assert.ok(ruleIds.has('compliance/cra-reporting-incomplete'));
      assert.ok(ruleIds.has('compliance/cra-threat-model-stale'));
      assert.ok(ruleIds.has('compliance/cra-annex-vii-invalid'));
      assert.equal(
        findings.filter((f) => f.ruleId === 'compliance/cra-annex-vii-invalid').length,
        5,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('enforces full ADR-0003 runbook sections and compliance frontmatter even without checkFrontmatter', () => {
    const dir = makeTempDir();
    try {
      seedValidCraCore(dir);
      writeRepoFile(
        dir,
        'docs/compliance/cra-scope-and-conformity.md',
        [
          '---',
          'record_type: explanation',
          'audience: internal',
          '---',
          '# CRA Scope',
          'Article 2 remote data processing applicability: In Scope.',
          'Product Class: Important Class I.',
          '',
        ].join('\n'),
      );
      writeRepoFile(
        dir,
        'docs/runbooks/cra-reporting.md',
        [
          '---',
          'record_type: runbook',
          'owner: "@security-oncall"',
          'last_tested: 2026-12-01',
          'audience: internal',
          'alert_ids: [CRA_VULN]',
          '---',
          '# CRA Reporting',
          'Use ENISA Single Reporting Platform (SRP) within 24h, 72h, 14 days, or 1 month.',
          '',
        ].join('\n'),
      );

      const findings = checkCompliance({
        cwd: dir,
        config: {
          mode: 'commercial',
          tier: 3,
          compliance: ['cra'],
          rules: { sbomPath: '../../outside.json' },
        },
        now: '2026-12-09',
      });

      const ruleIds = new Set(findings.map((f) => f.ruleId));
      assert.ok(ruleIds.has('compliance/cra-scope-invalid'));
      assert.ok(ruleIds.has('compliance/cra-reporting-runbook'));
      assert.ok(ruleIds.has('compliance/cra-sbom-invalid'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('checkCompliance: July 2026 CISA SBOM Minimum Elements + EUVD/VEX', () => {
  it('validates a complete CycloneDX SBOM with CISA 2026 minimum elements and EUVD/VEX metadata', () => {
    const dir = makeTempDir();
    try {
      seedValidCraCore(dir);
      writeRepoFile(
        dir,
        'sbom.cdx.json',
        JSON.stringify({
          bomFormat: 'CycloneDX',
          specVersion: '1.6',
          metadata: {
            authors: [{ name: 'Security Release Bot' }],
            lifecycles: [{ phase: 'build' }],
            properties: [{ name: 'eu:cra:euvd:status', value: 'monitored' }],
          },
          components: [
            {
              name: 'example-lib',
              publisher: 'unknown',
              purl: 'pkg:npm/example-lib@1.2.3',
              hashes: [{ alg: 'SHA-256', content: 'abc123def456' }],
              licenses: [{ license: { id: 'MIT' } }],
            },
          ],
        }),
      );

      const findings = checkCompliance({
        cwd: dir,
        config: {
          mode: 'commercial',
          tier: 3,
          compliance: ['cra'],
          rules: { sbomPath: 'sbom.cdx.json' },
        },
        now: '2026-12-09',
      });

      assert.deepEqual(findings, []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('validates a complete SPDX SBOM with CISA 2026 minimum elements and EUVD/VEX metadata', () => {
    const dir = makeTempDir();
    try {
      seedValidCraCore(dir);
      writeRepoFile(
        dir,
        'sbom.spdx.json',
        JSON.stringify({
          spdxVersion: 'SPDX-2.3',
          creationInfo: {
            creators: ['Organization: Example Corp'],
            generationContext: 'build',
          },
          annotations: [{ annotator: 'Tool: scanner', comment: 'EUVD/VEX monitored' }],
          packages: [
            {
              name: 'example-pkg',
              supplier: 'Organization: Upstream',
              licenseConcluded: 'unknown',
              checksums: [{ algorithm: 'SHA256', checksumValue: 'deadbeef' }],
              externalRefs: [
                {
                  referenceCategory: 'PACKAGE-MANAGER',
                  referenceType: 'purl',
                  referenceLocator: 'pkg:pypi/example-pkg@0.9.0',
                },
              ],
            },
          ],
        }),
      );

      const findings = checkCompliance({
        cwd: dir,
        config: {
          mode: 'commercial',
          tier: 3,
          compliance: ['cra'],
          rules: { sbomPath: 'sbom.spdx.json' },
        },
        now: '2026-12-09',
      });

      assert.deepEqual(findings, []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags missing configured SBOM, unknown SBOM format, missing CISA 2026 elements, and missing EUVD/VEX metadata', () => {
    const dirMissing = makeTempDir();
    const dirUnknownFormat = makeTempDir();
    const dirIncompleteCdx = makeTempDir();
    const dirIncompleteSpdx = makeTempDir();
    try {
      seedValidCraCore(dirMissing);
      const missingFindings = checkCompliance({
        cwd: dirMissing,
        config: {
          mode: 'commercial',
          tier: 3,
          compliance: ['cra'],
          rules: { sbomPath: 'dist/sbom.json' },
        },
        now: '2026-12-09',
      });
      assert.deepEqual(missingFindings.map((f) => f.ruleId), ['compliance/cra-sbom-missing']);

      seedValidCraCore(dirUnknownFormat);
      writeRepoFile(dirUnknownFormat, 'sbom.json', JSON.stringify({ format: 'custom' }));
      const formatFindings = checkCompliance({
        cwd: dirUnknownFormat,
        config: {
          mode: 'commercial',
          tier: 3,
          compliance: ['cra'],
          rules: { sbomPath: 'sbom.json' },
        },
        now: '2026-12-09',
      });
      assert.deepEqual(formatFindings.map((f) => f.ruleId), ['compliance/cra-sbom-format']);

      seedValidCraCore(dirIncompleteCdx);
      writeRepoFile(
        dirIncompleteCdx,
        'sbom.cdx.json',
        JSON.stringify({
          bomFormat: 'CycloneDX',
          specVersion: '',
          metadata: {},
          components: [{ name: 'bare-pkg' }],
        }),
      );
      const incompleteCdx = checkCompliance({
        cwd: dirIncompleteCdx,
        config: {
          mode: 'commercial',
          tier: 3,
          compliance: ['cra'],
          rules: { sbomPath: 'sbom.cdx.json' },
        },
        now: '2026-12-09',
      });
      const cdxRules = new Set(incompleteCdx.map((f) => f.ruleId));
      assert.ok(cdxRules.has('compliance/cra-sbom-cisa-element'));
      assert.ok(cdxRules.has('compliance/cra-sbom-euvd-vex'));

      seedValidCraCore(dirIncompleteSpdx);
      writeRepoFile(
        dirIncompleteSpdx,
        'sbom.spdx.json',
        JSON.stringify({
          spdxVersion: 'SPDX-2.3',
          creationInfo: { creators: [] },
          packages: [{ name: 'bare-spdx' }],
        }),
      );
      const incompleteSpdx = checkCompliance({
        cwd: dirIncompleteSpdx,
        config: {
          mode: 'commercial',
          tier: 3,
          compliance: ['cra'],
          rules: { sbomPath: 'sbom.spdx.json' },
        },
        now: '2026-12-09',
      });
      const spdxRules = new Set(incompleteSpdx.map((f) => f.ruleId));
      assert.ok(spdxRules.has('compliance/cra-sbom-cisa-element'));
      assert.ok(spdxRules.has('compliance/cra-sbom-euvd-vex'));
    } finally {
      for (const d of [dirMissing, dirUnknownFormat, dirIncompleteCdx, dirIncompleteSpdx]) {
        fs.rmSync(d, { recursive: true, force: true });
      }
    }
  });
});

function seedValidSoc2(dir) {
  writeRepoFile(
    dir,
    '.github/PULL_REQUEST_TEMPLATE.md',
    [
      '## Linked Change Ticket',
      '- Ticket: JIRA-123',
      '## Risk & Security Impact Assessment',
      '- Security impact: Low',
      '## Rollback Plan',
      '- Revert commit',
      '',
    ].join('\n'),
  );
  writeRepoFile(
    dir,
    '.github/CODEOWNERS',
    [
      '* @eng-team',
      '/.github/ @sec-team',
      '/.github/workflows/ @sec-team',
      '/AGENTS.md @sec-team',
      '/CLAUDE.md @sec-team',
      '/GEMINI.md @sec-team',
      '/skills/ @sec-team',
      '',
    ].join('\n'),
  );
  writeRepoFile(
    dir,
    'docs/runbooks/ir-drill.md',
    [
      '---',
      'record_type: runbook',
      'owner: "@sre-oncall"',
      'last_tested: 2026-12-01',
      'review_cadence_days: 90',
      'audience: internal',
      'alert_ids: [INCIDENT_SEV1]',
      '---',
      '# IR Drill',
      '## Symptoms',
      'Alert.',
      '## Triage',
      'Check.',
      '## Mitigation',
      'Mitigate.',
      '## Rollback',
      'Rollback.',
      '## Escalation',
      'Page.',
      '',
    ].join('\n'),
  );
  writeRepoFile(
    dir,
    'docs/compliance/soc2-control-map.md',
    [
      '---',
      'record_type: compliance',
      'owner: "@compliance-team"',
      'last_reviewed: 2026-12-01',
      'audience: internal',
      '---',
      '# SOC 2 Control Map',
      '- CC6: `.github/CODEOWNERS`',
      '- CC7: `docs/runbooks/`',
      '- CC8: `.github/PULL_REQUEST_TEMPLATE.md`',
      '',
    ].join('\n'),
  );
}

describe('checkCompliance: SOC 2 Type II CC6-CC8 pack', () => {
  it('passes a commercial repo satisfying all SOC 2 CC6-CC8 requirements', () => {
    const dir = makeTempDir();
    try {
      seedValidSoc2(dir);

      const findings = checkCompliance({
        cwd: dir,
        config: { mode: 'commercial', tier: 3, compliance: ['soc2'], rules: {} },
        now: '2026-12-09',
      });

      assert.deepEqual(findings, []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags missing SOC 2 artifacts when commercial repo enables soc2 pack', () => {
    const dir = makeTempDir();
    try {
      const findings = checkCompliance({
        cwd: dir,
        config: { mode: 'commercial', tier: 3, compliance: ['soc2'], rules: {} },
        now: '2026-12-09',
      });

      assert.deepEqual(
        findings.map((f) => f.ruleId).sort(),
        [
          'compliance/soc2-codeowners-missing',
          'compliance/soc2-control-map-missing',
          'compliance/soc2-pr-template-missing',
          'compliance/soc2-runbooks-missing',
        ],
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags incomplete PR template, unlocked CODEOWNERS, stale runbook drills, and incomplete SOC 2 control map', () => {
    const dir = makeTempDir();
    try {
      writeRepoFile(dir, '.github/PULL_REQUEST_TEMPLATE.md', '## Summary\nJust a description.\n');
      writeRepoFile(dir, '.github/CODEOWNERS', '/AGENTS.md @sec-team\n* @everyone\n');
      writeRepoFile(
        dir,
        'docs/runbooks/stale-drill.md',
        [
          '---',
          'record_type: runbook',
          'owner: "@sre-oncall"',
          'last_tested: 2026-01-01',
          'review_cadence_days: 90',
          'audience: internal',
          'alert_ids: [DR_ALERT]',
          '---',
          '# Stale Drill',
          '',
        ].join('\n'),
      );
      writeRepoFile(
        dir,
        'docs/compliance/soc2-control-map.md',
        [
          '---',
          'record_type: compliance',
          'owner: "@compliance-team"',
          'last_reviewed: 2026-12-01',
          'audience: public',
          '---',
          '# Control Map',
          'Only mentions CC6 without other criteria or evidence.',
          '',
        ].join('\n'),
      );

      const findings = checkCompliance({
        cwd: dir,
        config: { mode: 'commercial', tier: 3, compliance: ['soc2'], rules: {} },
        now: '2026-12-09',
      });

      const ruleIds = new Set(findings.map((f) => f.ruleId));
      assert.ok(ruleIds.has('compliance/soc2-pr-template-incomplete'));
      assert.ok(ruleIds.has('compliance/soc2-codeowners-locks'));
      assert.ok(ruleIds.has('compliance/soc2-runbook-invalid'));
      assert.ok(ruleIds.has('compliance/soc2-runbook-drill-stale'));
      assert.ok(ruleIds.has('compliance/soc2-control-map-invalid'));
      assert.ok(ruleIds.has('compliance/soc2-control-map-incomplete'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('doc-guard check CLI compliance integration & shipped references/templates', () => {
  it('runs check --compliance cra,soc2 via runCli across json and sarif formats', async () => {
    const dir = makeTempDir();
    try {
      writeRepoFile(
        dir,
        '.doc-guard.json',
        JSON.stringify({
          mode: 'commercial',
          tier: 3,
          languages: [],
          compliance: [],
          require: [],
          rules: { sbomPath: 'sbom.cdx.json' },
          bannedTerms: [],
        }),
      );
      writeRepoFile(dir, 'README.md', '# Commercial Service\n');
      writeRepoFile(dir, 'CONTRIBUTING.md', '# Contributing\n');
      writeRepoFile(dir, 'SUPPORT.md', '# Support\n');
      writeRepoFile(dir, 'SECURITY.md', '# Security\n');
      writeRepoFile(dir, 'CHANGELOG.md', '# Changelog\n');
      writeRepoFile(dir, 'ARCHITECTURE.md', '# Architecture\n');
      writeRepoFile(dir, 'docs/postmortems/.gitkeep', '');
      writeRepoFile(
        dir,
        'docs/adr/README.md',
        '# Architecture Decision Records\n\n| ID | Title | Status | Date | File |\n|---|---|---|---|---|\n',
      );
      seedValidCraCore(dir);
      seedValidSoc2(dir);
      writeRepoFile(
        dir,
        'sbom.cdx.json',
        JSON.stringify({
          bomFormat: 'CycloneDX',
          specVersion: '1.6',
          metadata: {
            authors: [{ name: 'Release Bot' }],
            lifecycles: [{ phase: 'build' }],
            properties: [{ name: 'eu:cra:euvd', value: 'tracked' }],
          },
          components: [
            {
              name: 'core-sdk',
              supplier: { name: 'Example Corp' },
              purl: 'pkg:npm/core-sdk@1.0.0',
              hashes: [{ alg: 'SHA-256', content: '0123456789abcdef' }],
              licenses: [{ license: { id: 'Apache-2.0' } }],
            },
          ],
        }),
      );

      let jsonOut = '';
      const cleanCode = await runCli(
        ['check', '--compliance', 'cra,soc2', '--format', 'json'],
        {
          cwd: dir,
          now: '2026-12-09',
          stdout: (c) => {
            jsonOut += c;
          },
          stderr: () => {},
          probeCommand: () => false,
        },
      );
      assert.equal(cleanCode, EXIT_CLEAN, jsonOut);
      const parsedJson = JSON.parse(jsonOut);
      assert.equal(parsedJson.summary.errors, 0);

      writeRepoFile(
        dir,
        'docs/compliance/annex-vii-manifest.json',
        JSON.stringify({
          releaseCommitSha: '0123456789abcdef0123456789abcdef01234567',
          sbomUri: 's3://worm-bucket/sbom.cdx.json',
          wormRetentionUri: 's3://worm-bucket/annex-vii.tar.zst',
          retentionYears: 3,
          supportEndOfLifeDate: '2030-12-31',
        }),
      );

      let sarifOut = '';
      const failCode = await runCli(
        ['check', '--compliance', 'cra,soc2', '--format', 'sarif'],
        {
          cwd: dir,
          now: '2026-12-09',
          stdout: (c) => {
            sarifOut += c;
          },
          stderr: () => {},
          probeCommand: () => false,
        },
      );
      assert.equal(failCode, EXIT_VIOLATION);
      const sarif = JSON.parse(sarifOut);
      const ruleIds = sarif.runs[0].results.map((r) => r.ruleId);
      assert.ok(ruleIds.includes('compliance/cra-annex-vii-invalid'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exits 2 when --compliance specifies an unknown pack', async () => {
    const dir = makeTempDir();
    try {
      let errOut = '';
      const code = await runCli(['check', '--compliance', 'hipaa'], {
        cwd: dir,
        stdout: () => {},
        stderr: (c) => {
          errOut += c;
        },
        probeCommand: () => false,
      });
      assert.equal(code, EXIT_ERROR);
      assert.match(errOut, /Unknown compliance pack/i);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('ships BOM-free LF compliance references and templates with explicit non-legal-counsel disclaimers', () => {
    const expectedFiles = [
      'references/compliance/cra.md',
      'references/compliance/soc2.md',
      'templates/compliance/cra-scope-and-conformity.md',
      'templates/compliance/cra-reporting.md',
      'templates/compliance/threat-model.md',
      'templates/compliance/annex-vii-manifest.json',
      'templates/compliance/soc2-control-map.md',
      'templates/compliance/PULL_REQUEST_TEMPLATE.md',
    ];

    for (const rel of expectedFiles) {
      const abs = path.join(REPO_ROOT, rel);
      assert.ok(fs.existsSync(abs), `Expected shipped compliance file: ${rel}`);
      const buf = fs.readFileSync(abs);
      assert.ok(!(buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf), `${rel} must be BOM-free`);
      const text = buf.toString('utf8');
      assert.ok(!text.includes('\r\n'), `${rel} must use LF line endings`);
      assert.match(text, /disclaimer/i, `${rel} must contain an explicit disclaimer`);
      assert.match(text, /not formal legal/i, `${rel} must state it is not formal legal counsel`);
    }
  });
});



