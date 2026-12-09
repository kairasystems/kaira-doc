import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OperationalError } from '../findings.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_CATALOG_PATH = path.resolve(__dirname, '../../references/licensing/catalog.json');

let cachedDefaultCatalog = null;

/**
 * Load and index the canonical SPDX 3.29 license catalog from disk.
 */
export function loadLicenseCatalog(catalogPath = DEFAULT_CATALOG_PATH) {
  const isDefault = catalogPath === DEFAULT_CATALOG_PATH;
  if (isDefault && cachedDefaultCatalog) {
    return cachedDefaultCatalog;
  }

  let rawText;
  try {
    rawText = fs.readFileSync(catalogPath, 'utf8').replace(/^\uFEFF/, '');
  } catch (err) {
    throw new OperationalError(`Cannot read license catalog "${catalogPath}": ${err.message}`);
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    throw new OperationalError(`Malformed license catalog "${catalogPath}": ${err.message}`);
  }

  const byId = new Map();
  const byLowerId = new Map();
  for (const entry of parsed.licenses ?? []) {
    byId.set(entry.id, entry);
    byLowerId.set(entry.id.toLowerCase(), entry);
  }

  const deprecatedGnuSet = new Set(parsed.deprecatedGnuIds ?? []);
  const highRiskSet = new Set(parsed.highRiskIds ?? []);

  const catalog = {
    ...parsed,
    byId,
    byLowerId,
    deprecatedGnuSet,
    highRiskSet,
  };

  if (isDefault) {
    cachedDefaultCatalog = catalog;
  }
  return catalog;
}

const LICENSE_REF_RX = /^(?:DocumentRef-[A-Za-z0-9.-]+:)?LicenseRef-[A-Za-z0-9.-]+$/;
const ID_STRING_RX = /^[A-Za-z0-9.-]+$/;
export const MAX_SPDX_TOKENS = 128;
export const MAX_SPDX_DEPTH = 16;

function tokenizeSpdx(input) {
  const tokens = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'LPAREN', value: '(', position: i });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'RPAREN', value: ')', position: i });
      i++;
      continue;
    }

    const start = i;
    while (i < input.length && !/\s/.test(input[i]) && input[i] !== '(' && input[i] !== ')') {
      i++;
    }
    const raw = input.slice(start, i);

    if (raw === 'AND' || raw === 'OR' || raw === 'WITH') {
      tokens.push({ type: raw, value: raw, position: start });
      continue;
    }

    let plus = false;
    let body = raw;
    if (raw.endsWith('+')) {
      plus = true;
      body = raw.slice(0, -1);
      if (!body) {
        return { ok: false, error: 'Unexpected "+" without a license identifier.', position: start };
      }
    }

    if (body.includes(':') || body.startsWith('LicenseRef-') || body.startsWith('DocumentRef-')) {
      if (plus || !LICENSE_REF_RX.test(body)) {
        return { ok: false, error: `Invalid LicenseRef/DocumentRef token "${raw}".`, position: start };
      }
      tokens.push({ type: 'ID', value: raw, baseId: body, plus: false, isRef: true, position: start });
      continue;
    }

    if (!ID_STRING_RX.test(body)) {
      return { ok: false, error: `Invalid character in identifier "${raw}".`, position: start };
    }

    tokens.push({ type: 'ID', value: raw, baseId: body, plus, isRef: false, position: start });
  }

  return { ok: true, tokens };
}

/**
 * Parse an SPDX 3.29.0 license expression using recursive descent (OR < AND < WITH).
 * Never throws on malformed syntax; returns { ok: false, error, position }.
 */
export function parseSpdxExpression(input, catalog = loadLicenseCatalog()) {
  if (typeof input !== 'string' || input.trim().length === 0) {
    return { ok: false, error: 'SPDX expression must be a non-empty string.', position: 0 };
  }

  const lexed = tokenizeSpdx(input);
  if (!lexed.ok) {
    return lexed;
  }

  const { tokens } = lexed;
  if (tokens.length > MAX_SPDX_TOKENS) {
    return {
      ok: false,
      error: `SPDX expression exceeds maximum token limit (${MAX_SPDX_TOKENS}).`,
      position: tokens[MAX_SPDX_TOKENS].position,
    };
  }
  let cursor = 0;
  let depth = 0;

  const licenses = [];
  const exceptions = [];
  const operators = [];
  const deprecatedGnuIds = [];
  let hasAnd = false;
  let hasOr = false;

  const peek = () => tokens[cursor] ?? null;
  const consume = () => tokens[cursor++];

  function parseOr() {
    let left = parseAnd();
    if (!left.ok) return left;

    while (peek()?.type === 'OR') {
      const op = consume();
      operators.push('OR');
      hasOr = true;
      const right = parseAnd();
      if (!right.ok) return right;
      left = {
        ok: true,
        node: { type: 'binary', operator: 'OR', left: left.node, right: right.node },
      };
    }
    return left;
  }

  function parseAnd() {
    let left = parseAtom();
    if (!left.ok) return left;

    while (peek()?.type === 'AND') {
      consume();
      operators.push('AND');
      hasAnd = true;
      const right = parseAtom();
      if (!right.ok) return right;
      left = {
        ok: true,
        node: { type: 'binary', operator: 'AND', left: left.node, right: right.node },
      };
    }
    return left;
  }

  function parseAtom() {
    const tok = peek();
    if (!tok) {
      return { ok: false, error: 'Unexpected end of SPDX expression.', position: input.length };
    }

    if (tok.type === 'LPAREN') {
      depth++;
      if (depth > MAX_SPDX_DEPTH) {
        return {
          ok: false,
          error: `SPDX expression exceeds maximum nesting depth (${MAX_SPDX_DEPTH}).`,
          position: tok.position,
        };
      }
      consume();
      if (peek()?.type === 'RPAREN') {
        return { ok: false, error: 'Empty parentheses "()" in SPDX expression.', position: tok.position };
      }
      const inner = parseOr();
      if (!inner.ok) return inner;
      const close = peek();
      if (!close || close.type !== 'RPAREN') {
        return {
          ok: false,
          error: 'Unmatched "(" in SPDX expression.',
          position: close ? close.position : input.length,
        };
      }
      consume();
      depth--;
      if (peek()?.type === 'WITH') {
        return {
          ok: false,
          error: '"WITH" cannot follow a parenthesized expression.',
          position: peek().position,
        };
      }
      return inner;
    }

    if (tok.type !== 'ID') {
      return {
        ok: false,
        error: `Unexpected token "${tok.value}" where a license identifier was expected.`,
        position: tok.position,
      };
    }

    consume();
    licenses.push(tok.value);
    if (!tok.plus && !tok.isRef && catalog.deprecatedGnuSet.has(tok.baseId)) {
      deprecatedGnuIds.push(tok.baseId);
    }

    const licenseNode = {
      type: 'license',
      id: tok.value,
      baseId: tok.baseId,
      plus: tok.plus,
      isRef: tok.isRef,
    };

    if (peek()?.type === 'WITH') {
      const withTok = consume();
      operators.push('WITH');
      const exTok = peek();
      if (!exTok || exTok.type !== 'ID' || exTok.plus || exTok.isRef) {
        return {
          ok: false,
          error: 'Expected a license exception identifier after "WITH".',
          position: exTok ? exTok.position : withTok.position + 4,
        };
      }
      consume();
      exceptions.push(exTok.value);
      return {
        ok: true,
        node: {
          type: 'with',
          license: licenseNode,
          exception: exTok.value,
        },
      };
    }

    return { ok: true, node: licenseNode };
  }

  const parsed = parseOr();
  if (!parsed.ok) {
    return parsed;
  }

  if (cursor < tokens.length) {
    const extra = tokens[cursor];
    return {
      ok: false,
      error: `Unexpected trailing token "${extra.value}" in SPDX expression.`,
      position: extra.position,
    };
  }

  return {
    ok: true,
    ast: parsed.node,
    licenses: [...new Set(licenses)],
    exceptions: [...new Set(exceptions)],
    operators,
    deprecatedGnuIds: [...new Set(deprecatedGnuIds)],
    hasAnd,
    hasOr,
  };
}
