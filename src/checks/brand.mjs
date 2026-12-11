import fs from 'node:fs';
import path from 'node:path';
import { createFinding, toPosixPath } from '../findings.mjs';
import { resolveContainedPath } from '../utils.mjs';

const DEFAULT_INCLUDE_EXTENSIONS = ['.svg', '.md', '.html', '.css'];
const SVG_RX_ATTR = /\brx\s*=\s*(['"])\s*([0-9]+(?:\.[0-9]+)?)\s*(?:px)?\s*\1/gi;

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildHexMatchers(forbiddenHex) {
  if (!Array.isArray(forbiddenHex)) return [];
  const matchers = [];
  for (const raw of forbiddenHex) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const normalized = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
    matchers.push({
      raw: trimmed,
      rx: new RegExp(`${escapeRegExp(normalized)}(?![0-9a-f])`, 'i'),
    });
  }
  return matchers;
}

/** Check brand token contract (forbidden hex colors and rounded SVG rx>0 corners). */
export function checkBrandContract({ cwd, config, targetFiles }) {
  const brand = config?.rules?.brand;
  if (!brand || typeof brand !== 'object') {
    return [];
  }

  const hexMatchers = buildHexMatchers(brand.forbiddenHex);
  const forbidRoundedRx = brand.forbidRoundedRx === true;
  if (hexMatchers.length === 0 && !forbidRoundedRx) {
    return [];
  }

  const includeExtensions = new Set(
    (Array.isArray(brand.includeExtensions) && brand.includeExtensions.length > 0
      ? brand.includeExtensions
      : DEFAULT_INCLUDE_EXTENSIONS
    ).map((ext) => ext.toLowerCase()),
  );

  const findings = [];

  for (const relFile of targetFiles) {
    const posix = toPosixPath(relFile);
    const ext = path.extname(posix).toLowerCase();
    if (!includeExtensions.has(ext)) continue;

    const absPath = resolveContainedPath(cwd, posix);
    if (!absPath || !fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) continue;

    const lines = fs.readFileSync(absPath, 'utf8').replace(/\r\n/g, '\n').split('\n');
    for (let i = 0; i < lines.length; i++) {
      const lineNumber = i + 1;
      const line = lines[i];

      for (const { raw, rx } of hexMatchers) {
        if (rx.test(line)) {
          findings.push(
            createFinding({
              ruleId: 'brand/forbidden-hex',
              severity: 'error',
              message: `Forbidden brand hex color "${raw}" detected.`,
              file: posix,
              line: lineNumber,
              remediation: `Replace "${raw}" with an approved brand token color.`,
            }),
          );
        }
      }

      if (forbidRoundedRx && ext === '.svg') {
        SVG_RX_ATTR.lastIndex = 0;
        let match;
        while ((match = SVG_RX_ATTR.exec(line)) !== null) {
          if (Number.parseFloat(match[2]) > 0) {
            findings.push(
              createFinding({
                ruleId: 'brand/rounded-corners',
                severity: 'error',
                message: `Non-zero SVG corner radius rx="${match[2]}" violates 0px corner contract.`,
                file: posix,
                line: lineNumber,
                remediation: 'Set rx="0" or remove the rx attribute to enforce sharp 0px geometry.',
              }),
            );
            break;
          }
        }
      }
    }
  }

  return findings;
}
