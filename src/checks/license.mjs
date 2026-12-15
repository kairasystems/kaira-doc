import fs from 'node:fs';
import path from 'node:path';
import { createFinding } from '../findings.mjs';
import { assertContainedRealpath, readContainedTextFile, readTextFileIfPresent, resolveContainedPath } from '../utils.mjs';
import { loadLicenseCatalog, parseSpdxExpression } from '../parsers/spdx.mjs';
import { parseRootManifestLicenses, parseReuseToml } from '../parsers/manifests.mjs';
import { LICENSE_VARIANTS } from './matrix.mjs';

const PLACEHOLDER_PATTERNS = [
  /\[(?:yyyy|year|fullname|name|owner|copyright holders?|name of copyright owner|name of author|licensor|licensed work|additional use grant|change date|change license|permitted purpose|yyyy-mm-dd)\]/i,
  /<(?:year|yyyy|copyright holder|copyright holders|copyright_holder|name of author|name of copyright owner|owner|copyright|licensor|licensed_work|licensed work|additional_use_grant|additional use grant|change_date|change date|change_license|change license|permitted_purpose|permitted purpose|company_name|company name|licensing@example\.com)>/i,
];

const SUBSUMED_FAMILIES = new Map([
  ['BSD-4-Clause', new Set(['BSD-3-Clause', 'BSD-2-Clause'])],
  ['BSD-3-Clause', new Set(['BSD-2-Clause'])],
  ['OpenMDW-1.1', new Set(['OpenMDW-1.0'])],
  ['FSL-1.1-MIT', new Set(['MIT'])],
  ['LGPL-3.0-or-later', new Set(['GPL-3.0-or-later', 'LGPL-3.0-only', 'GPL-3.0-only'])],
  ['GPL-3.0-or-later', new Set(['GPL-3.0-only'])],
  ['GPL-2.0-or-later', new Set(['GPL-2.0-only'])],
  ['LGPL-2.1-or-later', new Set(['LGPL-2.1-only'])],
  ['AGPL-3.0-or-later', new Set(['AGPL-3.0-only'])],
  ['AGPL-3.0-only', new Set(['GPL-3.0-only'])],
  ['Sleepycat', new Set(['BSD-3-Clause', 'BSD-2-Clause'])],
  ['OFL-1.1-RFN', new Set(['OFL-1.1'])],
  ['OFL-1.1-no-RFN', new Set(['OFL-1.1'])],
]);

const SPDX_HEADER_RX = /^\s*(?:[#/*-]*\s*)?SPDX-License-Identifier:\s*(.+?)(?:\s*\*\/)?\s*$/i;
const NEGATED_OPEN_SOURCE_RX = /\b(?:not|non|no|never|rather than|instead of|unlike|isn't|is not)\b[^.!?\n]{0,30}\bopen[\s-]+source\b/gi;
const OPEN_SOURCE_CLAIM_RX = /\bopen[\s-]+source\b/i;

/** Locate the root license file among supported variants, or null if none exists. */
export function findRootLicenseFile(cwd) {
  for (const variant of LICENSE_VARIANTS) {
    const absPath = resolveContainedPath(cwd, variant);
    if (absPath && fs.existsSync(absPath) && fs.statSync(absPath).isFile()) {
      return variant;
    }
  }
  return null;
}

/** Identify SPDX license IDs from full license text using catalog fingerprints. */
export function identifyLicenseText(content, catalog = loadLicenseCatalog()) {
  if (typeof content !== 'string' || !content.trim()) {
    return [];
  }
  const normalized = content.toLowerCase().replace(/\s+/g, ' ').trim();
  const matched = [];

  for (const entry of catalog.licenses ?? []) {
    if (!entry.fingerprints || entry.fingerprints.length === 0) continue;

    const allMatch = entry.fingerprints.every((fp) => normalized.includes(fp.toLowerCase()));
    if (allMatch) {
      matched.push(entry.id);
    }
  }

  const suppressed = new Set();
  for (const id of matched) {
    const subs = SUBSUMED_FAMILIES.get(id);
    if (subs) {
      for (const subId of subs) suppressed.add(subId);
    }
  }

  return matched.filter((id) => !suppressed.has(id));
}

function isBareOrEmptyLicense(content, catalog) {
  const trimmed = content.trim();
  if (!trimmed) return true;

  const lines = trimmed.split(/\r?\n/);
  const substantiveLines = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^#+\s*(?:license|copying)?\s*$/i.test(line)) continue;
    if (SPDX_HEADER_RX.test(line)) continue;
    if (/^copyright\b/i.test(line)) continue;

    const bare = line.replace(/^#+\s*/, '').trim();
    if (catalog.byLowerId.has(bare.toLowerCase())) continue;
    if (
      catalog.licenses?.some(
        (entry) => entry.name.toLowerCase() === bare.toLowerCase(),
      )
    ) {
      continue;
    }
    substantiveLines.push(line);
  }

  const substantive = substantiveLines.join(' ').trim();
  if (!substantive) return true;

  const words = substantive.split(/\s+/).filter(Boolean);
  return trimmed.length < 120 && words.length < 20;
}

function findUnpopulatedPlaceholder(content) {
  const lines = content.split(/\r?\n/);
  for (let idx = 0; idx < lines.length; idx++) {
    for (const rx of PLACEHOLDER_PATTERNS) {
      const m = lines[idx].match(rx);
      if (m) {
        return { line: idx + 1, placeholder: m[0] };
      }
    }
  }
  return null;
}

function resolveEntry(id, catalog) {
  const base = id.endsWith('+') ? id.slice(0, -1) : id;
  return catalog.byId.get(base) ?? catalog.byLowerId.get(base.toLowerCase()) ?? null;
}

function collectAndPermissivePairs(node, catalog) {
  if (!node || node.type !== 'binary') return false;
  if (node.operator === 'AND') {
    const leftId = node.left?.type === 'license' ? node.left.baseId : null;
    const rightId = node.right?.type === 'license' ? node.right.baseId : null;
    const leftEntry = leftId ? resolveEntry(leftId, catalog) : null;
    const rightEntry = rightId ? resolveEntry(rightId, catalog) : null;
    if (leftEntry?.category === 'osi-permissive' && rightEntry?.category === 'osi-permissive') {
      return true;
    }
  }
  return (
    collectAndPermissivePairs(node.left, catalog) ||
    collectAndPermissivePairs(node.right, catalog)
  );
}

function collectRequiredTerms(node) {
  if (!node) return new Set();
  if (node.type === 'license') return new Set([node.baseId]);
  if (node.type === 'with') return new Set([node.license.baseId]);
  if (node.type === 'binary') {
    const left = collectRequiredTerms(node.left);
    const right = collectRequiredTerms(node.right);
    if (node.operator === 'AND') {
      return new Set([...left, ...right]);
    }
    return new Set([...left].filter((id) => right.has(id)));
  }
  return new Set();
}

function validateSpdxSource(expr, file, line, catalog, findings) {
  const parsed = parseSpdxExpression(expr, catalog);
  if (!parsed.ok) {
    findings.push(
      createFinding({
        ruleId: 'license/invalid-spdx-expression',
        severity: 'error',
        message: `Invalid SPDX 3.29 expression "${expr}": ${parsed.error}`,
        file,
        line,
        remediation: 'Use a valid SPDX 3.29 license expression (e.g., "MIT" or "MIT OR Apache-2.0").',
      }),
    );
    return null;
  }

  if (parsed.deprecatedGnuIds.length > 0) {
    findings.push(
      createFinding({
        ruleId: 'license/deprecated-spdx-id',
        severity: 'error',
        message: `Deprecated bare GNU SPDX ID(s): ${parsed.deprecatedGnuIds.join(', ')}.`,
        file,
        line,
        remediation: 'Specify explicit "-only" or "-or-later" qualifiers (e.g., "GPL-3.0-or-later").',
      }),
    );
  }
  return parsed;
}

function findReadmeOpenSourceClaim(cwd) {
  const raw = readContainedTextFile(cwd, 'README.md');
  if (raw === null) {
    return null;
  }
  const lines = raw.split(/\r?\n/);
  for (let idx = 0; idx < lines.length; idx++) {
    const scrubbed = lines[idx]
      .replace(/\bnon-open-source\b/gi, '')
      .replace(NEGATED_OPEN_SOURCE_RX, '');
    if (OPEN_SOURCE_CLAIM_RX.test(scrubbed)) {
      return idx + 1;
    }
  }
  return null;
}

const NOTICE_VARIANTS = ['NOTICE', 'NOTICE.txt', 'NOTICE.md'];

function hasNonEmptyNotice(cwd) {
  for (const variant of NOTICE_VARIANTS) {
    const text = readContainedTextFile(cwd, variant);
    if (text !== null && text.trim().length > 0) return true;
  }
  return false;
}

function normalizeIdForParity(id, allowGnuFamily) {
  const clean = id.endsWith('+') ? id.slice(0, -1) : id;
  if (!allowGnuFamily) return id;
  const gnuMatch = clean.match(/^((?:A|L)?GPL-\d+\.\d+)(?:-(?:only|or-later))?$/);
  return gnuMatch ? gnuMatch[1] : clean;
}

function canonicalizeSpdxAst(node) {
  if (!node) return '';
  if (node.type === 'license') return node.id;
  if (node.type === 'with') return `${node.license.id} WITH ${node.exception}`;
  if (node.type === 'binary') {
    const parts = [];
    const flatten = (n) => {
      if (n?.type === 'binary' && n.operator === node.operator) {
        flatten(n.left);
        flatten(n.right);
      } else {
        parts.push(canonicalizeSpdxAst(n));
      }
    };
    flatten(node);
    parts.sort();
    return `(${parts.join(` ${node.operator} `)})`;
  }
  return '';
}

function isManifestCompatibleWithBaseline(
  manifestParsed,
  baselineIds,
  allowGnuFamily,
  expectedParsed = null,
  baselineHasAnd = false,
) {
  if (expectedParsed) {
    return canonicalizeSpdxAst(manifestParsed.ast) === canonicalizeSpdxAst(expectedParsed.ast);
  }
  if (baselineIds.length === 0) return true;
  const baseNorm = new Set(baselineIds.map((id) => normalizeIdForParity(id, allowGnuFamily)));
  const manifestNorm = new Set(
    manifestParsed.licenses.map((id) => normalizeIdForParity(id, allowGnuFamily)),
  );
  if (baselineHasAnd) {
    return (
      manifestParsed.hasAnd &&
      !manifestParsed.hasOr &&
      [...baseNorm].every((id) => manifestNorm.has(id)) &&
      [...manifestNorm].every((id) => baseNorm.has(id))
    );
  }
  if (manifestParsed.hasAnd) {
    return [...manifestNorm].every((id) => baseNorm.has(id));
  }
  return [...manifestNorm].some((id) => baseNorm.has(id));
}

function isCcCodeViolation(id) {
  return /^CC(?:0-1\.0|-)/i.test(id);
}

const DCO_CLA_SIGNALS = [
  /\bsigned-off-by\b/i,
  /\bgit\s+commit\s+-[a-z]*s\b/i,
  /\bdeveloper\s+certificate\s+of\s+origin\b/i,
  /\bDCO\b/,
  /\bcontributor\s+license\s+agreement\b/i,
  /\bCLA\b/,
];

function checkOpenCoreBoundary(cwd, tier, rootContent, findings) {
  const severity = tier === 1 ? 'warning' : 'error';
  const eeCandidates = ['ee/LICENSE', 'ee/LICENSE.md', 'ee/LICENSE.txt'];
  let eeContent = null;

  for (const rel of eeCandidates) {
    const text = readContainedTextFile(cwd, rel)?.trim();
    if (text) {
      eeContent = text;
      break;
    }
  }

  if (!eeContent) {
    findings.push(
      createFinding({
        ruleId: 'license/open-core-boundary',
        severity,
        message: 'Mode is "open-core" but non-empty ee/LICENSE is missing.',
        file: 'ee/LICENSE',
        remediation: 'Add a commercial ee/LICENSE distinct from the OSI core LICENSE.',
      }),
    );
  } else if (rootContent && eeContent === rootContent.trim()) {
    findings.push(
      createFinding({
        ruleId: 'license/open-core-boundary',
        severity,
        message: 'ee/LICENSE must be distinct from the root OSI core LICENSE.',
        file: 'ee/LICENSE',
        remediation: 'Replace ee/LICENSE with commercial terms for enterprise extensions.',
      }),
    );
  }

  const contribText = readContainedTextFile(cwd, 'CONTRIBUTING.md');
  const hasDcoOrCla =
    contribText !== null && DCO_CLA_SIGNALS.some((rx) => rx.test(contribText));
  if (!hasDcoOrCla) {
    findings.push(
      createFinding({
        ruleId: 'license/open-core-boundary',
        severity,
        message: 'Mode is "open-core" but CONTRIBUTING.md lacks a DCO (Signed-off-by) or CLA signal.',
        file: 'CONTRIBUTING.md',
        remediation: 'Document DCO (git commit -s / Signed-off-by) or CLA requirements in CONTRIBUTING.md.',
      }),
    );
  }
}

function normalizePrefix(rawPrefix) {
  return String(rawPrefix).replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+|\/+$/g, '');
}

function expressionSatisfiesTarget(coveredIds, targetParsed, coveringParsed = null) {
  if (coveringParsed?.hasAnd) {
    const targetSet = new Set(targetParsed.licenses);
    if (coveringParsed.licenses.some((id) => !targetSet.has(id))) {
      return false;
    }
  }
  if (targetParsed.hasAnd) {
    return targetParsed.licenses.every((id) => coveredIds.has(id));
  }
  return targetParsed.licenses.some((id) => coveredIds.has(id));
}

const NON_CODE_ARTIFACT_CATEGORIES = new Set(['content', 'data', 'ai-model']);

function prefixHasLicenseFile(cwd, prefix, targetParsed, catalog, nonCodeIdsOut) {
  if (!prefix) return false;
  const safePrefixDir = assertContainedRealpath(cwd, path.join(cwd, prefix));
  if (!safePrefixDir) {
    return false;
  }

  for (const variant of LICENSE_VARIANTS) {
    const candidatePath = assertContainedRealpath(cwd, path.join(safePrefixDir, variant));
    if (!candidatePath) continue;
    const text = readTextFileIfPresent(candidatePath)?.trim();
    if (!text) continue;

    const relVariant = `${prefix}/${variant}`;
    const detected = new Set(identifyLicenseText(text, catalog));
    for (const id of detected) {
      nonCodeIdsOut.add(id);
    }
    const parsedHeaders = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const m = rawLine.match(SPDX_HEADER_RX);
      if (!m) continue;
      const parsed = parseSpdxExpression(m[1], catalog);
      if (parsed.ok) {
        parsedHeaders.push(parsed);
        for (const id of parsed.licenses) {
          detected.add(id);
          nonCodeIdsOut.add(id);
        }
      }
    }
    const headerHasIncompatibleAnd = parsedHeaders.some((p) => p.hasAnd && !expressionSatisfiesTarget(detected, targetParsed, p));
    if (detected.size > 0 && !headerHasIncompatibleAnd && expressionSatisfiesTarget(detected, targetParsed)) {
      return true;
    }
  }
  return false;
}

function reusePatternMatchesPrefix(pattern, prefix) {
  const norm = normalizePrefix(pattern);
  if (norm === prefix) return true;
  if (norm.startsWith(`${prefix}/`)) {
    const rest = norm.slice(prefix.length + 1);
    return rest === '**' || rest === '*';
  }
  return false;
}

function checkReuseAndMultiArtifact(cwd, multiArtifactPaths, catalog, findings) {
  const reuse = parseReuseToml(cwd);
  const validReuseAnnotations = [];
  const multiArtifactDetectedIds = new Set();

  if (reuse.exists) {
    if (reuse.version !== 1) {
      findings.push(
        createFinding({
          ruleId: 'license/reuse-toml-invalid',
          severity: 'error',
          message: `REUSE.toml must declare "version = 1" (found ${reuse.version ?? 'none'}).`,
          file: 'REUSE.toml',
          line: 1,
          remediation: 'Set "version = 1" at the top of REUSE.toml.',
        }),
      );
    }
    if (reuse.annotations.length === 0) {
      findings.push(
        createFinding({
          ruleId: 'license/reuse-toml-invalid',
          severity: 'error',
          message: 'REUSE.toml contains no [[annotations]] entries.',
          file: 'REUSE.toml',
          line: 1,
          remediation: 'Add at least one [[annotations]] block with path and SPDX-License-Identifier.',
        }),
      );
    }

    for (const ann of reuse.annotations) {
      if (ann.paths.length === 0 || !ann.spdx) {
        findings.push(
          createFinding({
            ruleId: 'license/reuse-toml-invalid',
            severity: 'error',
            message: 'REUSE.toml [[annotations]] block must specify both path and SPDX-License-Identifier.',
            file: 'REUSE.toml',
            line: ann.line,
            remediation: 'Add non-empty path and SPDX-License-Identifier fields to the [[annotations]] block.',
          }),
        );
        continue;
      }
      const parsed = validateSpdxSource(ann.spdx, 'REUSE.toml', ann.line, catalog, findings);
      if (parsed) {
        validReuseAnnotations.push({ ann, parsed });
        for (const id of parsed.licenses) multiArtifactDetectedIds.add(id);
      }
    }
  }

  if (!multiArtifactPaths) return multiArtifactDetectedIds;

  for (const [rawPrefix, expectedExpr] of Object.entries(multiArtifactPaths)) {
    const prefix = normalizePrefix(rawPrefix);
    const parsed = validateSpdxSource(expectedExpr, '.doc-guard.json', null, catalog, findings);
    if (!parsed) continue;

    const hasSubtreeLicense = prefixHasLicenseFile(cwd, prefix, parsed, catalog, multiArtifactDetectedIds);
    const hasReuseCoverage =
      reuse.exists &&
      reuse.version === 1 &&
      validReuseAnnotations.some(
        ({ ann, parsed: annParsed }) =>
          ann.paths.some((p) => reusePatternMatchesPrefix(p, prefix)) &&
          expressionSatisfiesTarget(new Set(annParsed.licenses), parsed, annParsed),
      );

    if (!hasSubtreeLicense && !hasReuseCoverage) {
      findings.push(
        createFinding({
          ruleId: 'license/multi-artifact-missing',
          severity: 'error',
          message: `Configured multi-artifact path "${rawPrefix}" (${expectedExpr}) lacks "${prefix}/LICENSE*" or a matching REUSE.toml annotation.`,
          file: `${prefix}/LICENSE`,
          remediation: `Add "${prefix}/LICENSE" or a matching [[annotations]] entry in root REUSE.toml.`,
        }),
      );
    }
  }
  return multiArtifactDetectedIds;
}

const PROPRIETARY_TEXT_RX = /\bproprietary\b|\bcommercial license\b|\bno rights\s+are granted\b/i;

function isProprietaryRefOrText(id, catalog) {
  return /^(?:DocumentRef-[^:]+:)?LicenseRef-/i.test(id) && !resolveEntry(id, catalog);
}

/**
 * Run deterministic license governance checks across root LICENSE*, manifests, and config.
 */
export function checkLicense({ cwd, config, catalog = loadLicenseCatalog() }) {
  const findings = [];
  const licenseRules = config?.rules?.license ?? {};
  const mode = config?.mode ?? 'oss';
  const parsedExpressions = [];
  let expectedParsed = null;

  if (licenseRules.expected !== undefined) {
    expectedParsed = validateSpdxSource(
      licenseRules.expected,
      '.doc-guard.json',
      null,
      catalog,
      findings,
    );
    if (expectedParsed) {
      parsedExpressions.push({ parsed: expectedParsed, file: '.doc-guard.json', line: null });
    }
  }

  const licenseFile = findRootLicenseFile(cwd);
  let content = '';
  let rootBare = false;
  let identifiedIds = [];
  const licenseHeaderIds = [];

  let rootHasAnd = false;
  if (licenseFile) {
    content = readContainedTextFile(cwd, licenseFile) ?? '';
    if (isBareOrEmptyLicense(content, catalog)) {
      rootBare = true;
      findings.push(
        createFinding({
          ruleId: 'license/bare-or-empty',
          severity: 'error',
          message: `${licenseFile} is empty or contains only a bare identifier without full license text.`,
          file: licenseFile,
          line: 1,
          remediation: 'Replace with the full unmodified license text including copyright notice.',
        }),
      );
    } else {
      const placeholderHit = findUnpopulatedPlaceholder(content);
      if (placeholderHit) {
        findings.push(
          createFinding({
            ruleId: 'license/unpopulated-placeholder',
            severity: 'error',
            message: `Unpopulated template placeholder "${placeholderHit.placeholder}" in ${licenseFile}.`,
            file: licenseFile,
            line: placeholderHit.line,
            remediation: 'Replace all template placeholders with actual copyright holder, year, and license parameters.',
          }),
        );
      }

      const lines = content.split(/\r?\n/);
      for (let idx = 0; idx < lines.length; idx++) {
        const spdxMatch = lines[idx].match(SPDX_HEADER_RX);
        if (spdxMatch) {
          const parsed = validateSpdxSource(spdxMatch[1], licenseFile, idx + 1, catalog, findings);
          if (parsed) {
            parsedExpressions.push({ parsed, file: licenseFile, line: idx + 1 });
            licenseHeaderIds.push(...parsed.licenses);
            if (parsed.hasAnd) rootHasAnd = true;
          }
        }
      }

      identifiedIds = identifyLicenseText(content, catalog);
    }
  }

  const manifestEntries = parseRootManifestLicenses(cwd);
  const manifestParsedList = [];
  for (const entry of manifestEntries) {
    if (!entry.expression) continue;
    const parsed = validateSpdxSource(entry.expression, entry.file, null, catalog, findings);
    if (parsed) {
      parsedExpressions.push({ parsed, file: entry.file, line: null });
      manifestParsedList.push({ entry, parsed });

      const ccIds = parsed.licenses.filter(isCcCodeViolation);
      if (ccIds.length > 0) {
        findings.push(
          createFinding({
            ruleId: 'license/cc-on-code-manifest',
            severity: 'error',
            message: `Creative Commons license (${ccIds.join(', ')}) declared on software code manifest "${entry.file}".`,
            file: entry.file,
            remediation: 'Use an OSI software license or "0BSD" / "MIT-0" for code manifests; keep CC-* on non-code artifacts.',
          }),
        );
      }
    }
  }

  const parityEnabled = licenseRules.manifestParity !== false;
  if (parityEnabled && manifestParsedList.length > 0) {
    const baselineIds = expectedParsed
      ? expectedParsed.licenses
      : [...new Set([...identifiedIds, ...licenseHeaderIds])];
    const allowGnuFamily = !expectedParsed && licenseHeaderIds.length === 0;

    if (baselineIds.length > 0) {
      for (const { entry, parsed } of manifestParsedList) {
        if (!isManifestCompatibleWithBaseline(parsed, baselineIds, allowGnuFamily, expectedParsed, rootHasAnd)) {
          findings.push(
            createFinding({
              ruleId: 'license/manifest-mismatch',
              severity: 'error',
              message: `Manifest "${entry.file}" declares "${entry.expression}", which disagrees with root license (${baselineIds.join(', ')}).`,
              file: entry.file,
              remediation: 'Align the manifest license field with the repository root LICENSE or rules.license.expected.',
            }),
          );
        }
      }
    }
  }

  const multiArtifactIds = checkReuseAndMultiArtifact(cwd, licenseRules.multiArtifactPaths, catalog, findings);

  if (mode === 'open-core') {
    checkOpenCoreBoundary(cwd, config?.tier ?? 1, content, findings);
  }

  if ((!licenseFile || rootBare) && parsedExpressions.length === 0 && multiArtifactIds.size === 0) {
    return findings;
  }

  const effectiveIds = new Set(identifiedIds);
  for (const { parsed } of parsedExpressions) {
    for (const id of parsed.licenses) {
      effectiveIds.add(id);
    }
  }

  const noticeRequiredBy = [...effectiveIds].filter((id) => resolveEntry(id, catalog)?.requiresNotice);
  if (noticeRequiredBy.length > 0 && !hasNonEmptyNotice(cwd)) {
    findings.push(
      createFinding({
        ruleId: 'license/missing-notice',
        severity: licenseRules.requireNotice === true ? 'error' : 'warning',
        message: `${noticeRequiredBy.join(', ')} license detected without a non-empty root NOTICE file.`,
        file: licenseFile ?? 'NOTICE',
        remediation: 'Add a root NOTICE file with copyright and upstream attribution notices (informational only).',
      }),
    );
  }

  const hasBslSignal =
    effectiveIds.has('BSL-1.0') ||
    (!rootBare && /\bboost software license\b/i.test(content));
  const hasBuslSignal =
    effectiveIds.has('BUSL-1.1') ||
    (!rootBare && /\bbusiness source license\b/i.test(content));

  if (hasBslSignal && hasBuslSignal) {
    findings.push(
      createFinding({
        ruleId: 'license/bsl-busl-collision',
        severity: 'error',
        message: 'Conflicting BSL-1.0 (Boost OSI) and BUSL-1.1 (Business Source non-OSI) signals detected.',
        file: licenseFile ?? '.doc-guard.json',
        remediation: 'Align LICENSE text and SPDX identifier to either BSL-1.0 or BUSL-1.1.',
      }),
    );
  }

  const nonOsiIds = [];
  const unknownSpdxIds = [];
  for (const id of effectiveIds) {
    const entry = resolveEntry(id, catalog);
    if (
      isProprietaryRefOrText(id, catalog) ||
      /^LicenseRef-|^DocumentRef-/i.test(id) ||
      id.toUpperCase() === 'UNLICENSED'
    ) {
      nonOsiIds.push(entry ? entry.id : id);
    } else if (!entry) {
      unknownSpdxIds.push(id);
    } else if (entry.osi === false) {
      nonOsiIds.push(entry.id);
    }
  }
  for (const id of multiArtifactIds) {
    const entry = resolveEntry(id, catalog);
    if (isProprietaryRefOrText(id, catalog) || /^LicenseRef-|^DocumentRef-/i.test(id)) {
      if (!nonOsiIds.includes(entry ? entry.id : id)) {
        nonOsiIds.push(entry ? entry.id : id);
      }
    } else if (!entry) {
      if (!unknownSpdxIds.includes(id)) unknownSpdxIds.push(id);
    } else if (entry.osi === false && !NON_CODE_ARTIFACT_CATEGORIES.has(entry.category)) {
      if (!nonOsiIds.includes(entry.id)) {
        nonOsiIds.push(entry.id);
      }
    }
  }
  if (
    licenseFile &&
    !rootBare &&
    PROPRIETARY_TEXT_RX.test(content)
  ) {
    nonOsiIds.push('proprietary');
  }

  if (mode === 'oss' && unknownSpdxIds.length > 0) {
    findings.push(
      createFinding({
        ruleId: 'license/unknown-spdx-id',
        severity: 'warning',
        message: `SPDX identifier(s) not in curated catalog: ${unknownSpdxIds.join(', ')}; verify OSI approval manually.`,
        file: licenseFile ?? '.doc-guard.json',
        remediation: 'Confirm OSI approval for uncataloged SPDX IDs or use a curated SPDX 3.29 identifier.',
      }),
    );
  }

  if (mode === 'oss' && licenseRules.allowNonOsiInOss !== true && nonOsiIds.length > 0) {
    findings.push(
      createFinding({
        ruleId: 'license/non-osi-in-oss',
        severity: 'error',
        message: `Repository mode is "oss" but detected non-OSI license(s): ${nonOsiIds.join(', ')}.`,
        file: licenseFile ?? '.doc-guard.json',
        remediation: 'Use an OSI-approved license, change mode to "open-core"/"commercial", or set rules.license.allowNonOsiInOss: true.',
      }),
    );
  }

  if (nonOsiIds.length > 0) {
    const readmeLine = findReadmeOpenSourceClaim(cwd);
    if (readmeLine !== null) {
      findings.push(
        createFinding({
          ruleId: 'license/readme-open-source-mismatch',
          severity: 'error',
          message: `README.md claims "open source" while repository uses non-OSI license(s): ${nonOsiIds.join(', ')}.`,
          file: 'README.md',
          line: readmeLine,
          remediation: 'Describe the project accurately (e.g., "source-available") or adopt an OSI-approved license.',
        }),
      );
    }
  }

  for (const id of effectiveIds) {
    const entry = resolveEntry(id, catalog);
    if (entry && (entry.highRisk || catalog.highRiskSet.has(entry.id))) {
      findings.push(
        createFinding({
          ruleId: 'license/high-risk-advisory',
          severity: 'warning',
          message: `High-risk license "${entry.id}" detected (${entry.name}).`,
          file: licenseFile ?? '.doc-guard.json',
          remediation: 'Review legal compatibility, patent, or advertising-clause obligations before release.',
        }),
      );
    }
  }

  for (const { parsed, file, line } of parsedExpressions) {
    const requiredTerms = collectRequiredTerms(parsed.ast);
    const hasApacheAndGpl2 =
      requiredTerms.has('Apache-2.0') &&
      (requiredTerms.has('GPL-2.0-only') || requiredTerms.has('GPL-2.0'));

    if (hasApacheAndGpl2) {
      findings.push(
        createFinding({
          ruleId: 'license/high-risk-advisory',
          severity: 'warning',
          message: 'Expression combines "Apache-2.0" AND "GPL-2.0-only", which are widely treated as incompatible.',
          file,
          line,
          remediation: 'Verify license compatibility or switch to "GPL-2.0-or-later" / "GPL-3.0-or-later" or disjunctive "OR" if dual-licensing.',
        }),
      );
    } else if (parsed.hasAnd && collectAndPermissivePairs(parsed.ast, catalog)) {
      findings.push(
        createFinding({
          ruleId: 'license/high-risk-advisory',
          severity: 'warning',
          message: 'Expression joins permissive licenses with "AND" (did you mean "OR" for dual-licensing?).',
          file,
          line,
          remediation: 'Use "OR" when offering users a choice of licenses, or keep "AND" only when all terms must be satisfied together.',
        }),
      );
    }
  }

  return findings;
}
