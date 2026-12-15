import fs from 'node:fs';
import path from 'node:path';
import { createFinding, toPosixPath } from '../findings.mjs';
import { parseFrontmatter } from '../parsers/frontmatter.mjs';
import { assertContainedRealpath, extractAtxHeading, resolveContainedPath } from '../utils.mjs';

const EXTERNAL_SCHEME_RE = /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|\/\/)/;

function stripMarkdownLinksLinear(text) {
  let out = '';
  let i = 0;
  let cachedCloseBracket = -1;
  let noMoreClosers = false;
  while (i < text.length) {
    if (!noMoreClosers && text[i] === '[') {
      if (cachedCloseBracket <= i) {
        cachedCloseBracket = text.indexOf(']', i + 1);
      }
      if (cachedCloseBracket === -1) {
        noMoreClosers = true;
      } else if (text[cachedCloseBracket + 1] === '(') {
        const closeParen = text.indexOf(')', cachedCloseBracket + 2);
        if (closeParen === -1) {
          noMoreClosers = true;
        } else {
          out += text.slice(i + 1, cachedCloseBracket);
          i = closeParen + 1;
          continue;
        }
      }
    }
    out += text[i++];
  }
  return out;
}

function stripInlineCodeLinear(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    if (text[i] === '`') {
      const close = text.indexOf('`', i + 1);
      if (close !== -1) {
        out += text.slice(i + 1, close);
        i = close + 1;
        continue;
      }
    }
    out += text[i++];
  }
  return out;
}

function trimEdgeDashes(text) {
  let start = 0;
  let end = text.length;
  while (start < end && text[start] === '-') start++;
  while (end > start && text[end - 1] === '-') end--;
  return text.slice(start, end);
}

/** Convert a Markdown heading into a GitHub-compatible anchor slug. */
export function slugifyHeading(rawText) {
  const noLinks = stripMarkdownLinksLinear(String(rawText));
  const noCode = stripInlineCodeLinear(noLinks)
    .replace(/[*_~]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/ /g, '-');
  return trimEdgeDashes(noCode);
}

function stripInlineCodeSpans(line) {
  let result = '';
  let i = 0;
  while (i < line.length) {
    if (line[i] !== '`') {
      result += line[i++];
      continue;
    }
    let tickCount = 0;
    while (i + tickCount < line.length && line[i + tickCount] === '`') {
      tickCount++;
    }
    const fence = '`'.repeat(tickCount);
    let closeIdx = -1;
    let searchFrom = i + tickCount;
    while (searchFrom < line.length) {
      const idx = line.indexOf(fence, searchFrom);
      if (idx === -1) break;
      const beforeOk = idx === 0 || line[idx - 1] !== '`';
      const afterOk = idx + tickCount >= line.length || line[idx + tickCount] !== '`';
      if (beforeOk && afterOk) {
        closeIdx = idx;
        break;
      }
      searchFrom = idx + 1;
    }
    if (closeIdx !== -1) {
      const spanLen = closeIdx + tickCount - i;
      result += ' '.repeat(spanLen);
      i = closeIdx + tickCount;
    } else {
      result += fence;
      i += tickCount;
    }
  }
  return result;
}

export function iterateNonCodeLines(markdownText) {
  const normalized = String(markdownText).replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const parsed = parseFrontmatter(normalized);
  const startIdx = parsed.hasFrontmatter && parsed.endLine ? parsed.endLine : 0;

  const activeLines = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (let i = startIdx; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/);
    if (fenceMatch) {
      const ch = fenceMatch[1][0];
      const len = fenceMatch[1].length;
      if (!inFence) {
        inFence = true;
        fenceChar = ch;
        fenceLen = len;
        continue;
      }
      if (ch === fenceChar && len >= fenceLen && trimmed === ch.repeat(len)) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
        continue;
      }
    }
    if (inFence) continue;
    activeLines.push({ lineNumber: i + 1, text: rawLine });
  }

  return activeLines;
}

/** Extract GitHub-style heading anchors (with -1, -2 duplicate suffixes) from Markdown. */
export function extractHeadings(markdownText) {
  const counts = new Map();
  const anchors = new Set();

  for (const { text } of iterateNonCodeLines(markdownText)) {
    const heading = extractAtxHeading(text);
    if (!heading) continue;
    const base = slugifyHeading(heading);
    if (!base) continue;

    const seen = counts.get(base) ?? 0;
    const anchor = seen === 0 ? base : `${base}-${seen}`;
    counts.set(base, seen + 1);
    anchors.add(anchor);
  }

  return anchors;
}

function stripTrailingQuotedTitle(target) {
  let end = target.length;
  while (end > 0 && /\s/.test(target[end - 1])) end--;
  if (end < 2) return target;
  const quote = target[end - 1];
  if (quote !== '"' && quote !== "'") return target;
  const openIdx = target.lastIndexOf(quote, end - 2);
  if (openIdx <= 0) return target;
  let wsIdx = openIdx;
  if (!/\s/.test(target[wsIdx - 1])) return target;
  while (wsIdx > 0 && /\s/.test(target[wsIdx - 1])) wsIdx--;
  return target.slice(0, wsIdx);
}

function cleanLinkTarget(rawTarget) {
  let target = rawTarget.trim();
  if (target.startsWith('<') && target.includes('>')) {
    target = target.slice(1, target.indexOf('>')).trim();
  } else {
    target = stripTrailingQuotedTitle(target).trim();
  }
  return target;
}

function scanInlineLinks(line) {
  const results = [];
  let i = 0;
  let nextLinkSep = line.indexOf('](');
  if (nextLinkSep === -1) return results;
  while (i < line.length) {
    if (i >= nextLinkSep) {
      nextLinkSep = line.indexOf('](', i + 1);
      if (nextLinkSep === -1) break;
    }
    let linkStart = i;
    if (line[i] === '!' && line[i + 1] === '[') {
      i += 1;
    } else if (line[i] !== '[') {
      i += 1;
      continue;
    }
    let j = i + 1;
    let nested = 0;
    let validLabel = true;
    while (j < line.length) {
      const ch = line[j];
      if (ch === '[') {
        if (nested > 0) {
          validLabel = false;
          break;
        }
        nested = 1;
        j++;
      } else if (ch === ']') {
        if (nested > 0) {
          nested = 0;
          j++;
        } else {
          break;
        }
      } else {
        j++;
      }
    }
    if (!validLabel || j >= line.length || line[j] !== ']' || line[j + 1] !== '(') {
      i = linkStart + 1;
      continue;
    }
    let closeParen = -1;
    let parenDepth = 0;
    for (let k = j + 2; k < line.length; k++) {
      if (line[k] === '(') {
        parenDepth++;
      } else if (line[k] === ')') {
        if (parenDepth === 0) {
          closeParen = k;
          break;
        }
        parenDepth--;
      }
    }
    if (closeParen === -1) {
      break;
    }
    const rawTarget = line.slice(j + 2, closeParen);
    if (rawTarget.length > 0) {
      results.push({ rawTarget, index: linkStart });
      i = closeParen + 1;
    } else {
      i = j + 2;
    }
  }
  return results;
}

const REF_DEF_RX = /^\s{0,3}\[([^\]]+)\]:\s*(\S+)/;
const HTML_TAG_ATTRS = new Map([
  ['a', new Set(['href'])],
  ['img', new Set(['src', 'srcset'])],
  ['source', new Set(['srcset'])],
]);

function scanHtmlLinks(line) {
  const results = [];
  let i = 0;
  while (i < line.length) {
    const open = line.indexOf('<', i);
    if (open === -1) break;
    let p = open + 1;
    let tagEnd = -1;
    let quote = '';
    while (p < line.length) {
      const ch = line[p];
      if (quote) {
        if (ch === quote) quote = '';
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        tagEnd = p;
        break;
      }
      p++;
    }
    if (tagEnd === -1) break;
    const tagBody = line.slice(open + 1, tagEnd);
    const nameMatch = tagBody.match(/^([A-Za-z][A-Za-z0-9]*)(?=[\s/>]|$)/);
    if (nameMatch) {
      const allowedAttrs = HTML_TAG_ATTRS.get(nameMatch[1].toLowerCase());
      if (allowedAttrs) {
        let k = nameMatch[1].length;
        while (k < tagBody.length) {
          while (k < tagBody.length && /[\s/]/.test(tagBody[k])) k++;
          const attrStart = k;
          while (k < tagBody.length && /[A-Za-z0-9_:-]/.test(tagBody[k])) k++;
          const attrName = tagBody.slice(attrStart, k).toLowerCase();
          if (!attrName) {
            k++;
            continue;
          }
          while (k < tagBody.length && /\s/.test(tagBody[k])) k++;
          if (tagBody[k] !== '=') continue;
          k++;
          while (k < tagBody.length && /\s/.test(tagBody[k])) k++;
          const q = tagBody[k];
          if (q !== '"' && q !== "'") continue;
          const valStart = k + 1;
          const valEnd = tagBody.indexOf(q, valStart);
          if (valEnd === -1) break;
          const rawAttr = tagBody.slice(valStart, valEnd).trim();
          k = valEnd + 1;
          if (!rawAttr || !allowedAttrs.has(attrName)) continue;
          if (attrName === 'srcset') {
            for (const part of rawAttr.split(',')) {
              const candidate = part.trim().split(/\s+/)[0];
              if (candidate) {
                results.push({ target: candidate, column: open + 1 });
              }
            }
          } else {
            results.push({ target: rawAttr, column: open + 1 });
          }
        }
      }
    }
    i = tagEnd + 1;
  }
  return results;
}

/** Extract Markdown inline links, reference definitions, and HTML href/src/srcset links. */
export function extractMarkdownLinks(markdownText) {
  const links = [];

  for (const { lineNumber, text } of iterateNonCodeLines(markdownText)) {
    const cleanedLine = stripInlineCodeSpans(text);
    const refDef = cleanedLine.match(REF_DEF_RX);
    if (refDef) {
      const target = cleanLinkTarget(refDef[2]);
      if (target) {
        links.push({ target, line: lineNumber, column: 1 });
      }
      continue;
    }
    for (const match of scanInlineLinks(cleanedLine)) {
      const target = cleanLinkTarget(match.rawTarget);
      if (!target) continue;
      links.push({
        target,
        line: lineNumber,
        column: match.index + 1,
      });
    }
    for (const htmlLink of scanHtmlLinks(cleanedLine)) {
      links.push({
        target: htmlLink.target,
        line: lineNumber,
        column: htmlLink.column,
      });
    }
  }

  return links;
}

function safeDecodeUri(segment) {
  try {
    return decodeURIComponent(segment);
  } catch (err) {
    if (err instanceof URIError) {
      return segment;
    }
    throw err;
  }
}

const ADR_FILE_RE = /^\d{4}-[a-z0-9-]+\.md$/i;

function resolveSupersededAdrFallback(cwd, adrRoot, candidatePath) {
  if (path.dirname(candidatePath) !== adrRoot) return null;
  const base = path.basename(candidatePath);
  if (!ADR_FILE_RE.test(base)) return null;
  const archived = resolveContainedPath(cwd, path.posix.join('docs/adr/superseded', base));
  return archived && fs.existsSync(archived) && fs.statSync(archived).isFile() ? archived : null;
}

function resolveLinkTarget(cwd, posix, absFile, decodedPath) {
  const resolvedTarget = decodedPath.startsWith('/')
    ? resolveContainedPath(cwd, decodedPath.slice(1))
    : resolveContainedPath(cwd, decodedPath, path.dirname(absFile));

  if (!resolvedTarget) {
    return { escaped: true, target: null };
  }
  if (fs.existsSync(resolvedTarget)) {
    return { escaped: false, target: resolvedTarget };
  }

  const adrRoot = path.join(cwd, 'docs', 'adr');
  const supersededTarget = resolveSupersededAdrFallback(cwd, adrRoot, resolvedTarget);
  if (supersededTarget) {
    return { escaped: false, target: supersededTarget };
  }

  if (posix.startsWith('docs/adr/superseded/') && !decodedPath.startsWith('/')) {
    const fromAdrRoot = resolveContainedPath(cwd, decodedPath, path.dirname(path.dirname(absFile)));
    if (fromAdrRoot) {
      if (fs.existsSync(fromAdrRoot)) {
        return { escaped: false, target: fromAdrRoot };
      }
      const archivedFromAdrRoot = resolveSupersededAdrFallback(cwd, adrRoot, fromAdrRoot);
      if (archivedFromAdrRoot) {
        return { escaped: false, target: archivedFromAdrRoot };
      }
    }
  }

  return { escaped: false, target: null };
}

/** Check relative Markdown links and heading anchors across targetFiles. */
export function checkLinks({ cwd, targetFiles }) {
  const findings = [];
  const headingCache = new Map();

  function getFileHeadings(absPath) {
    const safePath = assertContainedRealpath(cwd, absPath);
    if (!safePath) return new Set();
    const key = path.resolve(safePath);
    if (!headingCache.has(key)) {
      const text = fs.readFileSync(key, 'utf8');
      headingCache.set(key, extractHeadings(text));
    }
    return headingCache.get(key);
  }

  for (const relFile of targetFiles) {
    const posix = toPosixPath(relFile);
    if (!posix.endsWith('.md')) continue;
    const absFile = resolveContainedPath(cwd, posix);
    if (!absFile || !fs.existsSync(absFile) || !fs.statSync(absFile).isFile()) continue;

    const rawText = fs.readFileSync(absFile, 'utf8');
    const links = extractMarkdownLinks(rawText);

    for (const link of links) {
      if (EXTERNAL_SCHEME_RE.test(link.target)) continue;

      const hashIdx = link.target.indexOf('#');
      const rawPathPart = hashIdx === -1 ? link.target : link.target.slice(0, hashIdx);
      const rawAnchor = hashIdx === -1 ? '' : link.target.slice(hashIdx + 1);
      const pathWithoutQuery = rawPathPart.split('?')[0];
      const decodedPath = safeDecodeUri(pathWithoutQuery);
      const decodedAnchor = safeDecodeUri(rawAnchor).toLowerCase();

      if (!decodedPath) {
        if (!decodedAnchor) continue;
        const localHeadings = getFileHeadings(absFile);
        if (!localHeadings.has(decodedAnchor)) {
          findings.push(
            createFinding({
              ruleId: 'docs/broken-anchor',
              severity: 'error',
              message: `Broken same-file anchor "#${rawAnchor}" in ${posix}.`,
              file: posix,
              line: link.line,
              column: link.column,
              remediation: `Update "#${rawAnchor}" to match an existing heading in ${posix}.`,
            }),
          );
        }
        continue;
      }

      const { escaped, target: resolvedTarget } = resolveLinkTarget(cwd, posix, absFile, decodedPath);

      if (escaped) {
        findings.push(
          createFinding({
            ruleId: 'docs/broken-link',
            severity: 'error',
            message: `Relative link "${link.target}" escapes repository root.`,
            file: posix,
            line: link.line,
            column: link.column,
            remediation: `Keep relative links within the repository root.`,
          }),
        );
        continue;
      }

      if (!resolvedTarget) {
        findings.push(
          createFinding({
            ruleId: 'docs/broken-link',
            severity: 'error',
            message: `Broken relative link "${link.target}" (target not found).`,
            file: posix,
            line: link.line,
            column: link.column,
            remediation: `Fix or remove the missing target "${decodedPath}".`,
          }),
        );
        continue;
      }

      if (decodedAnchor) {
        const stat = fs.statSync(resolvedTarget);
        if (stat.isFile() && resolvedTarget.toLowerCase().endsWith('.md')) {
          const targetHeadings = getFileHeadings(resolvedTarget);
          if (!targetHeadings.has(decodedAnchor)) {
            findings.push(
              createFinding({
                ruleId: 'docs/broken-anchor',
                severity: 'error',
                message: `Broken anchor "#${rawAnchor}" in link "${link.target}".`,
                file: posix,
                line: link.line,
                column: link.column,
                remediation: `Update "#${rawAnchor}" to match a heading in ${toPosixPath(path.relative(cwd, resolvedTarget))}.`,
              }),
            );
          }
        }
      }
    }
  }

  return findings;
}
