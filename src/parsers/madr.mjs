export const VALID_ADR_SIMPLE_STATUSES = ['Proposed', 'Accepted', 'Rejected'];

const ADR_FILENAME_RX = /^(\d{4})-([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;
const SUPERSEDED_BY_RX = /^Superseded by \[ADR-(\d{4})\]\(([^)]+)\)$/;
const MARKDOWN_LINK_RX = /\[ADR-(\d{4})\]\(([^)]+)\)/g;

/** Parse a canonical NNNN-slug.md ADR filename into structured metadata, or null if invalid. */
export function parseAdrFilename(filename) {
  const match = String(filename).match(ADR_FILENAME_RX);
  if (!match) return null;
  return {
    number: match[1],
    numericId: Number.parseInt(match[1], 10),
    slug: match[2],
    filename: match[0],
  };
}

/** Convert an ADR title into a lowercase ASCII kebab-case filename slug. */
export function slugifyTitle(title) {
  return String(title ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseLinkList(raw) {
  const links = [];
  if (!raw || /^none$/i.test(raw.trim())) {
    return links;
  }
  const rx = new RegExp(MARKDOWN_LINK_RX.source, 'g');
  let match;
  while ((match = rx.exec(raw)) !== null) {
    links.push({ id: match[1], target: match[2] });
  }
  return links;
}

/**
 * Parse MADR 4.x header bullets (`- **Status:**`, `- **Date:** ... · **Deciders:** ... · **Supersedes:** ...`).
 * Returns structured fields, link references, and 1-based line numbers.
 */
export function parseMadr(markdownText) {
  const normalized = String(markdownText).replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');

  let title = null;
  let adrNumber = null;
  let titleLine = null;
  let headerEndLine = lines.length;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (titleLine === null) {
      const h1Match = line.match(/^#\s+(?:ADR-(\d{4})\s*:\s*)?(.+?)\s*$/);
      if (h1Match) {
        adrNumber = h1Match[1] ?? null;
        title = h1Match[2].trim();
        titleLine = i + 1;
        continue;
      }
      if (line.trim() !== '') {
        break;
      }
      continue;
    }

    if (/^##\s+/.test(line)) {
      headerEndLine = i;
      break;
    }
  }

  const fields = {};
  const keyLines = {};

  if (titleLine !== null) {
    for (let i = titleLine; i < headerEndLine; i++) {
      const lineNumber = i + 1;
      const trimmed = lines[i].trim();
      if (!trimmed.startsWith('- ')) continue;

      const content = trimmed.slice(2).trim();
      if (!content.startsWith('**')) continue;

      const rawParts = content.split('·');
      const segments = [];
      for (const rawPart of rawParts) {
        const trimmedPart = rawPart.trim();
        if (segments.length > 0 && !/^\*\*[A-Za-z][^*]*:\*\*/.test(trimmedPart)) {
          segments[segments.length - 1] = `${segments[segments.length - 1]}·${rawPart}`;
        } else {
          segments.push(trimmedPart);
        }
      }
      for (const segment of segments) {
        const kvMatch = segment.match(/^\*\*([A-Za-z][^*]*?):\*\*\s*(.*)$/);
        if (!kvMatch) continue;
        const key = kvMatch[1].trim().toLowerCase();
        const value = kvMatch[2].trim();
        fields[key] = value;
        keyLines[key] = lineNumber;
      }
    }
  }

  const status = fields.status ?? null;
  let statusKind = null;
  let supersededBy = null;
  let statusValid = false;

  if (status) {
    if (VALID_ADR_SIMPLE_STATUSES.includes(status)) {
      statusKind = status;
      statusValid = true;
    } else {
      const supMatch = status.match(SUPERSEDED_BY_RX);
      if (supMatch) {
        statusKind = 'Superseded';
        supersededBy = { id: supMatch[1], target: supMatch[2] };
        statusValid = true;
      }
    }
  }

  const supersedesRaw = fields.supersedes ?? null;
  const supersedesLinks = parseLinkList(supersedesRaw);
  const supersedes = supersedesLinks.length > 0 ? supersedesLinks[0] : null;
  const hasExplicitSupersedes =
    supersedesRaw !== null &&
    (/^none$/i.test(supersedesRaw.trim()) || supersedesLinks.length > 0);

  const errors = [];
  if (!title) {
    errors.push('Missing top-level "# ADR-NNNN: Title" heading.');
  }
  if (!status) {
    errors.push('Missing "- **Status:**" header field.');
  } else if (!statusValid) {
    errors.push(
      `Invalid ADR status "${status}". Expected Proposed, Accepted, Rejected, or "Superseded by [ADR-YYYY](../YYYY-slug.md)".`,
    );
  }
  if (!fields.date) {
    errors.push('Missing "**Date:**" header field.');
  }

  return {
    valid: errors.length === 0,
    errors,
    adrNumber,
    title,
    titleLine,
    status,
    statusKind,
    supersededBy,
    date: fields.date ?? null,
    deciders: fields.deciders ?? null,
    supersedesRaw,
    supersedes,
    supersedesLinks,
    hasExplicitSupersedes,
    keyLines,
  };
}

/**
 * Update only the Status value inside an ADR's MADR header, preserving all other content and the body byte-for-byte.
 */
export function updateMadrStatus(markdownText, newStatus) {
  const normalized = String(markdownText).replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  let headerLimit = lines.length;
  for (let i = 0; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) {
      headerLimit = i;
      break;
    }
  }

  let updated = false;
  for (let i = 0; i < headerLimit; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed.startsWith('- ')) continue;
    if (/\*\*Status:\*\*/i.test(lines[i])) {
      lines[i] = lines[i].replace(
        /(\*\*Status:\*\*\s*)([^·\n]*?)(\s*(?:·|$))/,
        `$1${newStatus}$3`,
      );
      updated = true;
      break;
    }
  }

  if (!updated) {
    throw new Error('Could not locate "**Status:**" header field in ADR.');
  }
  return lines.join('\n');
}

/** Extract the ADR body starting at the first "## " section heading for immutability comparison. */
export function extractAdrBody(markdownText) {
  const normalized = String(markdownText).replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) {
      return lines.slice(i).join('\n');
    }
  }
  return '';
}

/** Render a new MADR 4.x ADR template matching repository conventions (BOM-free LF). */
export function renderAdrTemplate({
  id,
  title,
  status = 'Proposed',
  date,
  deciders = 'TBD',
  supersedes = 'None',
}) {
  return [
    `# ADR-${id}: ${title}`,
    '',
    `- **Status:** ${status}`,
    `- **Date:** ${date} · **Deciders:** ${deciders} · **Supersedes:** ${supersedes}`,
    '',
    '## Context & Decision Drivers',
    '',
    '- Describe the architectural context, constraints, and decision drivers.',
    '',
    '## Considered Options',
    '',
    '- **Option A (Selected):** Describe the chosen approach and rationale.',
    '- **Option B (Rejected):** Describe the rejected alternative and trade-offs.',
    '',
    '## Decision',
    '',
    'State the decision clearly and its operational boundaries.',
    '',
    '## Consequences',
    '',
    '- **Positive:** Expected benefits.',
    '- **Negative:** Trade-offs or follow-up work.',
    '',
    '## Security, Privacy & Compliance Impact',
    '',
    '- Document security, privacy, or compliance implications (or `None identified`).',
    '',
    '## References',
    '',
    '- Add links to related ADRs, specifications, or research.',
    '',
  ].join('\n');
}
