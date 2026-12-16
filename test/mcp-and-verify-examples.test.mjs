import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createMcpHandler } from '../src/commands/mcp.mjs';
import { extractRunnableExamples, runVerifyExamplesCommand } from '../src/commands/verify-examples.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN_PATH = path.join(REPO_ROOT, 'bin', 'doc-guard.mjs');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('doc-guard mcp (zero-dep stdio Docs MCP server)', () => {
  it('handles initialize, ping, tools/list, and public-plane-isolated tools/call', () => {
    const dir = makeTempDir('doc-guard-mcp-');
    try {
      fs.writeFileSync(path.join(dir, 'README.md'), '# Demo Repo\n\nHello deterministic docs.\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'GLOSSARY.md'), '# Glossary\n\n- **Spoke**: Standalone CLI.\n- **Conductor**: Rule-free orchestrator.\n', 'utf8');
      fs.mkdirSync(path.join(dir, 'docs', 'adr'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'docs', 'compliance'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'docs', 'reference'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'docs', 'adr', '0001-demo.md'), '# ADR-0001: Demo Decision\n\nAccepted.\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'docs', 'compliance', 'secret-audit.md'), '# Internal Audit\n\nTOP_SECRET_MARKER\n', 'utf8');
      fs.writeFileSync(
        path.join(dir, 'docs', 'reference', 'internal.md'),
        '---\ndiatxis: reference\naudience: internal\n---\n# Internal Only\n\nPRIVATE_MARKER\n',
        'utf8',
      );

      const handle = createMcpHandler({ cwd: dir, version: '0.3.0' });

      const init = handle({ jsonrpc: '2.0', id: 1, method: 'initialize' });
      assert.equal(init.result.serverInfo.name, 'kaira-doc');
      assert.equal(handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
      assert.deepEqual(handle({ jsonrpc: '2.0', id: 2, method: 'ping' }).result, {});

      const tools = handle({ jsonrpc: '2.0', id: 3, method: 'tools/list' }).result.tools;
      assert.deepEqual(tools.map((t) => t.name), ['list_docs', 'search_docs', 'get_adr', 'get_glossary']);

      const listed = JSON.parse(handle({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'list_docs' } }).result.content[0].text);
      const paths = listed.map((d) => d.path);
      assert.ok(paths.includes('README.md'));
      assert.ok(paths.includes('docs/adr/0001-demo.md'));
      assert.equal(paths.some((p) => p.includes('compliance') || p.includes('internal.md')), false);

      const searchPublic = JSON.parse(
        handle({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'search_docs', arguments: { query: 'deterministic' } } }).result.content[0].text,
      );
      assert.equal(searchPublic.length, 1);
      assert.equal(searchPublic[0].path, 'README.md');

      const searchSecret = JSON.parse(
        handle({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'search_docs', arguments: { query: 'TOP_SECRET_MARKER' } } }).result.content[0].text,
      );
      assert.equal(searchSecret.length, 0);

      const adr = handle({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'get_adr', arguments: { id: '1' } } });
      assert.match(adr.result.content[0].text, /ADR-0001: Demo Decision/);

      const glossary = handle({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'get_glossary', arguments: { term: 'Conductor' } } });
      assert.match(glossary.result.content[0].text, /Rule-free orchestrator/);

      const unknown = handle({ jsonrpc: '2.0', id: 9, method: 'nope/method' });
      assert.equal(unknown.error.code, -32601);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('serves newline-delimited JSON-RPC over real stdio subprocess', () => {
    const input = [
      JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' }),
      JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
      'not-valid-json',
    ].join('\n') + '\n';
    const res = spawnSync(process.execPath, [BIN_PATH, 'mcp'], { cwd: REPO_ROOT, input, encoding: 'utf8' });
    assert.equal(res.status, 0);
    const lines = res.stdout.trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(lines.length, 3);
    assert.equal(lines[0].result.serverInfo.name, 'kaira-doc');
    assert.equal(lines[1].result.tools.length, 4);
    assert.equal(lines[2].error.code, -32700);
  });
});

describe('doc-guard verify-examples (opt-in ephemeral sandbox runner)', () => {
  it('extracts only doc-guard:run blocks and executes JS blocks in isolated temp sandboxes', () => {
    const dir = makeTempDir('doc-guard-ex-');
    try {
      const md = [
        '# Demo',
        '',
        '```js',
        'throw new Error("not tagged so must not run");',
        '```',
        '',
        '```js doc-guard:run',
        'import fs from "node:fs";',
        'if (process.env.HOME !== process.cwd()) throw new Error("HOME not isolated");',
        'fs.writeFileSync("ephemeral.txt", "ok");',
        '```',
      ].join('\n');
      fs.writeFileSync(path.join(dir, 'README.md'), md, 'utf8');

      const extracted = extractRunnableExamples(md, 'README.md');
      assert.equal(extracted.length, 1);

      let dryOut = '';
      const dryCode = runVerifyExamplesCommand([], { 'dry-run': true, format: 'json' }, { cwd: dir, stdout: (s) => { dryOut += s; } });
      assert.equal(dryCode, 0);
      assert.equal(JSON.parse(dryOut).results[0].status, 'dry-run');

      let runOut = '';
      const runCode = runVerifyExamplesCommand([], { format: 'json' }, { cwd: dir, stdout: (s) => { runOut += s; } });
      assert.equal(runCode, 0);
      assert.equal(JSON.parse(runOut).results[0].status, 'pass');
      assert.equal(fs.existsSync(path.join(dir, 'ephemeral.txt')), false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('returns exit 1 on failing example and rejects path traversal with exit 2', () => {
    const dir = makeTempDir('doc-guard-ex-fail-');
    try {
      fs.writeFileSync(path.join(dir, 'README.md'), '```js doc-guard:run\nprocess.exit(1);\n```\n', 'utf8');
      const failRes = spawnSync(process.execPath, [BIN_PATH, 'verify-examples'], { cwd: dir, encoding: 'utf8' });
      assert.equal(failRes.status, 1);

      const escRes = spawnSync(process.execPath, [BIN_PATH, 'verify-examples', '../outside.md'], { cwd: dir, encoding: 'utf8' });
      assert.equal(escRes.status, 2);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
