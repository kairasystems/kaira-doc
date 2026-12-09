import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkFrontmatter } from '../src/checks/frontmatter.mjs';
import { checkAdvisory } from '../src/checks/advisory.mjs';
import { checkCodeowners } from '../src/checks/codeowners.mjs';
import { checkLinks } from '../src/checks/links.mjs';
import { parseMadr } from '../src/parsers/madr.mjs';
import { parseAreasYaml, compileCodeowners } from '../src/parsers/areas-yaml.mjs';
import { SUPPORTED_CLIENTS, exportSkills } from '../scripts/export-skills.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const EXPECTED_TEMPLATES = [
  'templates/records/adr.md',
  'templates/records/rfc.md',
  'templates/records/runbook.md',
  'templates/records/postmortem.md',
  'templates/records/deprecation.md',
  'templates/diataxis/tutorial.md',
  'templates/diataxis/how-to.md',
  'templates/diataxis/reference.md',
  'templates/diataxis/explanation.md',
  'templates/root/README.md',
  'templates/root/CHANGELOG.md',
  'templates/root/CONTRIBUTING.md',
  'templates/root/SECURITY.md',
  'templates/root/SUPPORT.md',
  'templates/governance/CODEOWNERS',
  'templates/governance/areas.yaml',
];

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function assertCleanEncoding(absPath, relLabel) {
  const buf = fs.readFileSync(absPath);
  const hasBom = buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
  assert.equal(hasBom, false, `${relLabel} must be BOM-free UTF-8`);
  const text = buf.toString('utf8');
  assert.equal(text.includes('\r\n'), false, `${relLabel} must use LF line endings`);
}

describe('curated templates (ADR-0003 & doc-guard seams)', () => {
  it('ships all expected curated templates as BOM-free UTF-8 with LF line endings and valid relative links', () => {
    const mdFiles = [];
    for (const rel of EXPECTED_TEMPLATES) {
      const abs = path.join(REPO_ROOT, rel);
      assert.equal(fs.existsSync(abs), true, `Missing template: ${rel}`);
      assertCleanEncoding(abs, rel);
      if (rel.endsWith('.md')) {
        mdFiles.push(rel);
      }
    }

    const linkFindings = checkLinks({ cwd: REPO_ROOT, targetFiles: mdFiles });
    assert.deepEqual(linkFindings, [], `Unexpected link findings in templates: ${JSON.stringify(linkFindings)}`);
  });

  it('validates Diátaxis and lifecycle record templates through checkFrontmatter at Tier 2', () => {
    const tmp = makeTempDir('kaira-doc-tpl-fm-');
    try {
      const placements = [
        ['templates/diataxis/tutorial.md', 'docs/tutorials/tutorial.md'],
        ['templates/diataxis/how-to.md', 'docs/how-to/how-to.md'],
        ['templates/diataxis/reference.md', 'docs/reference/reference.md'],
        ['templates/diataxis/explanation.md', 'docs/explanation/explanation.md'],
        ['templates/records/rfc.md', 'docs/rfcs/rfc-0001.md'],
        ['templates/records/runbook.md', 'docs/runbooks/service-runbook.md'],
        ['templates/records/postmortem.md', 'docs/postmortems/2026-12-09-outage.md'],
        ['templates/records/deprecation.md', 'docs/deprecations/v1-endpoint.md'],
      ];

      const targetFiles = [];
      for (const [srcRel, destRel] of placements) {
        const destAbs = path.join(tmp, destRel);
        fs.mkdirSync(path.dirname(destAbs), { recursive: true });
        fs.copyFileSync(path.join(REPO_ROOT, srcRel), destAbs);
        targetFiles.push(destRel);
      }

      const findings = checkFrontmatter({
        cwd: tmp,
        config: { mode: 'commercial', tier: 2 },
        targetFiles,
      });
      assert.deepEqual(findings, []);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('parses templates/records/adr.md cleanly as a valid MADR 4.x record', () => {
    const raw = fs.readFileSync(path.join(REPO_ROOT, 'templates/records/adr.md'), 'utf8');
    const parsed = parseMadr(raw);
    assert.equal(parsed.valid, true, `ADR template parse errors: ${JSON.stringify(parsed.errors)}`);
    assert.equal(parsed.statusKind, 'Proposed');
    assert.equal(parsed.adrNumber, '0001');
  });

  it('validates templates/governance/CODEOWNERS and areas.yaml parity through checkCodeowners', () => {
    const tmp = makeTempDir('kaira-doc-tpl-co-');
    try {
      fs.mkdirSync(path.join(tmp, '.github'), { recursive: true });
      fs.copyFileSync(
        path.join(REPO_ROOT, 'templates/governance/CODEOWNERS'),
        path.join(tmp, '.github/CODEOWNERS'),
      );
      assert.deepEqual(checkCodeowners({ cwd: tmp }), []);

      const areasRaw = fs.readFileSync(
        path.join(REPO_ROOT, 'templates/governance/areas.yaml'),
        'utf8',
      );
      const parsedAreas = parseAreasYaml(areasRaw);
      assert.equal(parsedAreas.valid, true, parsedAreas.error ?? 'areas.yaml should be valid');

      const compiled = compileCodeowners({ ...parsedAreas, sourcePath: '.github/areas.yaml' });
      fs.writeFileSync(path.join(tmp, '.github/areas.yaml'), areasRaw, 'utf8');
      fs.writeFileSync(path.join(tmp, '.github/CODEOWNERS'), compiled, 'utf8');
      assert.deepEqual(checkCodeowners({ cwd: tmp }), []);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

const MODEL_INVOKED_SKILLS = ['diataxis-doc-writer', 'docs-drift-auditor'];
const USER_INVOKED_SKILLS = [
  'repo-bootstrapper',
  'adr-architect',
  'release-changelog-curator',
  'repo-security-hardener',
];
const ALL_SKILLS = [...MODEL_INVOKED_SKILLS, ...USER_INVOKED_SKILLS];

function parseSkillFrontmatter(markdown) {
  const normalized = markdown.replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  assert.ok(match, 'SKILL.md must begin with YAML frontmatter delimited by ---');
  const yamlLines = match[1].split('\n');
  const data = {};
  let activeObject = null;

  for (const rawLine of yamlLines) {
    if (!rawLine.trim() || rawLine.trim().startsWith('#')) continue;
    const nested = rawLine.match(/^  ([A-Za-z0-9_-]+)\s*:\s*(.+)$/);
    if (nested && activeObject) {
      let val = nested[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      data[activeObject][nested[1]] = val;
      continue;
    }
    const top = rawLine.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    assert.ok(top, `Unexpected frontmatter line: ${rawLine}`);
    const key = top[1];
    let val = top[2].trim();
    if (val === '') {
      data[key] = {};
      activeObject = key;
    } else {
      activeObject = null;
      if (val === 'true') val = true;
      else if (val === 'false') val = false;
      else if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      data[key] = val;
    }
  }
  return { data, body: match[2] };
}

describe('6 specialized skills (ADR-0002 & ADR-0004 §3)', () => {
  it('ships zero rules/*.md files at plugin root', () => {
    const rulesDir = path.join(REPO_ROOT, 'rules');
    if (fs.existsSync(rulesDir)) {
      const entries = fs.readdirSync(rulesDir).filter((f) => f.endsWith('.md'));
      assert.deepEqual(entries, [], 'kaira-doc must ship zero rules/*.md files');
    }
  });

  it('validates frontmatter, invocation split, encoding, budgets, links, and sibling handoffs across all 6 skills', () => {
    const skillFiles = ALL_SKILLS.map((name) => `skills/${name}/SKILL.md`);

    for (const rel of skillFiles) {
      const abs = path.join(REPO_ROOT, rel);
      assert.equal(fs.existsSync(abs), true, `Missing skill file: ${rel}`);
      assertCleanEncoding(abs, rel);
    }

    const advisoryFindings = checkAdvisory({ cwd: REPO_ROOT, targetFiles: skillFiles });
    assert.deepEqual(advisoryFindings, [], `Unexpected advisory findings: ${JSON.stringify(advisoryFindings)}`);

    const linkFindings = checkLinks({ cwd: REPO_ROOT, targetFiles: skillFiles });
    assert.deepEqual(linkFindings, [], `Unexpected broken links in skills: ${JSON.stringify(linkFindings)}`);

    for (const name of ALL_SKILLS) {
      const raw = fs.readFileSync(path.join(REPO_ROOT, `skills/${name}/SKILL.md`), 'utf8');
      const { data, body } = parseSkillFrontmatter(raw);

      assert.equal(data.name, name, `${name} frontmatter name must match folder`);
      assert.equal(typeof data.description, 'string');
      assert.ok(data.description.length > 20, `${name} description must be informative`);
      assert.equal(typeof data.license, 'string');
      assert.equal(typeof data.compatibility, 'string');
      assert.equal(data.version, undefined, `${name} version must live inside metadata, not top-level`);
      assert.equal(data.tags, undefined, `${name} tags must live inside metadata, not top-level`);
      assert.equal(typeof data.metadata, 'object', `${name} must declare metadata map`);
      assert.equal(typeof data.metadata.version, 'string');
      assert.equal(typeof data.metadata.category, 'string');
      assert.equal(typeof data.metadata.tags, 'string');

      if (USER_INVOKED_SKILLS.includes(name)) {
        assert.equal(
          data['disable-model-invocation'],
          true,
          `${name} must set disable-model-invocation: true`,
        );
      } else {
        assert.notEqual(
          data['disable-model-invocation'],
          true,
          `${name} is model-invoked and must not set disable-model-invocation: true`,
        );
      }

      assert.match(body, /when to use|positive trigger/i, `${name} must document positive triggers`);
      assert.match(body, /when not to use|guardrails/i, `${name} must document negative boundaries`);
    }

    const byName = Object.fromEntries(
      ALL_SKILLS.map((name) => [
        name,
        fs.readFileSync(path.join(REPO_ROOT, `skills/${name}/SKILL.md`), 'utf8'),
      ]),
    );

    assert.match(byName['docs-drift-auditor'], /kaira-audit scan --profile/);
    assert.match(byName['repo-security-hardener'], /kaira-audit scan --profile/);
    assert.match(byName['release-changelog-curator'], /kaira-audit scan --profile/);

    assert.match(byName['diataxis-doc-writer'], /archify/);
    assert.match(byName['adr-architect'], /archify/);
    assert.match(byName['docs-drift-auditor'], /archify/);

    assert.match(byName['docs-drift-auditor'], /floor-guard\.mjs/);
    assert.match(byName['repo-security-hardener'], /floor-guard\.mjs/);
  });
});

function walkTree(dirAbs) {
  const results = [];
  for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    const full = path.join(dirAbs, entry.name);
    const lstat = fs.lstatSync(full);
    assert.equal(lstat.isSymbolicLink(), false, `Exported path must not be a symlink: ${full}`);
    if (entry.isDirectory()) {
      results.push(...walkTree(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

describe('scripts/export-skills.mjs multi-client bundler', () => {
  it('bundles self-contained skill distributions to all 4 client roots without symlinks or broken links', () => {
    const tmp = makeTempDir('kaira-doc-export-all-');
    try {
      const summary = exportSkills({
        sourceRoot: REPO_ROOT,
        targetRoot: tmp,
      });

      assert.deepEqual(Object.keys(SUPPORTED_CLIENTS).sort(), ['agents', 'claude', 'gemini', 'github']);
      assert.equal(summary.clients.length, 4);
      assert.equal(summary.skills.length, 6);

      for (const [clientKey, clientRelDir] of Object.entries(SUPPORTED_CLIENTS)) {
        const clientBase = path.join(tmp, clientRelDir);
        assert.equal(fs.existsSync(clientBase), true, `Missing client root for ${clientKey}`);

        for (const skillName of ALL_SKILLS) {
          const skillDir = path.join(clientBase, skillName);
          const skillMdPath = path.join(skillDir, 'SKILL.md');
          assert.equal(fs.existsSync(skillMdPath), true, `Missing ${clientRelDir}/${skillName}/SKILL.md`);

          const allFiles = walkTree(skillDir);
          const relMdFiles = [];
          for (const absFile of allFiles) {
            assertCleanEncoding(absFile, path.relative(tmp, absFile));
            if (absFile.endsWith('.md')) {
              relMdFiles.push(path.relative(skillDir, absFile).replace(/\\/g, '/'));
            }
          }

          const exportedSkillMd = fs.readFileSync(skillMdPath, 'utf8');
          assert.equal(
            /(?:\.\.\/){2}(?:references|templates)\//.test(exportedSkillMd),
            false,
            `${clientRelDir}/${skillName}/SKILL.md must rewrite ../../references and ../../templates links`,
          );

          const linkFindings = checkLinks({ cwd: skillDir, targetFiles: relMdFiles });
          assert.deepEqual(
            linkFindings,
            [],
            `Broken links inside exported ${clientRelDir}/${skillName}: ${JSON.stringify(linkFindings)}`,
          );
        }
      }

      const bundledLangTs = path.join(
        tmp,
        '.agents/skills/diataxis-doc-writer/references/lang-typescript.md',
      );
      assert.equal(fs.existsSync(bundledLangTs), true);

      const bundledCra = path.join(
        tmp,
        '.github/skills/repo-security-hardener/templates/compliance/annex-vii-manifest.json',
      );
      assert.equal(fs.existsSync(bundledCra), true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('supports --clients, --skills, --check parity, and exits 2 on invalid arguments', () => {
    const tmp = makeTempDir('kaira-doc-export-cli-');
    try {
      const scriptPath = path.join(REPO_ROOT, 'scripts/export-skills.mjs');
      const stdout = execFileSync(
        process.execPath,
        [scriptPath, '--target', tmp, '--clients', 'claude,github', '--skills', 'adr-architect'],
        { encoding: 'utf8' },
      );
      assert.match(stdout, /adr-architect/);

      assert.equal(fs.existsSync(path.join(tmp, '.claude/skills/adr-architect/SKILL.md')), true);
      assert.equal(fs.existsSync(path.join(tmp, '.github/skills/adr-architect/SKILL.md')), true);
      assert.equal(fs.existsSync(path.join(tmp, '.agents/skills/adr-architect/SKILL.md')), false);
      assert.equal(fs.existsSync(path.join(tmp, '.claude/skills/diataxis-doc-writer/SKILL.md')), false);

      execFileSync(
        process.execPath,
        [scriptPath, '--target', tmp, '--clients', 'claude,github', '--skills', 'adr-architect', '--check'],
        { encoding: 'utf8' },
      );

      const targetSkillMd = path.join(tmp, '.claude/skills/adr-architect/SKILL.md');
      fs.appendFileSync(targetSkillMd, '\n<!-- drift -->\n', 'utf8');
      assert.throws(
        () =>
          execFileSync(
            process.execPath,
            [scriptPath, '--target', tmp, '--clients', 'claude,github', '--skills', 'adr-architect', '--check'],
            { encoding: 'utf8', stdio: 'pipe' },
          ),
        (err) => err.status === 1,
      );

      assert.throws(
        () =>
          execFileSync(process.execPath, [scriptPath, '--target', tmp, '--clients', 'unknown-client'], {
            encoding: 'utf8',
            stdio: 'pipe',
          }),
        (err) => err.status === 2,
      );

      assert.throws(
        () =>
          execFileSync(process.execPath, [scriptPath, '--skills', 'nonexistent-skill'], {
            encoding: 'utf8',
            stdio: 'pipe',
          }),
        (err) => err.status === 2,
      );

      assert.throws(
        () =>
          execFileSync(process.execPath, [scriptPath, '--target'], {
            encoding: 'utf8',
            stdio: 'pipe',
          }),
        (err) => err.status === 2 && /requires a value/i.test(err.stderr),
      );

      assert.throws(
        () =>
          execFileSync(process.execPath, [scriptPath, '--target', tmp, '--clients='], {
            encoding: 'utf8',
            stdio: 'pipe',
          }),
        (err) => err.status === 2 && /requires at least one value/i.test(err.stderr),
      );
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
