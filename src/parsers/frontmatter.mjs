function stripUnquotedComment(raw) {
  let quote = null;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (quote) {
      if (ch === '\\' && quote === '"' && i + 1 < raw.length) {
        i++;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
    } else {
      if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '#' && (i === 0 || /\s/.test(raw[i - 1]))) {
        return raw.slice(0, i).trim();
      }
    }
  }
  return raw.trim();
}

function parseScalar(raw) {
  const trimmed = stripUnquotedComment(raw);
  if (trimmed === '' || trimmed === 'null' || trimmed === '~') {
    return null;
  }
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    const inner = trimmed.slice(1, -1);
    if (trimmed.startsWith('"')) {
      return inner.replace(/\\(["\\ntr])/g, (_, esc) => {
        if (esc === 'n') return '\n';
        if (esc === 't') return '\t';
        if (esc === 'r') return '\r';
        return esc;
      });
    }
    return inner.replace(/''/g, "'");
  }
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }
  return trimmed;
}

function splitInlineArray(inner) {
  const items = [];
  let current = '';
  let quote = null;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (quote) {
      current += ch;
      if (ch === '\\' && quote === '"' && i + 1 < inner.length) {
        current += inner[++i];
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === ',') {
      items.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim().length > 0) {
    items.push(current.trim());
  }
  return items;
}

function parseInlineArray(raw) {
  const inner = raw.slice(1, -1).trim();
  if (!inner) return [];
  return splitInlineArray(inner).map((item) => parseScalar(item));
}

/**
 * Parse lightweight YAML frontmatter at the top of a Markdown document.
 * Never throws; returns structured diagnostics and 1-based line mappings.
 */
export function parseFrontmatter(markdownText, { allowNestedMaps = false } = {}) {
  const normalized = String(markdownText).replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');

  if (!/^---\s*$/.test(lines[0] ?? '')) {
    return {
      hasFrontmatter: false,
      data: null,
      error: null,
      body: normalized,
      startLine: null,
      endLine: null,
      keyLines: {},
    };
  }

  let endIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (/^(?:---|\.\.\.)\s*$/.test(lines[i])) {
      endIdx = i;
      break;
    }
  }

  if (endIdx === -1) {
    return {
      hasFrontmatter: true,
      data: null,
      error: 'Unterminated YAML frontmatter block (missing closing "---").',
      body: normalized,
      startLine: 1,
      endLine: null,
      keyLines: {},
    };
  }

  const data = {};
  const keyLines = {};
  let activeListKey = null;

  for (let i = 1; i < endIdx; i++) {
    const lineNumber = i + 1;
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const listMatch = rawLine.match(/^\s*-\s+(.*)$/);
    if (listMatch) {
      if (!activeListKey) {
        return {
          hasFrontmatter: true,
          data: null,
          error: `Unexpected list item at line ${lineNumber} without a parent key.`,
          body: lines.slice(endIdx + 1).join('\n'),
          startLine: 1,
          endLine: endIdx + 1,
          keyLines,
        };
      }
      data[activeListKey].push(parseScalar(listMatch[1]));
      continue;
    }

    if (/^\s+/.test(rawLine)) {
      if (allowNestedMaps && activeListKey) {
        const nestedKv = rawLine.match(/^\s+([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
        if (nestedKv) {
          const subKey = nestedKv[1];
          if (subKey === '__proto__' || subKey === 'constructor' || subKey === 'prototype') {
            return {
              hasFrontmatter: true,
              data: null,
              error: `Forbidden prototype key "${subKey}" in frontmatter at line ${lineNumber}.`,
              body: lines.slice(endIdx + 1).join('\n'),
              startLine: 1,
              endLine: endIdx + 1,
              keyLines,
            };
          }
          if (Array.isArray(data[activeListKey]) && data[activeListKey].length === 0) {
            data[activeListKey] = {};
          }
          if (data[activeListKey] && typeof data[activeListKey] === 'object' && !Array.isArray(data[activeListKey])) {
            data[activeListKey][subKey] = parseScalar(nestedKv[2]);
            continue;
          }
        }
      }
      return {
        hasFrontmatter: true,
        data: null,
        error: `Unsupported nested indentation in frontmatter at line ${lineNumber}.`,
        body: lines.slice(endIdx + 1).join('\n'),
        startLine: 1,
        endLine: endIdx + 1,
        keyLines,
      };
    }

    const kvMatch = rawLine.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kvMatch) {
      return {
        hasFrontmatter: true,
        data: null,
        error: `Malformed YAML frontmatter entry at line ${lineNumber}.`,
        body: lines.slice(endIdx + 1).join('\n'),
        startLine: 1,
        endLine: endIdx + 1,
        keyLines,
      };
    }

    const key = kvMatch[1];
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return {
        hasFrontmatter: true,
        data: null,
        error: `Forbidden prototype key "${key}" in frontmatter at line ${lineNumber}.`,
        body: lines.slice(endIdx + 1).join('\n'),
        startLine: 1,
        endLine: endIdx + 1,
        keyLines,
      };
    }
    const rawVal = stripUnquotedComment(kvMatch[2]);
    keyLines[key] = lineNumber;

    if (rawVal === '') {
      data[key] = [];
      activeListKey = key;
    } else if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
      data[key] = parseInlineArray(rawVal);
      activeListKey = null;
    } else {
      data[key] = parseScalar(rawVal);
      activeListKey = null;
    }
  }

  return {
    hasFrontmatter: true,
    data,
    error: null,
    body: lines.slice(endIdx + 1).join('\n'),
    startLine: 1,
    endLine: endIdx + 1,
    keyLines,
  };
}
