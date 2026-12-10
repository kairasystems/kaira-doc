import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { EXIT_CLEAN, EXIT_VIOLATION, EXIT_ERROR } from '../src/findings.mjs';
import { runCli } from '../src/cli.mjs';
import {
  VALID_ADR_SIMPLE_STATUSES,
  parseAdrFilename,
  slugifyTitle,
  parseMadr,
  updateMadrStatus,
  extractAdrBody,
  renderAdrTemplate,
} from '../src/parsers/madr.mjs';
import { checkAdr } from '../src/checks/adr.mjs';
import { parseAreasYaml, compileCodeowners } from '../src/parsers/areas-yaml.mjs';
import { REQUIRED_CODEOWNERS_LOCKS, checkCodeowners } from '../src/checks/codeowners.mjs';
import { checkAdvisory } from '../src/checks/advisory.mjs';
import { checkWorkflows } from '../src/checks/workflows.mjs';
import { checkLeaks } from '../src/checks/leaks.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeTempDir(prefix = 'kaira-doc-s3-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function gitExec(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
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

describe('MADR parser and helpers', () => {
  it('parses ADR filenames and slugifies titles deterministically', () => {
    assert.deepEqual(parseAdrFilename('0001-doc-guard-cli-architecture.md'), {
      number: '0001',
      numericId: 1,
      slug: 'doc-guard-cli-architecture',
      filename: '0001-doc-guard-cli-architecture.md',
    });
    assert.equal(parseAdrFilename('README.md'), null);
    assert.equal(parseAdrFilename('001-short-number.md'), null);
    assert.equal(parseAdrFilename('0001-Bad_Caps.md'), null);

    assert.equal(slugifyTitle('Use PostgreSQL 16 & pgvector!'), 'use-postgresql-16-pgvector');
    assert.equal(slugifyTitle('   '), '');
    assert.deepEqual(VALID_ADR_SIMPLE_STATUSES, ['Proposed', 'Accepted', 'Rejected']);
  });

  it('parses inline middot-delimited MADR headers, multi-line headers, and links', () => {
    const inlineAdr = [
      '# ADR-0001: Deterministic `doc-guard` CLI Architecture',
      '',
      '- **Status:** Accepted',
      '- **Date:** 2026-12-09 · **Deciders:** Repository Owner · **Supersedes:** None',
      '',
      '## Context & Decision Drivers',
      '',
      'Body text here.',
      '',
    ].join('\n');

    const parsedInline = parseMadr(inlineAdr);
    assert.equal(parsedInline.valid, true);
    assert.equal(parsedInline.adrNumber, '0001');
    assert.equal(parsedInline.title, 'Deterministic `doc-guard` CLI Architecture');
    assert.equal(parsedInline.status, 'Accepted');
    assert.equal(parsedInline.statusKind, 'Accepted');
    assert.equal(parsedInline.date, '2026-12-09');
    assert.equal(parsedInline.deciders, 'Repository Owner');
    assert.equal(parsedInline.supersedes, null);
    assert.equal(parsedInline.supersededBy, null);
    assert.equal(parsedInline.keyLines.status, 3);
    assert.equal(parsedInline.keyLines.date, 4);

    const supersededAdr = [
      '# ADR-0002: Old Storage',
      '',
      '- **Status:** Superseded by [ADR-0005](../0005-new-storage.md)',
      '- **Date:** 2026-01-15',
      '- **Deciders:** Core Team',
      '- **Supersedes:** [ADR-0001](superseded/0001-initial.md)',
      '',
      '## Decision',
      '',
      'Use old storage.',
      '',
    ].join('\n');

    const parsedSuperseded = parseMadr(supersededAdr);
    assert.equal(parsedSuperseded.valid, true);
    assert.equal(parsedSuperseded.statusKind, 'Superseded');
    assert.deepEqual(parsedSuperseded.supersededBy, {
      id: '0005',
      target: '../0005-new-storage.md',
    });
    assert.deepEqual(parsedSuperseded.supersedes, {
      id: '0001',
      target: 'superseded/0001-initial.md',
    });
  });

  it('updates ONLY the Status header line and preserves the body byte-for-byte', () => {
    const original = renderAdrTemplate({
      id: '0001',
      title: 'Initial Decision',
      status: 'Accepted',
      date: '2026-12-09',
      deciders: 'Team',
      supersedes: 'None',
    });
    const updated = updateMadrStatus(
      original,
      'Superseded by [ADR-0002](../0002-replacement.md)',
    );
    assert.match(updated, /^- \*\*Status:\*\* Superseded by \[ADR-0002\]\(\.\.\/0002-replacement\.md\)$/m);
    assert.equal(extractAdrBody(updated), extractAdrBody(original));
    assert.equal(updated.includes('\r\n'), false);
  });
});

describe('doc-guard adr lifecycle commands', () => {
  it('creates numbered ADRs via adr new, updates README.md, and rejects invalid arguments', async () => {
    const dir = makeTempDir();
    try {
      const io1 = createIo();
      const code1 = await runCli(
        ['adr', 'new', 'Use PostgreSQL 16', '--status', 'Accepted', '--deciders', 'Platform Team', '--date', '2026-12-09'],
        { cwd: dir, stdout: io1.stdout, stderr: io1.stderr },
      );
      assert.equal(code1, EXIT_CLEAN);

      const adr1Path = path.join(dir, 'docs', 'adr', '0001-use-postgresql-16.md');
      assert.equal(fs.existsSync(adr1Path), true);
      const adr1Raw = fs.readFileSync(adr1Path);
      assert.equal(adr1Raw[0] === 0xef && adr1Raw[1] === 0xbb && adr1Raw[2] === 0xbf, false);
      const adr1Text = adr1Raw.toString('utf8');
      assert.equal(adr1Text.includes('\r\n'), false);
      assert.match(adr1Text, /^# ADR-0001: Use PostgreSQL 16/m);
      assert.match(adr1Text, /- \*\*Status:\*\* Accepted/);
      assert.match(adr1Text, /\*\*Deciders:\*\* Platform Team/);

      const io2 = createIo();
      const code2 = await runCli(
        ['adr', 'new', 'Adopt Event Bus'],
        { cwd: dir, stdout: io2.stdout, stderr: io2.stderr, now: () => new Date('2026-12-10T00:00:00Z') },
      );
      assert.equal(code2, EXIT_CLEAN);
      const adr2Path = path.join(dir, 'docs', 'adr', '0002-adopt-event-bus.md');
      assert.equal(fs.existsSync(adr2Path), true);
      const adr2Text = fs.readFileSync(adr2Path, 'utf8');
      assert.match(adr2Text, /- \*\*Status:\*\* Proposed/);
      assert.match(adr2Text, /\*\*Date:\*\* 2026-12-10/);

      const indexText = fs.readFileSync(path.join(dir, 'docs', 'adr', 'README.md'), 'utf8');
      assert.match(indexText, /## Active ADRs/);
      assert.match(indexText, /0001-use-postgresql-16\.md/);
      assert.match(indexText, /0002-adopt-event-bus\.md/);
      assert.match(indexText, /## Superseded Archive/);

      const ioBadTitle = createIo();
      assert.equal(
        await runCli(['adr', 'new'], { cwd: dir, stdout: ioBadTitle.stdout, stderr: ioBadTitle.stderr }),
        EXIT_ERROR,
      );

      const ioBadStatus = createIo();
      assert.equal(
        await runCli(['adr', 'new', 'Bad Status', '--status', 'Deprecated'], {
          cwd: dir,
          stdout: ioBadStatus.stdout,
          stderr: ioBadStatus.stderr,
        }),
        EXIT_ERROR,
      );

      const ioBadDate = createIo();
      assert.equal(
        await runCli(['adr', 'new', 'Bad Date', '--date', '2026-02-30'], {
          cwd: dir,
          stdout: ioBadDate.stdout,
          stderr: ioBadDate.stderr,
        }),
        EXIT_ERROR,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('supersedes an active ADR into docs/adr/superseded/ preserving body and updating bidirectional links', async () => {
    const dir = makeTempDir();
    try {
      await runCli(
        ['adr', 'new', 'Legacy Auth', '--status', 'Accepted', '--date', '2026-12-01', '--deciders', 'Sec Team'],
        { cwd: dir, stdout: () => {}, stderr: () => {} },
      );

      const oldActivePath = path.join(dir, 'docs', 'adr', '0001-legacy-auth.md');
      const oldBodyBefore = extractAdrBody(fs.readFileSync(oldActivePath, 'utf8'));

      const ioSup = createIo();
      const supCode = await runCli(
        ['adr', 'supersede', '0001', 'Passkey Auth', '--status', 'Accepted', '--date', '2026-12-09'],
        { cwd: dir, stdout: ioSup.stdout, stderr: ioSup.stderr },
      );
      assert.equal(supCode, EXIT_CLEAN);

      assert.equal(fs.existsSync(oldActivePath), false);
      const archivedPath = path.join(dir, 'docs', 'adr', 'superseded', '0001-legacy-auth.md');
      assert.equal(fs.existsSync(archivedPath), true);
      const archivedText = fs.readFileSync(archivedPath, 'utf8');
      assert.match(
        archivedText,
        /- \*\*Status:\*\* Superseded by \[ADR-0002\]\(\.\.\/0002-passkey-auth\.md\)/,
      );
      assert.equal(extractAdrBody(archivedText), oldBodyBefore);

      const newAdrPath = path.join(dir, 'docs', 'adr', '0002-passkey-auth.md');
      assert.equal(fs.existsSync(newAdrPath), true);
      const newAdrText = fs.readFileSync(newAdrPath, 'utf8');
      assert.match(
        newAdrText,
        /\*\*Supersedes:\*\* \[ADR-0001\]\(superseded\/0001-legacy-auth\.md\)/,
      );

      const indexText = fs.readFileSync(path.join(dir, 'docs', 'adr', 'README.md'), 'utf8');
      assert.match(indexText, /\[ADR-0002\]\(0002-passkey-auth\.md\)/);
      assert.match(indexText, /\[ADR-0001\]\(superseded\/0001-legacy-auth\.md\)/);

      await runCli(['adr', 'new', 'Third Decision'], {
        cwd: dir,
        stdout: () => {},
        stderr: () => {},
        now: () => new Date('2026-12-10T00:00:00Z'),
      });
      assert.equal(fs.existsSync(path.join(dir, 'docs', 'adr', '0003-third-decision.md')), true);

      const ioMissing = createIo();
      assert.equal(
        await runCli(['adr', 'supersede', '9999', 'Nope'], {
          cwd: dir,
          stdout: ioMissing.stdout,
          stderr: ioMissing.stderr,
        }),
        EXIT_ERROR,
      );
      const ioAlready = createIo();
      assert.equal(
        await runCli(['adr', 'supersede', '0001', 'Again'], {
          cwd: dir,
          stdout: ioAlready.stdout,
          stderr: ioAlready.stderr,
        }),
        EXIT_ERROR,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('regenerates docs/adr/README.md deterministically with adr index', async () => {
    const dir = makeTempDir();
    try {
      await runCli(['adr', 'new', 'First'], {
        cwd: dir,
        stdout: () => {},
        stderr: () => {},
        now: () => new Date('2026-12-09T00:00:00Z'),
      });
      const indexPath = path.join(dir, 'docs', 'adr', 'README.md');
      fs.writeFileSync(indexPath, '# stale\n', 'utf8');

      const io = createIo();
      const code = await runCli(['adr', 'index'], {
        cwd: dir,
        stdout: io.stdout,
        stderr: io.stderr,
      });
      assert.equal(code, EXIT_CLEAN);
      const regenerated = fs.readFileSync(indexPath, 'utf8');
      assert.match(regenerated, /0001-first\.md/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('checkAdr archiving ADR invariants', () => {
  it('returns clean when docs/adr is absent or has a valid active+superseded set with synced README.md', async () => {
    const dir = makeTempDir();
    try {
      assert.deepEqual(checkAdr({ cwd: dir, options: {} }), []);

      await runCli(['adr', 'new', 'Initial', '--status', 'Accepted', '--date', '2026-12-01'], {
        cwd: dir,
        stdout: () => {},
        stderr: () => {},
      });
      await runCli(['adr', 'supersede', '0001', 'Replacement', '--status', 'Accepted', '--date', '2026-12-09'], {
        cwd: dir,
        stdout: () => {},
        stderr: () => {},
      });

      const findings = checkAdr({ cwd: dir, options: {} });
      assert.deepEqual(findings, []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags missing or out-of-sync README.md, invalid filenames, duplicate numbers, and invalid headers', async () => {
    const dir = makeTempDir();
    try {
      await runCli(['adr', 'new', 'One', '--status', 'Accepted', '--date', '2026-12-09'], {
        cwd: dir,
        stdout: () => {},
        stderr: () => {},
      });

      const readmePath = path.join(dir, 'docs', 'adr', 'README.md');
      fs.writeFileSync(readmePath, '# Out of sync\n', 'utf8');
      let findings = checkAdr({ cwd: dir, options: {} });
      assert.ok(findings.some((f) => f.ruleId === 'adr/index-out-of-sync' && f.severity === 'error'));

      fs.unlinkSync(readmePath);
      findings = checkAdr({ cwd: dir, options: {} });
      assert.ok(findings.some((f) => f.ruleId === 'adr/index-missing' && f.severity === 'error'));

      await runCli(['adr', 'index'], { cwd: dir, stdout: () => {}, stderr: () => {} });
      fs.writeFileSync(path.join(dir, 'docs', 'adr', 'bad-name.md'), '# Bad\n', 'utf8');
      fs.writeFileSync(
        path.join(dir, 'docs', 'adr', '0001-duplicate.md'),
        '# ADR-0001: Duplicate\n\nNo status header\n',
        'utf8',
      );
      findings = checkAdr({ cwd: dir, options: {} });
      assert.ok(findings.some((f) => f.ruleId === 'adr/invalid-filename'));
      assert.ok(findings.some((f) => f.ruleId === 'adr/duplicate-number'));
      assert.ok(findings.some((f) => f.ruleId === 'adr/invalid-header'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags superseded ADRs left in active dir, non-superseded ADRs in superseded dir, and broken bidirectional links', async () => {
    const dir = makeTempDir();
    try {
      await runCli(['adr', 'new', 'First', '--status', 'Accepted', '--date', '2026-12-01'], {
        cwd: dir,
        stdout: () => {},
        stderr: () => {},
      });
      await runCli(['adr', 'supersede', '0001', 'Second', '--status', 'Accepted', '--date', '2026-12-09'], {
        cwd: dir,
        stdout: () => {},
        stderr: () => {},
      });

      fs.writeFileSync(
        path.join(dir, 'docs', 'adr', '0003-misplaced-sup.md'),
        renderAdrTemplate({
          id: '0003',
          title: 'Misplaced Superseded',
          status: 'Superseded by [ADR-0099](../0099-missing.md)',
          date: '2026-12-09',
        }),
        'utf8',
      );
      fs.writeFileSync(
        path.join(dir, 'docs', 'adr', 'superseded', '0004-misplaced-active.md'),
        renderAdrTemplate({
          id: '0004',
          title: 'Misplaced Active',
          status: 'Accepted',
          date: '2026-12-09',
        }),
        'utf8',
      );
      const adr2Path = path.join(dir, 'docs', 'adr', '0002-second.md');
      const adr2Broken = fs
        .readFileSync(adr2Path, 'utf8')
        .replace('superseded/0001-first.md', 'superseded/9999-missing.md');
      fs.writeFileSync(adr2Path, adr2Broken, 'utf8');

      const findings = checkAdr({ cwd: dir, options: {} });
      assert.ok(findings.some((f) => f.ruleId === 'adr/superseded-in-active' && f.file === 'docs/adr/0003-misplaced-sup.md'));
      assert.ok(findings.some((f) => f.ruleId === 'adr/active-in-superseded' && f.file === 'docs/adr/superseded/0004-misplaced-active.md'));
      assert.ok(findings.some((f) => f.ruleId === 'adr/broken-supersession-link'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('enforces Accepted ADR body immutability on --base <ref> while allowing clean supersession moves', async () => {
    const dir = makeTempDir();
    try {
      gitExec(['init', '-b', 'main'], dir);
      gitExec(['config', 'user.email', 'test@example.com'], dir);
      gitExec(['config', 'user.name', 'Test User'], dir);

      await runCli(['adr', 'new', 'Immutable Base', '--status', 'Accepted', '--date', '2026-12-01'], {
        cwd: dir,
        stdout: () => {},
        stderr: () => {},
      });
      await runCli(['adr', 'new', 'Mutable Target', '--status', 'Accepted', '--date', '2026-12-02'], {
        cwd: dir,
        stdout: () => {},
        stderr: () => {},
      });
      gitExec(['add', '.'], dir);
      gitExec(['commit', '-m', 'base ADRs'], dir);

      await runCli(['adr', 'supersede', '0001', 'New Direction', '--status', 'Accepted', '--date', '2026-12-09'], {
        cwd: dir,
        stdout: () => {},
        stderr: () => {},
      });
      let findings = checkAdr({ cwd: dir, options: { base: 'main' } });
      assert.deepEqual(findings, []);

      const adr2Path = path.join(dir, 'docs', 'adr', '0002-mutable-target.md');
      fs.appendFileSync(adr2Path, '\nSneaky silent edit.\n', 'utf8');
      findings = checkAdr({ cwd: dir, options: { base: 'main' } });
      assert.ok(
        findings.some(
          (f) => f.ruleId === 'adr/accepted-body-mutated' && f.file === 'docs/adr/0002-mutable-target.md',
        ),
      );

      gitExec(['checkout', '--', 'docs/adr/0002-mutable-target.md'], dir);
      fs.writeFileSync(
        adr2Path,
        fs.readFileSync(adr2Path, 'utf8').replace('- **Status:** Accepted', '- **Status:** Proposed'),
        'utf8',
      );
      findings = checkAdr({ cwd: dir, options: { base: 'main' } });
      assert.ok(
        findings.some(
          (f) => f.ruleId === 'adr/accepted-body-mutated' && f.file === 'docs/adr/0002-mutable-target.md',
        ),
      );

      gitExec(['checkout', '--', 'docs/adr/0002-mutable-target.md'], dir);
      fs.unlinkSync(adr2Path);
      await runCli(['adr', 'index'], { cwd: dir, stdout: () => {}, stderr: () => {} });
      findings = checkAdr({ cwd: dir, options: { base: 'main' } });
      assert.ok(
        findings.some(
          (f) => f.ruleId === 'adr/accepted-deleted' && f.file === 'docs/adr/0002-mutable-target.md',
        ),
      );

      fs.rmSync(path.join(dir, 'docs', 'adr'), { recursive: true, force: true });
      findings = checkAdr({ cwd: dir, options: { base: 'main' } });
      assert.ok(findings.some((f) => f.ruleId === 'adr/accepted-deleted'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('areas.yaml parser, compiler template, and checkCodeowners', () => {
  const sampleAreasYaml = [
    'areas:',
    '  - path: /src/',
    '    owners: ["@core-team", "@alice"]',
    '    section: Core',
    '  - path: /docs/',
    '    owners:',
    '      - @docs-team',
    '    section: Documentation',
    '  - path: /',
    '    owners: "@maintainers"',
    'locks:',
    '  - path: /.github/',
    '    owners: ["@sec-team"]',
    '  - path: /.github/workflows/',
    '    owners: ["@sec-team"]',
    '  - path: /AGENTS.md',
    '    owners: ["@maintainers"]',
    '  - path: /CLAUDE.md',
    '    owners: ["@maintainers"]',
    '  - path: /GEMINI.md',
    '    owners: ["@maintainers"]',
    '  - path: /skills/',
    '    owners: ["@maintainers"]',
    '',
  ].join('\n');

  it('parses areas.yaml (inline, block list, string owners) and compiles CODEOWNERS with locks last', () => {
    const parsed = parseAreasYaml(sampleAreasYaml);
    assert.equal(parsed.valid, true);
    assert.equal(parsed.areas.length, 3);
    assert.equal(parsed.locks.length, 6);
    assert.deepEqual(parsed.areas[0].owners, ['@core-team', '@alice']);
    assert.deepEqual(parsed.areas[1].owners, ['@docs-team']);
    assert.deepEqual(parsed.areas[2].owners, ['@maintainers']);

    const compiled = compileCodeowners(parsed);
    assert.equal(compiled.includes('\r\n'), false);
    const lines = compiled.split('\n');
    const coreIdx = lines.findIndex((l) => l.startsWith('/src/ '));
    const catchAllIdx = lines.findIndex((l) => l.startsWith('/ '));
    const lockIdx = lines.findIndex((l) => l.startsWith('/AGENTS.md '));
    assert.ok(coreIdx < catchAllIdx);
    assert.ok(catchAllIdx < lockIdx);
  });

  it('runs templates/scripts/compile-codeowners.mjs standalone with --check parity', () => {
    const dir = makeTempDir();
    try {
      fs.mkdirSync(path.join(dir, '.github'), { recursive: true });
      fs.writeFileSync(path.join(dir, '.github', 'areas.yaml'), sampleAreasYaml, 'utf8');

      const scriptPath = path.join(REPO_ROOT, 'templates', 'scripts', 'compile-codeowners.mjs');
      execFileSync(process.execPath, [scriptPath], { cwd: dir, encoding: 'utf8' });

      const written = fs.readFileSync(path.join(dir, '.github', 'CODEOWNERS'), 'utf8');
      const expected = compileCodeowners({ ...parseAreasYaml(sampleAreasYaml), sourcePath: '.github/areas.yaml' });
      assert.equal(written, expected);

      execFileSync(process.execPath, [scriptPath, '--check'], { cwd: dir, encoding: 'utf8' });

      fs.appendFileSync(path.join(dir, '.github', 'CODEOWNERS'), '\n# drift\n', 'utf8');
      assert.throws(
        () =>
          execFileSync(process.execPath, [scriptPath, '--check'], {
            cwd: dir,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
          }),
        (err) => err.status === 1,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('validates CODEOWNERS syntax, required last-match locks, overrides, and areas.yaml drift', () => {
    assert.deepEqual(REQUIRED_CODEOWNERS_LOCKS, [
      '/.github/',
      '/.github/workflows/',
      '/AGENTS.md',
      '/CLAUDE.md',
      '/GEMINI.md',
      '/skills/',
    ]);

    const dir = makeTempDir();
    try {
      fs.mkdirSync(path.join(dir, '.github'), { recursive: true });
      fs.writeFileSync(path.join(dir, '.github', 'areas.yaml'), sampleAreasYaml, 'utf8');

      let findings = checkCodeowners({ cwd: dir });
      assert.ok(findings.some((f) => f.ruleId === 'codeowners/drift'));

      const compiled = compileCodeowners({ ...parseAreasYaml(sampleAreasYaml), sourcePath: '.github/areas.yaml' });
      fs.writeFileSync(path.join(dir, '.github', 'CODEOWNERS'), compiled, 'utf8');
      findings = checkCodeowners({ cwd: dir });
      assert.deepEqual(findings, []);

      fs.writeFileSync(path.join(dir, '.github', 'CODEOWNERS'), `${compiled}\n/extra/ @team\n`, 'utf8');
      findings = checkCodeowners({ cwd: dir });
      assert.ok(findings.some((f) => f.ruleId === 'codeowners/drift'));

      fs.writeFileSync(path.join(dir, '.github', 'areas.yaml'), 'not_valid_root: true\n', 'utf8');
      findings = checkCodeowners({ cwd: dir });
      assert.ok(findings.some((f) => f.ruleId === 'codeowners/areas-yaml-invalid'));

      fs.unlinkSync(path.join(dir, '.github', 'areas.yaml'));
      fs.writeFileSync(
        path.join(dir, '.github', 'CODEOWNERS'),
        [
          '/unowned/',
          '/bad-owner/ not_an_owner',
          '/.github/ @sec',
          '/.github/workflows/ @sec',
          '/AGENTS.md @maintainers',
          '/CLAUDE.md @maintainers',
          '/GEMINI.md @maintainers',
          '* @everyone',
          '',
        ].join('\n'),
        'utf8',
      );
      findings = checkCodeowners({ cwd: dir });
      assert.ok(findings.some((f) => f.ruleId === 'codeowners/missing-owners'));
      assert.ok(findings.some((f) => f.ruleId === 'codeowners/invalid-owner'));
      assert.ok(findings.some((f) => f.ruleId === 'codeowners/missing-lock' && f.message.includes('/skills/')));
      assert.ok(findings.some((f) => f.ruleId === 'codeowners/lock-overridden' && f.message.includes('/AGENTS.md')));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('checkAdvisory standing/skill hygiene and Trojan-Source detection', () => {
  it('passes clean concise AGENTS.md and SKILL.md files', () => {
    const dir = makeTempDir();
    try {
      fs.mkdirSync(path.join(dir, 'skills', 'demo'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'AGENTS.md'),
        '# Agent Instructions\n\n- Run `node --test` after edits.\n',
        'utf8',
      );
      fs.writeFileSync(
        path.join(dir, 'skills', 'demo', 'SKILL.md'),
        '---\nname: demo\ndescription: Demo skill\n---\n\n# Demo\n\nFollow instructions.\n',
        'utf8',
      );
      const findings = checkAdvisory({
        cwd: dir,
        targetFiles: ['AGENTS.md', 'skills/demo/SKILL.md'],
      });
      assert.deepEqual(findings, []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('detects bidi-Unicode Trojan Source characters, budget overruns, and volatile state', () => {
    const dir = makeTempDir();
    try {
      fs.mkdirSync(path.join(dir, 'skills', 'big'), { recursive: true });
      const standingLines = [
        '# Agents',
        '## Current Status',
        '- [ ] Finish migration',
        'Last updated: 2026-12-09',
        'Hidden\u202Ebidi',
      ];
      for (let i = 0; i < 160; i++) {
        standingLines.push(`- Static line ${i}`);
      }
      fs.writeFileSync(path.join(dir, 'AGENTS.md'), `${standingLines.join('\n')}\n`, 'utf8');

      const skillLines = ['---', 'name: big', 'description: Big skill', '---', '# Big'];
      for (let i = 0; i < 510; i++) {
        skillLines.push(`Line ${i} with \u2066 isolate`);
      }
      fs.writeFileSync(path.join(dir, 'skills', 'big', 'SKILL.md'), `${skillLines.join('\n')}\n`, 'utf8');

      const findings = checkAdvisory({
        cwd: dir,
        targetFiles: ['AGENTS.md', 'skills/big/SKILL.md'],
      });

      const bidiAgents = findings.find(
        (f) => f.ruleId === 'advisory/bidi-unicode' && f.file === 'AGENTS.md',
      );
      assert.ok(bidiAgents);
      assert.equal(bidiAgents.severity, 'error');
      assert.equal(bidiAgents.line, 5);
      assert.match(bidiAgents.message, /U\+202E/);
      assert.equal(bidiAgents.message.includes('\u202E'), false);

      assert.ok(
        findings.some((f) => f.ruleId === 'advisory/bidi-unicode' && f.file === 'skills/big/SKILL.md'),
      );
      assert.ok(
        findings.some((f) => f.ruleId === 'advisory/budget-exceeded' && f.file === 'AGENTS.md'),
      );
      assert.ok(
        findings.some((f) => f.ruleId === 'advisory/budget-exceeded' && f.file === 'skills/big/SKILL.md'),
      );
      assert.ok(
        findings.some(
          (f) =>
            f.ruleId === 'advisory/volatile-state' &&
            f.severity === 'warning' &&
            f.file === 'AGENTS.md',
        ),
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('checkWorkflows GitHub Actions supply-chain hygiene', () => {
  it('passes a hardened workflow with 40-char SHA pins and least-privilege permissions', () => {
    const dir = makeTempDir();
    try {
      fs.mkdirSync(path.join(dir, '.github', 'workflows'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, '.github', 'workflows', 'ci.yml'),
        [
          'name: CI',
          'on: [push, pull_request]',
          'permissions:',
          '  contents: read',
          'jobs:',
          '  test:',
          '    runs-on: ubuntu-latest',
          '    steps:',
          '      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4.2.2',
          '      - uses: ./local/action',
          '      - run: node --test',
          '',
        ].join('\n'),
        'utf8',
      );

      const findings = checkWorkflows({
        cwd: dir,
        targetFiles: ['.github/workflows/ci.yml'],
      });
      assert.deepEqual(findings, []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags unpinned actions, missing/excessive permissions, pull_request_target fork checkout, and untrusted expressions', () => {
    const dir = makeTempDir();
    try {
      fs.mkdirSync(path.join(dir, '.github', 'workflows'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, '.github', 'workflows', 'bad.yml'),
        [
          'name: Bad',
          'on:',
          '  pull_request_target:',
          'jobs:',
          '  build:',
          '    permissions: write-all',
          '    runs-on: ubuntu-latest',
          '    steps:',
          '      - uses: actions/checkout@v4',
          '        with:',
          '          ref: ${{ github.event.pull_request.head.sha }}',
          '      - run: |',
          '          echo "${{ github.event.pull_request.title }}"',
          '',
        ].join('\n'),
        'utf8',
      );

      const findings = checkWorkflows({
        cwd: dir,
        targetFiles: ['.github/workflows/bad.yml'],
      });

      assert.ok(findings.some((f) => f.ruleId === 'workflows/missing-permissions'));
      assert.ok(findings.some((f) => f.ruleId === 'workflows/excessive-permissions'));
      assert.ok(findings.some((f) => f.ruleId === 'workflows/unpinned-action'));
      assert.ok(findings.some((f) => f.ruleId === 'workflows/pull-request-target-checkout'));
      assert.ok(findings.some((f) => f.ruleId === 'workflows/untrusted-expression'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('checkLeaks doc-plane internal leak detection', () => {
  it('flags bannedTerms across text files while skipping .doc-guard.json and echoing no raw line text', () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(
        path.join(dir, '.doc-guard.json'),
        JSON.stringify({ mode: 'oss', tier: 1, bannedTerms: ['ACME_INTERNAL_SECRET'] }),
        'utf8',
      );
      fs.writeFileSync(
        path.join(dir, 'README.md'),
        '# App\n\nContact ACME_INTERNAL_SECRET token=xyz123\n',
        'utf8',
      );

      const findings = checkLeaks({
        cwd: dir,
        config: { mode: 'oss', tier: 1, bannedTerms: ['ACME_INTERNAL_SECRET'], rules: {} },
        targetFiles: ['.doc-guard.json', 'README.md'],
      });

      assert.equal(findings.length, 1);
      assert.equal(findings[0].ruleId, 'leaks/banned-term');
      assert.equal(findings[0].file, 'README.md');
      assert.equal(findings[0].line, 3);
      assert.equal(findings[0].message.includes('xyz123'), false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags internal hostnames and internal ticket prefixes on public planes in commercial/open-core modes without flagging internal runbooks', () => {
    const dir = makeTempDir();
    try {
      fs.mkdirSync(path.join(dir, 'docs', 'release-notes'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'docs', 'runbooks'), { recursive: true });

      fs.writeFileSync(
        path.join(dir, 'docs', 'release-notes', 'v1.md'),
        '---\naudience: customer\ndate: 2026-12-09\n---\nFixed sync on db01.prod.internal for SEC-421.\n',
        'utf8',
      );
      fs.writeFileSync(
        path.join(dir, 'docs', 'runbooks', 'db.md'),
        '---\nrecord_type: runbook\naudience: internal\n---\nCheck db01.prod.internal and SEC-421.\n',
        'utf8',
      );

      const findings = checkLeaks({
        cwd: dir,
        config: {
          mode: 'open-core',
          tier: 2,
          bannedTerms: [],
          rules: { internalTicketPrefixes: ['SEC-'] },
        },
        targetFiles: ['docs/release-notes/v1.md', 'docs/runbooks/db.md'],
      });

      assert.ok(
        findings.some(
          (f) => f.ruleId === 'leaks/internal-hostname' && f.file === 'docs/release-notes/v1.md',
        ),
      );
      assert.ok(
        findings.some(
          (f) => f.ruleId === 'leaks/internal-ticket' && f.file === 'docs/release-notes/v1.md',
        ),
      );
      assert.equal(
        findings.some((f) => f.file === 'docs/runbooks/db.md'),
        false,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags hardcoded local user home paths in oss mode without leaking username or flagging placeholders/URLs', () => {
    const dir = makeTempDir();
    try {
      const winLeak = ['C:', 'Users', 'jdoe', 'notes.md'].join('\\');
      const macLeak = ['', 'Users', 'jdoe', 'repo', 'config.json'].join('/');
      const linuxLeak = ['', 'home', 'jdoe', 'work', 'log.txt'].join('/');
      const safeWinPlaceholder = ['C:', 'Users', '<user>', 'notes.md'].join('\\');
      const safeRunner = ['', 'home', 'runner', 'work', 'repo'].join('/');
      const safeAlice = ['', 'Users', 'alice', 'project'].join('/');

      fs.writeFileSync(
        path.join(dir, 'README.md'),
        [
          '# Guide',
          `Windows path: ${winLeak}`,
          `macOS path: ${macLeak}`,
          `Linux path: ${linuxLeak}`,
          `Placeholder: ${safeWinPlaceholder}`,
          `CI runner: ${safeRunner}`,
          `Example user: ${safeAlice}`,
          'URL: https://api.github.com/users/jdoe',
          '',
        ].join('\n'),
        'utf8',
      );

      const findings = checkLeaks({
        cwd: dir,
        config: { mode: 'oss', tier: 1, bannedTerms: [], rules: {} },
        targetFiles: ['README.md'],
      });

      const localPathFindings = findings.filter((f) => f.ruleId === 'leaks/local-user-path');
      assert.deepEqual(
        localPathFindings.map((f) => f.line),
        [2, 3, 4],
      );
      for (const finding of localPathFindings) {
        assert.equal(finding.severity, 'error');
        assert.equal(finding.message.includes('jdoe'), false);
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('doc-guard check Slice 3 end-to-end integration', () => {
  it('runs ADR, CODEOWNERS, advisory, workflow, and leak checks together across json and sarif formats', async () => {
    const dir = makeTempDir();
    try {
      await runCli(
        ['init', '--mode', 'open-core', '--tier', '2', '--languages', 'typescript'],
        { cwd: dir, stdout: () => {}, stderr: () => {} },
      );
      const cfgPath = path.join(dir, '.doc-guard.json');
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      cfg.bannedTerms = ['TOP_SECRET_CODENAME'];
      cfg.rules = { internalTicketPrefixes: ['OPS-'] };
      fs.writeFileSync(cfgPath, `${JSON.stringify(cfg, null, 2)}\n`, 'utf8');

      for (const f of ['README.md', 'CODE_OF_CONDUCT.md', 'SUPPORT.md', 'GOVERNANCE.md', 'ARCHITECTURE.md', 'SECURITY.md', 'CHANGELOG.md']) {
        fs.writeFileSync(path.join(dir, f), `# ${f}\n`, 'utf8');
      }
      fs.writeFileSync(
        path.join(dir, 'CONTRIBUTING.md'),
        '# Contributing\n\nAll commits require DCO Signed-off-by.\n',
        'utf8',
      );
      fs.writeFileSync(
        path.join(dir, 'LICENSE'),
        fs.readFileSync(path.join(REPO_ROOT, 'LICENSE'), 'utf8'),
        'utf8',
      );
      fs.mkdirSync(path.join(dir, 'ee'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'ee', 'LICENSE'),
        'Commercial Enterprise Edition License\nCopyright (c) 2026 Example Corp. All rights reserved.\n',
        'utf8',
      );

      await runCli(['adr', 'new', 'Initial', '--status', 'Accepted', '--date', '2026-12-09'], {
        cwd: dir,
        stdout: () => {},
        stderr: () => {},
      });

      fs.mkdirSync(path.join(dir, '.github', 'workflows'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, '.github', 'areas.yaml'),
        [
          'areas:',
          '  - path: /',
          '    owners: ["@core"]',
          'locks:',
          '  - path: /.github/',
          '    owners: ["@sec"]',
          '  - path: /.github/workflows/',
          '    owners: ["@sec"]',
          '  - path: /AGENTS.md',
          '    owners: ["@core"]',
          '  - path: /CLAUDE.md',
          '    owners: ["@core"]',
          '  - path: /GEMINI.md',
          '    owners: ["@core"]',
          '  - path: /skills/',
          '    owners: ["@core"]',
          '',
        ].join('\n'),
        'utf8',
      );
      execFileSync(
        process.execPath,
        [path.join(REPO_ROOT, 'templates', 'scripts', 'compile-codeowners.mjs')],
        { cwd: dir, encoding: 'utf8' },
      );

      fs.writeFileSync(path.join(dir, 'AGENTS.md'), '# Agents\n\n- Run tests.\n', 'utf8');
      fs.writeFileSync(
        path.join(dir, '.github', 'workflows', 'ci.yml'),
        [
          'name: CI',
          'on: [push]',
          'permissions:',
          '  contents: read',
          'jobs:',
          '  test:',
          '    runs-on: ubuntu-latest',
          '    steps:',
          '      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683',
          '      - run: node --test',
          '',
        ].join('\n'),
        'utf8',
      );

      fs.mkdirSync(path.join(dir, '.agent-memory'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, '.agent-memory', 'project_map.md'),
        `# Local Memory\nPath: ${['C:', 'Users', 'jdoe', 'notes.md'].join('\\')}\n`,
        'utf8',
      );

      const ioClean = createIo();
      const cleanCode = await runCli(['check', '--format', 'json'], {
        cwd: dir,
        stdout: ioClean.stdout,
        stderr: ioClean.stderr,
        probeCommand: () => false,
      });
      assert.equal(cleanCode, EXIT_CLEAN);

      fs.writeFileSync(
        path.join(dir, 'README.md'),
        `# App\n\nTOP_SECRET_CODENAME in OPS-99\nLocal: ${['C:', 'Users', 'jdoe', 'notes.md'].join('\\')}\n`,
        'utf8',
      );
      fs.writeFileSync(path.join(dir, 'AGENTS.md'), '# Agents\n\nBad\u202Ebidi\n', 'utf8');
      fs.writeFileSync(
        path.join(dir, '.github', 'workflows', 'ci.yml'),
        'name: CI\non: [push]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n',
        'utf8',
      );
      fs.writeFileSync(path.join(dir, '.github', 'CODEOWNERS'), '* @anyone\n', 'utf8');
      fs.unlinkSync(path.join(dir, 'docs', 'adr', 'README.md'));

      const ioFailJson = createIo();
      const failCode = await runCli(['check', '--format', 'json'], {
        cwd: dir,
        stdout: ioFailJson.stdout,
        stderr: ioFailJson.stderr,
        probeCommand: () => false,
      });
      assert.equal(failCode, EXIT_VIOLATION);
      const report = JSON.parse(ioFailJson.getOut());
      const ruleIds = new Set(report.findings.map((f) => f.ruleId));
      assert.ok(ruleIds.has('adr/index-missing'));
      assert.ok(ruleIds.has('codeowners/drift'));
      assert.ok(ruleIds.has('codeowners/missing-lock'));
      assert.ok(ruleIds.has('advisory/bidi-unicode'));
      assert.ok(ruleIds.has('workflows/missing-permissions'));
      assert.ok(ruleIds.has('workflows/unpinned-action'));
      assert.ok(ruleIds.has('leaks/banned-term'));
      assert.ok(ruleIds.has('leaks/local-user-path'));
      assert.ok(ruleIds.has('leaks/internal-ticket'));

      const ioFailSarif = createIo();
      const sarifCode = await runCli(['check', '--format', 'sarif'], {
        cwd: dir,
        stdout: ioFailSarif.stdout,
        stderr: ioFailSarif.stderr,
        probeCommand: () => false,
      });
      assert.equal(sarifCode, EXIT_VIOLATION);
      const sarif = JSON.parse(ioFailSarif.getOut());
      assert.equal(sarif.version, '2.1.0');
      assert.ok(sarif.runs[0].results.length >= 8);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
