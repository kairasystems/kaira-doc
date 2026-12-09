import fs from 'node:fs';
import path from 'node:path';
import { createFinding, toPosixPath } from '../findings.mjs';
import { parseFrontmatter } from '../parsers/frontmatter.mjs';
import { resolveContainedPath } from '../utils.mjs';

const EXTERNAL_SCHEME_RE = /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|\/\/)/;

/** Convert a Markdown heading into a GitHub-compatible anchor slug. */
export function slugifyHeading(rawText) {
  return String(rawText)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/[*_~]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/ /g, '-')
    .replace(/^-+|-+$/g, '');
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

function iterateNonCodeLines(markdownText) {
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
    const match = text.match(/^#{1,6}\s+(.+?)\s*#*\s*$/);
    if (!match) continue;
    const base = slugifyHeading(match[1]);
    if (!base) continue;

    const seen = counts.get(base) ?? 0;
    const anchor = seen === 0 ? base : `${base}-${seen}`;
    counts.set(base, seen + 1);
    anchors.add(anchor);
  }

  return anchors;
}

function cleanLinkTarget(rawTarget) {
  let target = rawTarget.trim();
  if (target.startsWith('<') && target.includes('>')) {
    target = target.slice(1, target.indexOf('>')).trim();
  } else {
    target = target.replace(/\s+(?:"[^"]*"|'[^']*')\s*$/, '').trim();
  }
  return target;
}

/** Extract Markdown inline links while ignoring fenced code blocks and inline code spans. */
export function extractMarkdownLinks(markdownText) {
  const links = [];
  const linkRe = /!?\[(?:[^[\]]|\[[^\]]*\])*\]\(([^)]+)\)/g;

  for (const { lineNumber, text } of iterateNonCodeLines(markdownText)) {
    const cleanedLine = stripInlineCodeSpans(text);
    linkRe.lastIndex = 0;
    let match;
    while ((match = linkRe.exec(cleanedLine)) !== null) {
      const target = cleanLinkTarget(match[1]);
      if (!target) continue;
      links.push({
        target,
        line: lineNumber,
        column: match.index + 1,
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

function resolveSupersededAdrFallback(adrRoot, candidatePath) {
  if (path.dirname(candidatePath) !== adrRoot) return null;
  const base = path.basename(candidatePath);
  if (!ADR_FILE_RE.test(base)) return null;
  const archived = path.join(adrRoot, 'superseded', base);
  return fs.existsSync(archived) ? archived : null;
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
  const supersededTarget = resolveSupersededAdrFallback(adrRoot, resolvedTarget);
  if (supersededTarget) {
    return { escaped: false, target: supersededTarget };
  }

  if (posix.startsWith('docs/adr/superseded/') && !decodedPath.startsWith('/')) {
    const fromAdrRoot = resolveContainedPath(cwd, decodedPath, path.dirname(path.dirname(absFile)));
    if (fromAdrRoot) {
      if (fs.existsSync(fromAdrRoot)) {
        return { escaped: false, target: fromAdrRoot };
      }
      const archivedFromAdrRoot = resolveSupersededAdrFallback(adrRoot, fromAdrRoot);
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
    const key = path.resolve(absPath);
    if (!headingCache.has(key)) {
      const text = fs.readFileSync(key, 'utf8');
      headingCache.set(key, extractHeadings(text));
    }
    return headingCache.get(key);
  }

  for (const relFile of targetFiles) {
    const posix = toPosixPath(relFile);
    if (!posix.endsWith('.md')) continue;
    const absFile = path.join(cwd, posix);
    if (!fs.existsSync(absFile)) continue;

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
