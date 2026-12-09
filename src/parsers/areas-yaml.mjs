function stripComment(raw) {
  let quote = null;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (quote) {
      if (ch === '\\' && quote === '"' && i + 1 < raw.length) {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '#' && (i === 0 || /\s/.test(raw[i - 1]))) {
      return raw.slice(0, i).trim();
    }
  }
  return raw.trim();
}

function unquote(raw) {
  const trimmed = stripComment(raw);
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseInlineList(raw) {
  const inner = raw.slice(1, -1).trim();
  if (!inner) return [];
  const items = [];
  let cur = '';
  let quote = null;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (quote) {
      cur += ch;
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
    } else if (ch === ',') {
      if (cur.trim()) items.push(unquote(cur));
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) items.push(unquote(cur));
  return items;
}

/**
 * Parse .github/codeowners/areas.yaml (`areas:` and `locks:` lists of `{ path, owners, section? }`).
 * Supports inline arrays, block lists, and single-string `owners`.
 */
export function parseAreasYaml(yamlText) {
  const normalized = String(yamlText).replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');

  const result = { areas: [], locks: [] };
  let activeRoot = null;
  let currentItem = null;
  let expectingOwnersList = false;
  let sawKnownRoot = false;

  const commitItem = () => {
    if (!currentItem || !activeRoot) return;
    result[activeRoot].push(currentItem);
    currentItem = null;
    expectingOwnersList = false;
  };

  for (let i = 0; i < lines.length; i++) {
    const lineNumber = i + 1;
    const rawLine = lines[i];
    const cleaned = stripComment(rawLine);
    if (!cleaned) continue;

    const indent = rawLine.match(/^(\s*)/)[1].length;

    if (indent === 0) {
      commitItem();
      const rootMatch = cleaned.match(/^([A-Za-z0-9_-]+)\s*:\s*(\[\s*\])?$/);
      if (!rootMatch || (rootMatch[1] !== 'areas' && rootMatch[1] !== 'locks')) {
        return {
          valid: false,
          error: `Unexpected top-level key at line ${lineNumber}: expected "areas:" or "locks:".`,
          areas: [],
          locks: [],
        };
      }
      activeRoot = rootMatch[1];
      sawKnownRoot = true;
      continue;
    }

    if (!activeRoot) {
      return {
        valid: false,
        error: `Unexpected indented entry before "areas:" or "locks:" at line ${lineNumber}.`,
        areas: [],
        locks: [],
      };
    }

    const itemStartMatch = rawLine.match(/^\s*-\s+(.*)$/);
    if (itemStartMatch && (!expectingOwnersList || indent <= 2)) {
      commitItem();
      currentItem = { path: '', owners: [], section: '' };
      expectingOwnersList = false;
      const rest = stripComment(itemStartMatch[1]);
      if (rest) {
        const kv = rest.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
        if (!kv) {
          return {
            valid: false,
            error: `Malformed item entry at line ${lineNumber}.`,
            areas: [],
            locks: [],
          };
        }
        applyField(currentItem, kv[1], kv[2], () => {
          expectingOwnersList = true;
        });
      }
      continue;
    }

    if (expectingOwnersList && itemStartMatch) {
      const val = unquote(itemStartMatch[1]);
      if (val) currentItem.owners.push(val);
      continue;
    }

    if (!currentItem) {
      return {
        valid: false,
        error: `Expected list item under "${activeRoot}:" at line ${lineNumber}.`,
        areas: [],
        locks: [],
      };
    }

    const kvMatch = cleaned.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kvMatch) {
      return {
        valid: false,
        error: `Malformed property at line ${lineNumber}.`,
        areas: [],
        locks: [],
      };
    }
    expectingOwnersList = false;
    applyField(currentItem, kvMatch[1], kvMatch[2], () => {
      expectingOwnersList = true;
    });
  }

  commitItem();

  if (!sawKnownRoot) {
    return {
      valid: false,
      error: 'areas.yaml must declare at least "areas:" or "locks:".',
      areas: [],
      locks: [],
    };
  }

  for (const item of [...result.areas, ...result.locks]) {
    if (!item.path || item.owners.length === 0) {
      return {
        valid: false,
        error: 'Every areas.yaml entry requires non-empty "path" and "owners".',
        areas: [],
        locks: [],
      };
    }
  }

  return {
    valid: true,
    error: null,
    areas: result.areas,
    locks: result.locks,
  };
}

function applyField(item, key, rawVal, onBlockList) {
  const val = rawVal.trim();
  if (key === 'path') {
    item.path = unquote(val);
  } else if (key === 'section') {
    item.section = unquote(val);
  } else if (key === 'owners') {
    if (val === '') {
      item.owners = [];
      onBlockList();
    } else if (val.startsWith('[') && val.endsWith(']')) {
      item.owners = parseInlineList(val);
    } else {
      const single = unquote(val);
      item.owners = single ? [single] : [];
    }
  }
}

/** Deterministically compile parsed areas.yaml data into .github/CODEOWNERS content (LF). */
export function compileCodeowners({ areas = [], locks = [], sourcePath = '.github/areas.yaml' }) {
  const lines = [
    `# Generated from ${sourcePath} — do not edit manually.`,
    '',
  ];

  let lastSection = null;
  for (const area of areas) {
    const section = area.section || '';
    if (section && section !== lastSection) {
      if (lines[lines.length - 1] !== '') lines.push('');
      lines.push(`# ${section}`);
      lastSection = section;
    } else if (!section && lastSection !== null) {
      if (lines[lines.length - 1] !== '') lines.push('');
      lastSection = null;
    }
    lines.push(`${area.path} ${area.owners.join(' ')}`);
  }

  if (locks.length > 0) {
    if (lines[lines.length - 1] !== '') lines.push('');
    lines.push('# Governance locks (last-match wins)');
    for (const lock of locks) {
      lines.push(`${lock.path} ${lock.owners.join(' ')}`);
    }
  }

  lines.push('');
  return lines.join('\n');
}
