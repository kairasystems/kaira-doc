import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { EXIT_CLEAN, EXIT_VIOLATION } from '../src/findings.mjs';
import { runCli } from '../src/cli.mjs';
import { parseFrontmatter } from '../src/parsers/frontmatter.mjs';
import {
  isGovernedDoc,
  checkFrontmatter,
  checkDiataxisFolders,
} from '../src/checks/frontmatter.mjs';
import { checkFreshness } from '../src/checks/freshness.mjs';
import {
  slugifyHeading,
  extractHeadings,
  extractMarkdownLinks,
  checkLinks,
} from '../src/checks/links.mjs';
import { getRequiredArtifacts, checkMatrix } from '../src/checks/matrix.mjs';

function makeTempDir(prefix = 'kaira-doc-s2-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeDoc(dir, relPath, content) {
  const abs = path.join(dir, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
}

describe('YAML frontmatter parser', () => {
  it('returns hasFrontmatter=false for plain markdown without leading ---', () => {
    const md = '# Title\n\nSome body text.\n---\nnot frontmatter\n';
    const result = parseFrontmatter(md);
    assert.deepEqual(result, {
      hasFrontmatter: false,
      data: null,
      error: null,
      body: md,
      startLine: null,
      endLine: null,
      keyLines: {},
    });
  });

  it('parses scalars, ISO dates as strings, inline arrays, block lists, comments, and keyLines', () => {
    const md = [
      '---',
      '# Header comment',
      'diataxis: tutorial',
      'owner: "@docs-team"',
      "audience: 'public'",
      'last_reviewed: 2026-12-09',
      'review_cadence_days: 90',
      'published: true',
      'deprecated: false',
      '',
      'tags: [alpha, "beta-1", \'gamma\']',
      'empty_inline: []',
      'alert_ids:',
      '  - ALERT-101',
      '  - "ALERT-202"',
      '---',
      '# Getting Started',
      'Body line',
      '',
    ].join('\n');

    const result = parseFrontmatter(md);
    assert.equal(result.hasFrontmatter, true);
    assert.equal(result.error, null);
    assert.equal(result.startLine, 1);
    assert.equal(result.endLine, 16);
    assert.equal(result.body, '# Getting Started\nBody line\n');
    assert.deepEqual(result.data, {
      diataxis: 'tutorial',
      owner: '@docs-team',
      audience: 'public',
      last_reviewed: '2026-12-09',
      review_cadence_days: 90,
      published: true,
      deprecated: false,
      tags: ['alpha', 'beta-1', 'gamma'],
      empty_inline: [],
      alert_ids: ['ALERT-101', 'ALERT-202'],
    });
    assert.deepEqual(result.keyLines, {
      diataxis: 3,
      owner: 4,
      audience: 5,
      last_reviewed: 6,
      review_cadence_days: 7,
      published: 8,
      deprecated: 9,
      tags: 11,
      empty_inline: 12,
      alert_ids: 13,
    });
  });

  it('normalizes CRLF line endings before parsing', () => {
    const md = '---\r\ndiataxis: reference\r\n...\r\n# Ref\r\n';
    const result = parseFrontmatter(md);
    assert.equal(result.hasFrontmatter, true);
    assert.equal(result.error, null);
    assert.deepEqual(result.data, { diataxis: 'reference' });
    assert.equal(result.endLine, 3);
    assert.equal(result.body, '# Ref\n');
  });

  it('returns error without throwing on unterminated frontmatter or malformed lines', () => {
    const unterminated = '---\ndiataxis: tutorial\n# Oops no closing fence\n';
    const res1 = parseFrontmatter(unterminated);
    assert.equal(res1.hasFrontmatter, true);
    assert.equal(res1.data, null);
    assert.match(res1.error, /unterminated/i);

    const badLine = '---\ndiataxis: tutorial\nnot a key value line\n---\n# Body\n';
    const res2 = parseFrontmatter(badLine);
    assert.equal(res2.hasFrontmatter, true);
    assert.equal(res2.data, null);
    assert.match(res2.error, /line 3/i);
  });
});

describe('frontmatter schema, Diátaxis purity, and runbook checks', () => {
  it('identifies governed docs excluding docs/adr/, docs/_includes/, and root markdown files', () => {
    assert.equal(isGovernedDoc('docs/guide.md'), true);
    assert.equal(isGovernedDoc('docs\\tutorials\\start.md'), true);
    assert.equal(isGovernedDoc('docs/adr/0001-arch.md'), false);
    assert.equal(isGovernedDoc('docs/adr/superseded/0001-old.md'), false);
    assert.equal(isGovernedDoc('docs/_includes/snippet.md'), false);
    assert.equal(isGovernedDoc('README.md'), false);
    assert.equal(isGovernedDoc('docs/assets/diagram.png'), false);
  });

  it('enforces missing/malformed frontmatter, exclusive discriminator, valid enums, and folder-quadrant purity', () => {
    const dir = makeTempDir();
    try {
      writeDoc(dir, 'README.md', '# Root file without frontmatter\n');
      writeDoc(dir, 'docs/no-fm.md', '# Missing frontmatter\n');
      writeDoc(dir, 'docs/bad-fm.md', '---\ndiataxis: tutorial\n');
      writeDoc(dir, 'docs/both.md', '---\ndiataxis: tutorial\nrecord_type: rfc\n---\n# Both\n');
      writeDoc(dir, 'docs/neither.md', '---\nowner: "@team"\n---\n# Neither\n');
      writeDoc(dir, 'docs/bad-quadrant.md', '---\ndiataxis: guide\n---\n# Bad quadrant\n');
      writeDoc(dir, 'docs/bad-record.md', '---\nrecord_type: memo\n---\n# Bad record\n');
      writeDoc(dir, 'docs/tutorials/wrong.md', '---\ndiataxis: reference\n---\n# Mismatch\n');
      writeDoc(dir, 'docs/tutorials/right.md', '---\ndiataxis: tutorial\n---\n# Right\n');

      const findings = checkFrontmatter({
        cwd: dir,
        config: { mode: 'oss', tier: 1 },
        targetFiles: [
          'README.md',
          'docs/no-fm.md',
          'docs/bad-fm.md',
          'docs/both.md',
          'docs/neither.md',
          'docs/bad-quadrant.md',
          'docs/bad-record.md',
          'docs/tutorials/wrong.md',
          'docs/tutorials/right.md',
        ],
      });

      const byFile = (file) => findings.filter((f) => f.file === file).map((f) => f.ruleId);
      assert.deepEqual(byFile('README.md'), []);
      assert.deepEqual(byFile('docs/no-fm.md'), ['docs/frontmatter-missing']);
      assert.deepEqual(byFile('docs/bad-fm.md'), ['docs/frontmatter-invalid']);
      assert.deepEqual(byFile('docs/both.md'), ['docs/frontmatter-discriminator']);
      assert.deepEqual(byFile('docs/neither.md'), ['docs/frontmatter-discriminator']);
      assert.deepEqual(byFile('docs/bad-quadrant.md'), ['docs/diataxis-invalid']);
      assert.deepEqual(byFile('docs/bad-record.md'), ['docs/record-type-invalid']);
      assert.deepEqual(byFile('docs/tutorials/wrong.md'), ['docs/diataxis-folder-mismatch']);
      assert.deepEqual(byFile('docs/tutorials/right.md'), []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('requires only discriminator at Tier 1 while requiring owner, valid calendar date, and audience at Tier 2+', () => {
    const dir = makeTempDir();
    try {
      writeDoc(dir, 'docs/minimal.md', '---\ndiataxis: explanation\n---\n# Why\n');
      writeDoc(
        dir,
        'docs/bad-date.md',
        '---\ndiataxis: reference\nowner: "@api"\nlast_reviewed: 2026-02-30\naudience: public\n---\n# Ref\n',
      );
      writeDoc(
        dir,
        'docs/bad-audience.md',
        '---\ndiataxis: how-to\nowner: "@api"\nlast_reviewed: 2026-12-01\naudience: everyone\n---\n# How\n',
      );
      writeDoc(
        dir,
        'docs/tier2-ok.md',
        '---\ndiataxis: how-to\nowner: "@api"\nlast_reviewed: 2026-12-01\naudience: public\nreview_cadence_days: 90\ntier_gate: 2\n---\n# How\n',
      );

      const t1Findings = checkFrontmatter({
        cwd: dir,
        config: { mode: 'oss', tier: 1 },
        targetFiles: ['docs/minimal.md'],
      });
      assert.deepEqual(t1Findings, []);

      const t2Findings = checkFrontmatter({
        cwd: dir,
        config: { mode: 'oss', tier: 2 },
        targetFiles: [
          'docs/minimal.md',
          'docs/bad-date.md',
          'docs/bad-audience.md',
          'docs/tier2-ok.md',
        ],
      });

      const minimalRules = t2Findings.filter((f) => f.file === 'docs/minimal.md').map((f) => f.ruleId);
      assert.equal(minimalRules.length, 3);
      assert.ok(t2Findings.some((f) => f.file === 'docs/bad-date.md' && f.severity === 'error'));
      assert.ok(t2Findings.some((f) => f.file === 'docs/bad-audience.md' && f.severity === 'error'));
      assert.deepEqual(
        t2Findings.filter((f) => f.file === 'docs/tier2-ok.md'),
        [],
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('enforces alert-bound runbook contract (record_type, owner, last_tested, alert_ids, audience: internal, and 5 sections)', () => {
    const dir = makeTempDir();
    try {
      writeDoc(
        dir,
        'docs/runbooks/good-db.md',
        [
          '---',
          'record_type: runbook',
          'owner: "@sre"',
          'last_tested: 2026-12-01',
          'audience: internal',
          'alert_ids:',
          '  - DB_CONN_POOL_EXHAUSTED',
          '---',
          '# DB Pool Exhaustion',
          '## Symptoms',
          'High 5xx rate.',
          '## Triage',
          'Check pg_stat_activity.',
          '## Mitigation',
          'Scale pooler.',
          '## Rollback',
          'Revert config.',
          '## Escalation',
          'Page primary DBA.',
          '',
        ].join('\n'),
      );

      writeDoc(
        dir,
        'docs/runbooks/bad-db.md',
        [
          '---',
          'record_type: runbook',
          'owner: "@sre"',
          'last_tested: 2026-12-01',
          'audience: public',
          'alert_ids: []',
          '---',
          '# Broken Runbook',
          '## Symptoms',
          'Only symptoms here.',
          '',
        ].join('\n'),
      );

      const findings = checkFrontmatter({
        cwd: dir,
        config: { mode: 'commercial', tier: 2 },
        targetFiles: ['docs/runbooks/good-db.md', 'docs/runbooks/bad-db.md'],
      });

      assert.deepEqual(
        findings.filter((f) => f.file === 'docs/runbooks/good-db.md'),
        [],
      );
      const badRules = new Set(
        findings.filter((f) => f.file === 'docs/runbooks/bad-db.md').map((f) => f.ruleId),
      );
      assert.equal(badRules.has('docs/runbook-audience'), true);
      assert.equal(badRules.has('docs/runbook-alert-ids'), true);
      assert.equal(badRules.has('docs/runbook-sections'), true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects empty Diátaxis quadrant folders and warns on quadrant folders at Tier 1', () => {
    const dir = makeTempDir();
    try {
      fs.mkdirSync(path.join(dir, 'docs', 'tutorials'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'docs', 'how-to'), { recursive: true });
      writeDoc(dir, 'docs/how-to/deploy.md', '---\ndiataxis: how-to\n---\n# Deploy\n');

      const t2Findings = checkDiataxisFolders({
        cwd: dir,
        config: { mode: 'oss', tier: 2 },
        isIgnored: () => false,
      });
      assert.equal(t2Findings.length, 1);
      assert.equal(t2Findings[0].ruleId, 'docs/diataxis-empty-folder');
      assert.equal(t2Findings[0].severity, 'error');
      assert.equal(t2Findings[0].file, 'docs/tutorials');

      const t1Findings = checkDiataxisFolders({
        cwd: dir,
        config: { mode: 'oss', tier: 1 },
        isIgnored: () => false,
      });
      assert.ok(
        t1Findings.some(
          (f) => f.ruleId === 'docs/diataxis-tier1-folders' && f.severity === 'warning' && f.file === 'docs/how-to',
        ),
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('diff-scoped freshness ratchet', () => {
  it('warns on stale docs during full-repo runs and escalates to error under --base or --strict-freshness', () => {
    const dir = makeTempDir();
    try {
      writeDoc(
        dir,
        'docs/fresh.md',
        '---\ndiataxis: guide\nowner: "@team"\nlast_reviewed: 2026-09-10\naudience: public\n---\n# Fresh\n',
      );
      writeDoc(
        dir,
        'docs/stale-t2.md',
        '---\ndiataxis: reference\nowner: "@team"\nlast_reviewed: 2026-09-09\naudience: public\n---\n# Stale T2\n',
      );
      writeDoc(
        dir,
        'docs/stale-t1.md',
        '---\ndiataxis: explanation\nlast_reviewed: 2026-06-11\n---\n# Stale T1\n',
      );
      writeDoc(
        dir,
        'docs/custom-cadence.md',
        '---\ndiataxis: explanation\nowner: "@team"\nlast_reviewed: 2026-06-11\naudience: internal\nreview_cadence_days: 365\n---\n# Custom\n',
      );
      writeDoc(
        dir,
        'docs/runbooks/stale-rb.md',
        '---\nrecord_type: runbook\nowner: "@sre"\nlast_tested: 2026-08-01\naudience: internal\nalert_ids: [A1]\n---\n# RB\n',
      );

      const targetFiles = [
        'docs/fresh.md',
        'docs/stale-t2.md',
        'docs/stale-t1.md',
        'docs/custom-cadence.md',
        'docs/runbooks/stale-rb.md',
      ];

      const fullT2 = checkFreshness({
        cwd: dir,
        config: { mode: 'oss', tier: 2 },
        targetFiles,
        options: {},
        now: '2026-12-09',
      });
      const fullFiles = new Map(fullT2.map((f) => [f.file, f]));
      assert.equal(fullFiles.has('docs/fresh.md'), false);
      assert.equal(fullFiles.has('docs/custom-cadence.md'), false);
      assert.equal(fullFiles.get('docs/stale-t2.md').severity, 'warning');
      assert.equal(fullFiles.get('docs/stale-t1.md').severity, 'warning');
      assert.equal(fullFiles.get('docs/runbooks/stale-rb.md').severity, 'warning');
      assert.equal(fullFiles.get('docs/stale-t2.md').ruleId, 'docs/freshness-stale');

      const fullT1 = checkFreshness({
        cwd: dir,
        config: { mode: 'oss', tier: 1 },
        targetFiles,
        options: {},
        now: '2026-12-09',
      });
      const t1Files = new Set(fullT1.map((f) => f.file));
      assert.equal(t1Files.has('docs/stale-t2.md'), false);
      assert.equal(t1Files.has('docs/stale-t1.md'), true);
      assert.equal(t1Files.has('docs/runbooks/stale-rb.md'), true);

      const baseRun = checkFreshness({
        cwd: dir,
        config: { mode: 'oss', tier: 2 },
        targetFiles: ['docs/stale-t2.md'],
        options: { base: 'main' },
        now: '2026-12-09',
      });
      assert.equal(baseRun.length, 1);
      assert.equal(baseRun[0].severity, 'error');
      assert.equal(baseRun[0].ruleId, 'docs/freshness-stale');

      const strictRun = checkFreshness({
        cwd: dir,
        config: { mode: 'oss', tier: 2 },
        targetFiles: ['docs/stale-t2.md'],
        options: { 'strict-freshness': true },
        now: '2026-12-09',
      });
      assert.equal(strictRun.length, 1);
      assert.equal(strictRun[0].severity, 'error');

      writeDoc(
        dir,
        'docs/future.md',
        '---\ndiataxis: guide\nowner: "@team"\nlast_reviewed: 2026-12-20\naudience: public\n---\n# Future\n',
      );
      const futureRun = checkFreshness({
        cwd: dir,
        config: { mode: 'oss', tier: 2 },
        targetFiles: ['docs/future.md'],
        options: {},
        now: '2026-12-09',
      });
      assert.equal(futureRun.length, 1);
      assert.equal(futureRun[0].severity, 'error');
      assert.match(futureRun[0].message, /future/i);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('relative link and heading-anchor checks', () => {
  it('slugifies headings with GitHub duplicate numbering and ignores fenced/inline code', () => {
    assert.equal(slugifyHeading('1. Check `doc-guard` CLI'), '1-check-doc-guard-cli');
    assert.equal(slugifyHeading('Diátaxis Purity'), 'diátaxis-purity');

    const md = [
      '# Overview',
      '## Setup',
      '```md',
      '# Fake Heading In Fence',
      '[broken-in-fence](./nope.md)',
      '```',
      '## Setup',
      'Inline ``Superseded by [ADR-YYYY](../YYYY-slug.md)`` and `[x](./missing.md)`.',
      'Real [link](./other.md#details) and [dup](#setup-1).',
    ].join('\n');

    const headings = extractHeadings(md);
    assert.equal(headings.has('overview'), true);
    assert.equal(headings.has('setup'), true);
    assert.equal(headings.has('setup-1'), true);
    assert.equal(headings.has('fake-heading-in-fence'), false);

    const links = extractMarkdownLinks(md);
    assert.deepEqual(
      links.map((l) => ({ target: l.target, line: l.line })),
      [
        { target: './other.md#details', line: 9 },
        { target: '#setup-1', line: 9 },
      ],
    );
  });

  it('passes valid relative, root-relative, URL-encoded, and cross-file anchor links, and skips external URLs', () => {
    const dir = makeTempDir();
    try {
      writeDoc(dir, 'README.md', '# Root Guide\n\n## Quick Start\n');
      writeDoc(dir, 'docs/my guide.md', '# My Guide\n\n## Details\n');
      writeDoc(
        dir,
        'docs/index.md',
        [
          '# Index',
          '',
          '## Overview',
          '## Overview',
          '',
          '- [Root](../README.md#quick-start)',
          '- [Root rel](/README.md)',
          '- [Encoded](./my%20guide.md#details)',
          '- [Same file dup](#overview-1)',
          '- [External](https://example.com/missing#nope)',
          '- [Mail](mailto:test@example.com)',
          '- ``Superseded by [ADR-YYYY](../YYYY-slug.md)``',
          '',
        ].join('\n'),
      );

      const findings = checkLinks({
        cwd: dir,
        targetFiles: ['docs/index.md', 'docs/my guide.md', 'README.md'],
      });
      assert.deepEqual(findings, []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reports docs/broken-link for missing files and docs/broken-anchor for missing anchors with line numbers', () => {
    const dir = makeTempDir();
    try {
      writeDoc(dir, 'docs/other.md', '# Other\n\n## Real Section\n');
      writeDoc(
        dir,
        'docs/page.md',
        [
          '# Page',
          '',
          'See [missing](./does-not-exist.md).',
          'See [bad local](#no-such-heading).',
          'See [bad cross](./other.md#missing-section).',
          'See [escape](../../outside.md).',
          '',
        ].join('\n'),
      );

      const findings = checkLinks({
        cwd: dir,
        targetFiles: ['docs/page.md', 'docs/other.md'],
      });
      assert.equal(findings.length, 4);
      assert.deepEqual(
        findings.map((f) => ({ ruleId: f.ruleId, line: f.line, severity: f.severity })),
        [
          { ruleId: 'docs/broken-link', line: 3, severity: 'error' },
          { ruleId: 'docs/broken-anchor', line: 4, severity: 'error' },
          { ruleId: 'docs/broken-anchor', line: 5, severity: 'error' },
          { ruleId: 'docs/broken-link', line: 6, severity: 'error' },
        ],
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('resolves links to and inside immutable superseded ADRs while still flagging genuine missing links', () => {
    const dir = makeTempDir();
    try {
      writeDoc(dir, 'GLOSSARY.md', '# Glossary\n');
      writeDoc(dir, 'docs/adr/0001-first.md', '# ADR-0001: First\n');
      writeDoc(
        dir,
        'docs/adr/0003-active.md',
        '# ADR-0003: Active\n\nSee [ADR-0002](0002-old.md).\n',
      );
      writeDoc(
        dir,
        'docs/adr/superseded/0002-old.md',
        [
          '# ADR-0002: Old',
          '',
          '- [Glossary](../../GLOSSARY.md)',
          '- [First](0001-first.md)',
          '- [Broken](../nonexistent.md)',
          '',
        ].join('\n'),
      );

      const findings = checkLinks({
        cwd: dir,
        targetFiles: [
          'docs/adr/0003-active.md',
          'docs/adr/superseded/0002-old.md',
        ],
      });
      assert.equal(findings.length, 1);
      assert.equal(findings[0].ruleId, 'docs/broken-link');
      assert.equal(findings[0].file, 'docs/adr/superseded/0002-old.md');
      assert.equal(findings[0].line, 5);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Tier x Mode artifact presence matrix', () => {
  it('scales required artifacts cleanly across Tier 1-3 and oss/commercial/open-core without Tier-3 leakage onto Tier 1', () => {
    const ossT1 = getRequiredArtifacts('oss', 1).map((a) => a.label);
    assert.deepEqual(ossT1, ['README.md', 'LICENSE', 'SECURITY.md', 'CHANGELOG.md']);

    const ossT2 = getRequiredArtifacts('oss', 2).map((a) => a.label);
    assert.equal(ossT2.includes('CONTRIBUTING.md'), true);
    assert.equal(ossT2.includes('GOVERNANCE.md'), true);
    assert.equal(ossT2.includes('docs/adr'), true);
    assert.equal(ossT2.includes('MAINTAINERS.md'), false);

    const ossT3 = getRequiredArtifacts('oss', 3).map((a) => a.label);
    assert.equal(ossT3.includes('MAINTAINERS.md'), true);
    assert.equal(ossT3.includes('docs/rfcs'), true);

    const comT1 = getRequiredArtifacts('commercial', 1).map((a) => a.label);
    assert.deepEqual(comT1, ['README.md', 'SECURITY.md', 'ARCHITECTURE.md']);
    assert.equal(comT1.includes('docs/postmortems'), false);

    const comT3 = getRequiredArtifacts('commercial', 3).map((a) => a.label);
    assert.equal(comT3.includes('docs/runbooks'), true);
    assert.equal(comT3.includes('docs/postmortems'), true);
    assert.equal(comT3.includes('docs/security'), true);

    const ocT1 = getRequiredArtifacts('open-core', 1).map((a) => a.label);
    assert.deepEqual(ocT1, ['README.md', 'LICENSE', 'SECURITY.md', 'CHANGELOG.md']);
  });

  it('emits errors when .doc-guard.json exists and warnings when uninitialized, recognizing LICENSE variants', () => {
    const dir = makeTempDir();
    try {
      writeDoc(dir, 'README.md', '# Repo\n');

      const uninitFindings = checkMatrix({
        cwd: dir,
        config: { mode: 'oss', tier: 1 },
        configExists: false,
      });
      assert.equal(uninitFindings.length, 3);
      assert.equal(uninitFindings.every((f) => f.severity === 'warning'), true);
      assert.equal(uninitFindings.every((f) => f.ruleId === 'matrix/missing-artifact'), true);
      assert.ok(uninitFindings[0].remediation.includes('doc-guard init'));

      const initFindings = checkMatrix({
        cwd: dir,
        config: { mode: 'oss', tier: 1 },
        configExists: true,
      });
      assert.equal(initFindings.length, 3);
      assert.equal(initFindings.every((f) => f.severity === 'error'), true);

      writeDoc(dir, 'LICENSE.md', 'MIT\n');
      writeDoc(dir, 'SECURITY.md', '# Security\n');
      writeDoc(dir, 'CHANGELOG.md', '# Changelog\n');

      const cleanFindings = checkMatrix({
        cwd: dir,
        config: { mode: 'oss', tier: 1 },
        configExists: true,
      });
      assert.deepEqual(cleanFindings, []);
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

function gitExec(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

describe('doc-guard check Slice 2 end-to-end integration', () => {
  it('enforces freshness ratchet across full-repo warning, --strict-freshness, and git --base diff scoping', async () => {
    const dir = makeTempDir();
    try {
      gitExec(['init', '-b', 'main'], dir);
      gitExec(['config', 'user.email', 'test@example.com'], dir);
      gitExec(['config', 'user.name', 'Test User'], dir);

      writeDoc(dir, '.doc-guard.json', JSON.stringify({ mode: 'commercial', tier: 1 }));
      writeDoc(dir, 'README.md', '# Service\n');
      writeDoc(dir, 'SECURITY.md', '# Security\n');
      writeDoc(dir, 'ARCHITECTURE.md', '# Architecture\n');
      writeDoc(
        dir,
        'docs/stale.md',
        '---\ndiataxis: explanation\nlast_reviewed: 2026-01-01\n---\n# Old Doc\n',
      );
      gitExec(['add', '.'], dir);
      gitExec(['commit', '-m', 'base'], dir);

      const ioFull = createIo();
      const fullCode = await runCli(['check', '--format', 'json'], {
        cwd: dir,
        stdout: ioFull.stdout,
        stderr: ioFull.stderr,
        probeCommand: () => false,
        now: '2026-12-09',
      });
      assert.equal(fullCode, EXIT_CLEAN);
      const fullReport = JSON.parse(ioFull.getOut());
      assert.ok(
        fullReport.findings.some(
          (f) => f.ruleId === 'docs/freshness-stale' && f.severity === 'warning',
        ),
      );

      const ioStrict = createIo();
      const strictCode = await runCli(['check', '--strict-freshness', '--format', 'json'], {
        cwd: dir,
        stdout: ioStrict.stdout,
        stderr: ioStrict.stderr,
        probeCommand: () => false,
        now: '2026-12-09',
      });
      assert.equal(strictCode, EXIT_VIOLATION);

      writeDoc(
        dir,
        'docs/fresh.md',
        '---\ndiataxis: tutorial\nlast_reviewed: 2026-12-01\n---\n# Fresh\n',
      );
      const ioBaseFresh = createIo();
      const baseFreshCode = await runCli(['check', '--base', 'main', '--format', 'json'], {
        cwd: dir,
        stdout: ioBaseFresh.stdout,
        stderr: ioBaseFresh.stderr,
        probeCommand: () => false,
        now: '2026-12-09',
      });
      assert.equal(baseFreshCode, EXIT_CLEAN);

      writeDoc(
        dir,
        'docs/stale.md',
        '---\ndiataxis: explanation\nlast_reviewed: 2026-01-01\n---\n# Old Doc Edited\n',
      );
      const ioBaseStale = createIo();
      const baseStaleCode = await runCli(['check', '--base', 'main', '--format', 'json'], {
        cwd: dir,
        stdout: ioBaseStale.stdout,
        stderr: ioBaseStale.stderr,
        probeCommand: () => false,
        now: '2026-12-09',
      });
      assert.equal(baseStaleCode, EXIT_VIOLATION);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('enforces initialized Tier 1/2 matrix and surfaces frontmatter + link errors in json and sarif', async () => {
    const dir = makeTempDir();
    try {
      writeDoc(dir, '.doc-guard.json', JSON.stringify({ mode: 'oss', tier: 1 }));
      writeDoc(dir, 'README.md', '# App\n\n[broken](./missing.md)\n');
      writeDoc(dir, 'docs/guide.md', '# No frontmatter\n');

      const ioFail = createIo();
      const failCode = await runCli(['check', '--format', 'sarif'], {
        cwd: dir,
        stdout: ioFail.stdout,
        stderr: ioFail.stderr,
        probeCommand: () => false,
      });
      assert.equal(failCode, EXIT_VIOLATION);
      const sarif = JSON.parse(ioFail.getOut());
      const ruleIds = new Set(sarif.runs[0].results.map((r) => r.ruleId));
      assert.equal(ruleIds.has('matrix/missing-artifact'), true);
      assert.equal(ruleIds.has('docs/broken-link'), true);
      assert.equal(ruleIds.has('docs/frontmatter-missing'), true);

      writeDoc(dir, 'README.md', '# App\n\nSee [Guide](docs/guide.md#guide).\n');
      writeDoc(
        dir,
        'LICENSE',
        fs.readFileSync(path.resolve(import.meta.dirname, '../LICENSE'), 'utf8'),
      );
      writeDoc(dir, 'SECURITY.md', '# Security\n');
      writeDoc(dir, 'CHANGELOG.md', '# Changelog\n');
      writeDoc(dir, 'docs/guide.md', '---\ndiataxis: tutorial\n---\n# Guide\n');

      const ioPass = createIo();
      const passCode = await runCli(['check', '--format', 'json'], {
        cwd: dir,
        stdout: ioPass.stdout,
        stderr: ioPass.stderr,
        probeCommand: () => false,
      });
      assert.equal(passCode, EXIT_CLEAN);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
