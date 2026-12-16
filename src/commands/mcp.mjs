import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { loadIgnoreMatchers } from '../config.mjs';
import { EXIT_CLEAN, toPosixPath } from '../findings.mjs';
import { parseFrontmatter } from '../parsers/frontmatter.mjs';
import { extractAtxHeading, readContainedTextFile, resolveContainedPath } from '../utils.mjs';

const PROTOCOL_VERSION = '2025-03-26';
const CORE_ROOT_DOCS = [
  'README.md',
  'ARCHITECTURE.md',
  'GLOSSARY.md',
  'CONSTRAINTS.md',
  'CONTRIBUTING.md',
  'SECURITY.md',
  'CHANGELOG.md',
];
const INTERNAL_DOC_PREFIXES = [
  'docs/compliance/',
  'docs/runbooks/',
  'docs/security/',
  'docs/postmortems/',
];

const MCP_TOOLS = Object.freeze([
  {
    name: 'list_docs',
    description: 'List public verified repository documentation files and active ADRs.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'search_docs',
    description: 'Search public verified repository documentation by case-insensitive substring.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Non-empty search query string.' },
        limit: { type: 'integer', description: 'Maximum matches (1-20, default 10).' },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_adr',
    description: 'List active ADRs or read a specific active ADR by numeric ID (e.g. "0008").',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Optional numeric ADR ID.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_glossary',
    description: 'Read repository GLOSSARY.md or filter entries matching an optional term.',
    inputSchema: {
      type: 'object',
      properties: {
        term: { type: 'string', description: 'Optional case-insensitive term filter.' },
      },
      additionalProperties: false,
    },
  },
]);

function collectPublicDocs(cwd) {
  const isIgnored = loadIgnoreMatchers(cwd);
  const docs = [];
  for (const rel of CORE_ROOT_DOCS) {
    const raw = readContainedTextFile(cwd, rel);
    if (raw !== null) docs.push({ path: rel, raw });
  }
  const docsAbs = resolveContainedPath(cwd, 'docs');
  if (docsAbs && fs.existsSync(docsAbs) && fs.statSync(docsAbs).isDirectory()) {
    const rels = [];
    const visit = (dirAbs, relDir) => {
      for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
        if (entry.isSymbolicLink()) continue;
        const rel = toPosixPath(path.posix.join(relDir, entry.name));
        if (rel === 'docs/adr/superseded' || rel.startsWith('docs/adr/superseded/')) continue;
        if (INTERNAL_DOC_PREFIXES.some((p) => rel.startsWith(p))) continue;
        if (isIgnored(`${rel}/`) || isIgnored(rel)) continue;
        const abs = resolveContainedPath(cwd, rel);
        if (!abs) continue;
        if (entry.isDirectory()) visit(abs, rel);
        else if (entry.isFile() && entry.name.endsWith('.md')) rels.push(rel);
      }
    };
    visit(docsAbs, 'docs');
    for (const rel of rels.sort()) {
      const raw = readContainedTextFile(cwd, rel);
      if (raw === null) continue;
      const fm = parseFrontmatter(raw);
      if (fm.data?.audience === 'internal') continue;
      docs.push({ path: rel, raw, fm: fm.data || {} });
    }
  }
  return docs;
}

function titleOf(raw, fallback) {
  const body = parseFrontmatter(raw).body ?? raw;
  for (const line of body.replace(/\r\n/g, '\n').split('\n')) {
    const h = extractAtxHeading(line);
    if (h) return h;
  }
  return fallback;
}

function callTool(cwd, name, args = {}) {
  if (name === 'list_docs') {
    const items = collectPublicDocs(cwd).map((d) => ({
      path: d.path,
      title: titleOf(d.raw, d.path),
      diataxis: d.fm?.diataxis ?? null,
    }));
    return { content: [{ type: 'text', text: JSON.stringify(items, null, 2) }] };
  }
  if (name === 'search_docs') {
    const query = typeof args?.query === 'string' ? args.query.trim() : '';
    if (!query) return { isError: true, content: [{ type: 'text', text: 'Missing required "query" string.' }] };
    const limit = Math.max(1, Math.min(20, Number.isInteger(args?.limit) ? args.limit : 10));
    const needle = query.toLowerCase();
    const hits = [];
    for (const doc of collectPublicDocs(cwd)) {
      const lines = doc.raw.replace(/\r\n/g, '\n').split('\n');
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].toLowerCase().includes(needle)) {
          hits.push({ path: doc.path, line: i + 1, snippet: lines[i].trim().slice(0, 240) });
          if (hits.length >= limit) break;
        }
      }
      if (hits.length >= limit) break;
    }
    return { content: [{ type: 'text', text: JSON.stringify(hits, null, 2) }] };
  }
  if (name === 'get_adr') {
    const adrs = collectPublicDocs(cwd).filter(
      (d) => d.path.startsWith('docs/adr/') && d.path.toLowerCase() !== 'docs/adr/readme.md',
    );
    const idRaw = typeof args?.id === 'string' ? args.id.trim() : '';
    if (!idRaw) {
      const list = adrs.map((d) => ({ path: d.path, title: titleOf(d.raw, d.path) }));
      return { content: [{ type: 'text', text: JSON.stringify(list, null, 2) }] };
    }
    if (!/^\d{1,6}$/.test(idRaw)) {
      return { isError: true, content: [{ type: 'text', text: `Invalid ADR id "${idRaw}": expected digits.` }] };
    }
    const padded = idRaw.padStart(4, '0');
    const match = adrs.find((d) => path.posix.basename(d.path).startsWith(`${padded}-`));
    if (!match) {
      return { isError: true, content: [{ type: 'text', text: `Active ADR ${padded} not found.` }] };
    }
    return { content: [{ type: 'text', text: match.raw }] };
  }
  if (name === 'get_glossary') {
    const raw = readContainedTextFile(cwd, 'GLOSSARY.md');
    if (raw === null) {
      return { isError: true, content: [{ type: 'text', text: 'GLOSSARY.md not found in repository root.' }] };
    }
    const term = typeof args?.term === 'string' ? args.term.trim().toLowerCase() : '';
    if (!term) return { content: [{ type: 'text', text: raw }] };
    const matched = raw
      .replace(/\r\n/g, '\n')
      .split('\n')
      .filter((line) => line.toLowerCase().includes(term));
    return { content: [{ type: 'text', text: matched.join('\n') || `No glossary entries matched "${args.term}".` }] };
  }
  return { isError: true, content: [{ type: 'text', text: `Unknown tool: ${name}` }] };
}

/** Create a pure JSON-RPC 2.0 MCP request handler for verified repository documentation. */
export function createMcpHandler({ cwd, version = '0.3.0' }) {
  return function handleMessage(msg) {
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return { jsonrpc: '2.0', id: msg?.id ?? null, error: { code: -32600, message: 'Invalid Request' } };
    }
    if (msg.id === undefined) return null;
    if (msg.method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: { name: 'kaira-doc', version },
        },
      };
    }
    if (msg.method === 'ping') return { jsonrpc: '2.0', id: msg.id, result: {} };
    if (msg.method === 'tools/list') return { jsonrpc: '2.0', id: msg.id, result: { tools: MCP_TOOLS } };
    if (msg.method === 'tools/call') {
      const name = msg.params?.name;
      if (typeof name !== 'string' || !name) {
        return { jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: 'Missing tool name' } };
      }
      return { jsonrpc: '2.0', id: msg.id, result: callTool(cwd, name, msg.params?.arguments || {}) };
    }
    return { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: `Method not found: ${msg.method}` } };
  };
}

/** Run `doc-guard mcp` newline-delimited JSON-RPC 2.0 stdio server. */
export async function runMcpCommand(
  _options,
  { cwd, version = '0.3.0', stdin = process.stdin, stdout = (s) => process.stdout.write(s) },
) {
  const handle = createMcpHandler({ cwd, version });
  const rl = readline.createInterface({ input: stdin, crlfDelay: Infinity });
  for await (const rawLine of rl) {
    const line = rawLine.trim();
    if (!line) continue;
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch {
      stdout(`${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })}\n`);
      continue;
    }
    const reply = handle(parsed);
    if (reply !== null) stdout(`${JSON.stringify(reply)}\n`);
  }
  return EXIT_CLEAN;
}
