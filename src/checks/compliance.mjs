import fs from 'node:fs';
import path from 'node:path';
import { createFinding, toPosixPath } from '../findings.mjs';
import { parseFrontmatter } from '../parsers/frontmatter.mjs';
import { findMissingRunbookSections, parseIsoDateUtc } from './frontmatter.mjs';
import { checkCodeowners } from './codeowners.mjs';
import { loadOrgInheritedFiles } from './matrix.mjs';
import { readContainedTextFile, resolveContainedPath, resolveNowUtc } from '../utils.mjs';

const MS_PER_DAY = 86_400_000;
const PUBLIC_PLANE_MODES = new Set(['oss', 'open-core']);

const CRA_SCOPE_PATH = 'docs/compliance/cra-scope-and-conformity.md';
const CRA_REPORTING_PATH = 'docs/runbooks/cra-reporting.md';
const CRA_THREAT_MODEL_PATH = 'docs/security/threat-model.md';
const CRA_ANNEX_VII_PATH = 'docs/compliance/annex-vii-manifest.json';
const SOC2_CONTROL_MAP_PATH = 'docs/compliance/soc2-control-map.md';
const SOC2_PR_TEMPLATE_CANDIDATES = [
  '.github/PULL_REQUEST_TEMPLATE.md',
  '.github/pull_request_template.md',
  '.forgejo/PULL_REQUEST_TEMPLATE.md',
  '.forgejo/pull_request_template.md',
];
const PRIVATE_ONLY_PACKS = new Set(['cra', 'soc2']);
const ZERO_SHA_RX = /^0{40}$/;
const CODEOWNERS_LOCK_RULES = new Set([
  'codeowners/missing-lock',
  'codeowners/lock-overridden',
  'codeowners/missing-owners',
  'codeowners/invalid-owner',
  'codeowners/areas-yaml-invalid',
]);

const SHA_40_RX = /^[0-9a-f]{40}$/i;
const URI_OR_REL_RX = /^(?:[a-z][a-z0-9+.-]*:\S+|[^\s<>]+)$/i;
const WORM_URI_RX = /^(?:https?|s3|gs|az|urn|ipfs):\S+$/i;
const PLACEHOLDER_TOKENS = ['TO' + 'DO', 'TB' + 'D'];
const PLACEHOLDER_WORD_RX = new RegExp(`\\b(?:${PLACEHOLDER_TOKENS.join('|')})\\b`, 'i');

function hasPlaceholder(text) {
  if (PLACEHOLDER_WORD_RX.test(text)) return true;
  let hasOpenLt = false;
  let openNonEmpty = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '<') {
      hasOpenLt = true;
      openNonEmpty = false;
    } else if (ch === '\n' || ch === '\r') {
      hasOpenLt = false;
      openNonEmpty = false;
    } else if (ch === '>' && hasOpenLt && openNonEmpty) {
      return true;
    } else if (hasOpenLt) {
      openNonEmpty = true;
    }
  }
  return false;
}

function collectFilesInDir(cwd, relDir, isIgnored) {
  const absDir = resolveContainedPath(cwd, relDir);
  if (!absDir || !fs.existsSync(absDir) || !fs.statSync(absDir).isDirectory()) {
    return [];
  }
  const files = [];
  function visit(currentAbs, currentRel) {
    const entries = fs.readdirSync(currentAbs, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const nextRel = toPosixPath(path.posix.join(currentRel, entry.name));
      const nextAbs = resolveContainedPath(cwd, nextRel);
      if (!nextAbs) continue;
      if (entry.isDirectory()) {
        if (isIgnored(`${nextRel}/`) || isIgnored(nextRel)) continue;
        visit(nextAbs, nextRel);
      } else if (entry.isFile() && !isIgnored(nextRel)) {
        files.push(nextRel);
      }
    }
  }
  visit(absDir, relDir);
  files.sort();
  return files;
}

function checkPublicPlaneIsolation({ cwd, mode, packs, isIgnored }) {
  const findings = [];
  const seenPublicFiles = new Set();
  for (const dirRel of ['docs/compliance', 'docs/runbooks', 'docs/security', 'docs/postmortems']) {
    for (const relFile of collectFilesInDir(cwd, dirRel, isIgnored)) {
      if (seenPublicFiles.has(relFile)) continue;
      seenPublicFiles.add(relFile);
      findings.push(
        createFinding({
          ruleId: 'compliance/plane-isolation',
          severity: 'error',
          message: `Internal compliance or engineering artifact "${relFile}" is prohibited on ${mode} public planes.`,
          file: relFile,
          line: 1,
          remediation:
            'Move internal compliance, runbook, security, and postmortem artifacts to a private commercial repository.',
        }),
      );
    }
  }

  for (const relFile of collectFilesInDir(cwd, 'docs', isIgnored)) {
    if (seenPublicFiles.has(relFile) || relFile.startsWith('docs/adr/') || !relFile.endsWith('.md')) {
      continue;
    }
    const raw = readContainedTextFile(cwd, relFile);
    if (raw === null) continue;
    const fm = parseFrontmatter(raw);
    if (fm?.data?.audience === 'internal') {
      seenPublicFiles.add(relFile);
      findings.push(
        createFinding({
          ruleId: 'compliance/plane-isolation',
          severity: 'error',
          message: `Internal document "${relFile}" (audience: internal) is prohibited on ${mode} public planes.`,
          file: relFile,
          line: 1,
          remediation:
            'Remove "audience: internal" content or move internal documentation to a private commercial repository.',
        }),
      );
    }
  }

  const disallowedPacks = packs.filter((p) => PRIVATE_ONLY_PACKS.has(p));
  if (disallowedPacks.length > 0) {
    findings.push(
      createFinding({
        ruleId: 'compliance/plane-isolation',
        severity: 'error',
        message: `Compliance pack(s) [${disallowedPacks.join(', ')}] require mode "commercial" on a private plane (current mode: "${mode}").`,
        file: '.doc-guard.json',
        line: 1,
        remediation:
          'Disable private compliance packs (cra/soc2) on public OSS/open-core repositories or run them in a private commercial repository.',
      }),
    );
  }

  return findings;
}

function validateCraScope(cwd, findings) {
  const raw = readContainedTextFile(cwd, CRA_SCOPE_PATH);
  if (raw === null) {
    findings.push(
      createFinding({
        ruleId: 'compliance/cra-scope-missing',
        severity: 'error',
        message: `Missing CRA Article 2 scope determination document "${CRA_SCOPE_PATH}".`,
        file: CRA_SCOPE_PATH,
        line: 1,
        remediation: `Scaffold "${CRA_SCOPE_PATH}" from templates/compliance/cra-scope-and-conformity.md.`,
      }),
    );
    return;
  }

  const parsed = parseFrontmatter(raw);
  const scopeData = parsed.data ?? {};
  const scopeProblems = [];
  if (!parsed.hasFrontmatter || parsed.error) {
    scopeProblems.push('valid YAML frontmatter');
  } else {
    if (scopeData.record_type !== 'compliance') scopeProblems.push('record_type: compliance');
    if (typeof scopeData.owner !== 'string' || !scopeData.owner.trim()) {
      scopeProblems.push('non-empty owner');
    }
    if (!parseIsoDateUtc(scopeData.last_reviewed)) {
      scopeProblems.push('valid YYYY-MM-DD last_reviewed');
    }
    if (scopeData.audience !== 'internal') scopeProblems.push('audience: internal');
  }

  if (scopeProblems.length > 0) {
    findings.push(
      createFinding({
        ruleId: 'compliance/cra-scope-invalid',
        severity: 'error',
        message: `"${CRA_SCOPE_PATH}" violates compliance frontmatter invariants (${scopeProblems.join(', ')}).`,
        file: CRA_SCOPE_PATH,
        line: parsed.keyLines?.audience ?? parsed.keyLines?.record_type ?? 1,
        remediation:
          'Add valid YAML frontmatter declaring "record_type: compliance", "owner", "last_reviewed", and "audience: internal".',
      }),
    );
  }

  const body = parsed.body ?? raw;
  const hasArt2 = /article\s*2|art\.?\s*2/i.test(body);
  const hasApplicability = /remote\s+data\s+processing|distributed|applicab|in[- ]scope|out[- ]of[- ]scope/i.test(body);
  const hasClass = /product\s+class|important\s+class\s+(?:i|ii|1|2)|critical|\bdefault\b/i.test(body);

  if (!hasArt2 || !hasApplicability || !hasClass) {
    findings.push(
      createFinding({
        ruleId: 'compliance/cra-scope-incomplete',
        severity: 'error',
        message: `"${CRA_SCOPE_PATH}" must document the CRA Article 2 remote-data-processing / applicability gate and product classification.`,
        file: CRA_SCOPE_PATH,
        line: 1,
        remediation: 'Include Article 2 applicability rationale and product class (Default / Important Class I–II / Critical).',
      }),
    );
  }
}

function validateCraReporting(cwd, findings) {
  const raw = readContainedTextFile(cwd, CRA_REPORTING_PATH);
  if (raw === null) {
    findings.push(
      createFinding({
        ruleId: 'compliance/cra-reporting-missing',
        severity: 'error',
        message: `Missing CRA Article 14 ENISA SRP reporting runbook "${CRA_REPORTING_PATH}".`,
        file: CRA_REPORTING_PATH,
        line: 1,
        remediation: `Scaffold "${CRA_REPORTING_PATH}" from templates/compliance/cra-reporting.md.`,
      }),
    );
    return;
  }

  const parsed = parseFrontmatter(raw);
  const data = parsed.data ?? {};
  const validAlertIds =
    Array.isArray(data.alert_ids) &&
    data.alert_ids.length > 0 &&
    data.alert_ids.every((id) => typeof id === 'string' && id.trim().length > 0);
  const runbookProblems = [];
  if (!parsed.hasFrontmatter || parsed.error) {
    runbookProblems.push('valid YAML frontmatter');
  } else {
    if (data.record_type !== 'runbook') runbookProblems.push('record_type: runbook');
    if (data.audience !== 'internal') runbookProblems.push('audience: internal');
    if (typeof data.owner !== 'string' || !data.owner.trim()) runbookProblems.push('non-empty owner');
    if (!parseIsoDateUtc(data.last_tested)) runbookProblems.push('valid YYYY-MM-DD last_tested');
    if (!validAlertIds) runbookProblems.push('non-empty alert_ids');
  }

  const body = parsed.body ?? raw;
  const missingSections = findMissingRunbookSections(body);
  if (missingSections.length > 0) {
    runbookProblems.push(`required section(s): ${missingSections.join(', ')}`);
  }

  if (runbookProblems.length > 0) {
    findings.push(
      createFinding({
        ruleId: 'compliance/cra-reporting-runbook',
        severity: 'error',
        message: `"${CRA_REPORTING_PATH}" violates CRA runbook invariants (${runbookProblems.join(', ')}).`,
        file: CRA_REPORTING_PATH,
        line: 1,
        remediation: 'Ensure record_type: runbook, audience: internal, owner, valid last_tested, non-empty alert_ids, and all 5 runbook sections.',
      }),
    );
  }

  const hasEnisaSrp = /enisa/i.test(body) && /(?:\bsrp\b|single\s+reporting\s+platform)/i.test(body);
  const has24h = /\b24\s*(?:h|hr|hrs|hour|hours)\b/i.test(body);
  const has72h = /\b72\s*(?:h|hr|hrs|hour|hours)\b/i.test(body);
  const hasFinal14d = /\b14\s*(?:d|day|days)\b/i.test(body);
  const hasFinal1m = /\b(?:1|one)\s*(?:m|mo|month)\b|\b30\s*(?:d|day|days)\b/i.test(body);

  if (!hasEnisaSrp || !has24h || !has72h || !hasFinal14d || !hasFinal1m) {
    findings.push(
      createFinding({
        ruleId: 'compliance/cra-reporting-incomplete',
        severity: 'error',
        message: `"${CRA_REPORTING_PATH}" must document ENISA SRP submission and the 24h / 72h / 14d–1 month Article 14 reporting windows.`,
        file: CRA_REPORTING_PATH,
        line: 1,
        remediation: 'Document ENISA Single Reporting Platform (SRP) steps and 24h, 72h, 14-day, and 1-month deadlines.',
      }),
    );
  }
}

function validateCraThreatModel(cwd, config, nowUtc, findings) {
  const raw = readContainedTextFile(cwd, CRA_THREAT_MODEL_PATH);
  if (raw === null) {
    findings.push(
      createFinding({
        ruleId: 'compliance/cra-threat-model-missing',
        severity: 'error',
        message: `Missing threat model "${CRA_THREAT_MODEL_PATH}" required by CRA pack.`,
        file: CRA_THREAT_MODEL_PATH,
        line: 1,
        remediation: `Scaffold "${CRA_THREAT_MODEL_PATH}" from templates/compliance/threat-model.md.`,
      }),
    );
    return;
  }

  const parsed = parseFrontmatter(raw);
  const data = parsed.data ?? {};
  const reviewedUtc = parseIsoDateUtc(data.last_reviewed);

  if (!parsed.hasFrontmatter || parsed.error || data.audience !== 'internal' || !reviewedUtc) {
    findings.push(
      createFinding({
        ruleId: 'compliance/cra-threat-model-invalid',
        severity: 'error',
        message: `"${CRA_THREAT_MODEL_PATH}" must declare valid YAML frontmatter with "audience: internal" and a valid "last_reviewed" YYYY-MM-DD date.`,
        file: CRA_THREAT_MODEL_PATH,
        line: parsed.keyLines?.last_reviewed ?? parsed.keyLines?.audience ?? 1,
        remediation: 'Add "audience: internal" and a valid "last_reviewed: YYYY-MM-DD" date.',
      }),
    );
    return;
  }

  const configCadence = config?.rules?.threatModelCadenceDays;
  const cadenceDays =
    Number.isInteger(data.review_cadence_days) && data.review_cadence_days > 0
      ? data.review_cadence_days
      : Number.isInteger(configCadence) && configCadence > 0
        ? configCadence
        : 90;

  const ageDays = Math.floor((nowUtc.getTime() - reviewedUtc.getTime()) / MS_PER_DAY);
  if (ageDays < 0) {
    findings.push(
      createFinding({
        ruleId: 'compliance/cra-threat-model-invalid',
        severity: 'error',
        message: `Threat model "${CRA_THREAT_MODEL_PATH}" has a future last_reviewed date (${data.last_reviewed}).`,
        file: CRA_THREAT_MODEL_PATH,
        line: parsed.keyLines?.last_reviewed ?? 1,
        remediation: 'Set "last_reviewed" to today or an earlier valid calendar date.',
      }),
    );
  } else if (ageDays > cadenceDays) {
    findings.push(
      createFinding({
        ruleId: 'compliance/cra-threat-model-stale',
        severity: 'error',
        message: `Threat model "${CRA_THREAT_MODEL_PATH}" is stale (${ageDays} days since last_reviewed=${data.last_reviewed}; cadence ${cadenceDays} days).`,
        file: CRA_THREAT_MODEL_PATH,
        line: parsed.keyLines?.last_reviewed ?? 1,
        remediation: 'Review the threat model and update "last_reviewed" in YAML frontmatter.',
      }),
    );
  }
}

function validateCraAnnexVii(cwd, findings) {
  const raw = readContainedTextFile(cwd, CRA_ANNEX_VII_PATH);
  if (raw === null) {
    findings.push(
      createFinding({
        ruleId: 'compliance/cra-annex-vii-missing',
        severity: 'error',
        message: `Missing Annex VII release dossier manifest "${CRA_ANNEX_VII_PATH}".`,
        file: CRA_ANNEX_VII_PATH,
        line: 1,
        remediation: `Scaffold "${CRA_ANNEX_VII_PATH}" from templates/compliance/annex-vii-manifest.json.`,
      }),
    );
    return;
  }

  let manifest;
  try {
    manifest = JSON.parse(raw);
  } catch (err) {
    findings.push(
      createFinding({
        ruleId: 'compliance/cra-annex-vii-invalid',
        severity: 'error',
        message: `Malformed JSON in "${CRA_ANNEX_VII_PATH}": ${err.message}`,
        file: CRA_ANNEX_VII_PATH,
        line: 1,
        remediation: 'Fix JSON syntax in docs/compliance/annex-vii-manifest.json.',
      }),
    );
    return;
  }

  if (manifest === null || typeof manifest !== 'object' || Array.isArray(manifest)) {
    findings.push(
      createFinding({
        ruleId: 'compliance/cra-annex-vii-invalid',
        severity: 'error',
        message: `"${CRA_ANNEX_VII_PATH}" must be a JSON object.`,
        file: CRA_ANNEX_VII_PATH,
        line: 1,
        remediation: 'Replace manifest content with a JSON object matching the Annex VII schema.',
      }),
    );
    return;
  }

  const pushInvalid = (message, remediation) => {
    findings.push(
      createFinding({
        ruleId: 'compliance/cra-annex-vii-invalid',
        severity: 'error',
        message,
        file: CRA_ANNEX_VII_PATH,
        line: 1,
        remediation,
      }),
    );
  };

  if (
    typeof manifest.releaseCommitSha !== 'string' ||
    !SHA_40_RX.test(manifest.releaseCommitSha) ||
    ZERO_SHA_RX.test(manifest.releaseCommitSha)
  ) {
    pushInvalid(
      'Annex VII manifest requires a non-zero 40-character hexadecimal "releaseCommitSha".',
      'Set "releaseCommitSha" to the real 40-char release Git commit SHA (not 0000...0000).',
    );
  }

  if (
    typeof manifest.sbomUri !== 'string' ||
    !manifest.sbomUri.trim() ||
    hasPlaceholder(manifest.sbomUri) ||
    !URI_OR_REL_RX.test(manifest.sbomUri.trim())
  ) {
    pushInvalid(
      'Annex VII manifest requires a valid non-placeholder "sbomUri".',
      'Set "sbomUri" to the release SBOM URI or repository path.',
    );
  }

  if (
    typeof manifest.wormRetentionUri !== 'string' ||
    hasPlaceholder(manifest.wormRetentionUri) ||
    !WORM_URI_RX.test(manifest.wormRetentionUri.trim())
  ) {
    pushInvalid(
      'Annex VII manifest requires an immutable "wormRetentionUri" (https/s3/gs/az/urn/ipfs).',
      'Set "wormRetentionUri" to the 10-year WORM archive location.',
    );
  }

  if (typeof manifest.retentionYears !== 'number' || !Number.isFinite(manifest.retentionYears) || manifest.retentionYears < 10) {
    pushInvalid(
      'Annex VII manifest requires "retentionYears" >= 10 (10-year CRA WORM retention obligation).',
      'Set "retentionYears" to 10 or greater.',
    );
  }

  if (!parseIsoDateUtc(manifest.supportEndOfLifeDate)) {
    pushInvalid(
      'Annex VII manifest requires a valid calendar YYYY-MM-DD "supportEndOfLifeDate".',
      'Set "supportEndOfLifeDate" to the published security-support EOL date (YYYY-MM-DD).',
    );
  }
}

function nonEmptyString(val) {
  return typeof val === 'string' && val.trim().length > 0;
}

function pushCisaElementFinding(findings, sbomRel, message, remediation) {
  findings.push(
    createFinding({
      ruleId: 'compliance/cra-sbom-cisa-element',
      severity: 'error',
      message,
      file: sbomRel,
      line: 1,
      remediation,
    }),
  );
}

function hasCycloneDxAuthor(meta) {
  if (!meta || typeof meta !== 'object') return false;
  if (
    Array.isArray(meta.authors) &&
    meta.authors.some((a) => a && (nonEmptyString(a.name) || nonEmptyString(a.email)))
  ) {
    return true;
  }
  if (nonEmptyString(meta.supplier?.name) || nonEmptyString(meta.manufacturer?.name)) {
    return true;
  }
  if (Array.isArray(meta.tools) && meta.tools.length > 0) return true;
  if (
    meta.tools &&
    typeof meta.tools === 'object' &&
    ((Array.isArray(meta.tools.components) && meta.tools.components.length > 0) ||
      (Array.isArray(meta.tools.services) && meta.tools.services.length > 0))
  ) {
    return true;
  }
  return false;
}

function hasCycloneDxGenerationContext(meta) {
  if (!meta || typeof meta !== 'object') return false;
  if (
    Array.isArray(meta.lifecycles) &&
    meta.lifecycles.some((lc) => lc && (nonEmptyString(lc.phase) || nonEmptyString(lc.name)))
  ) {
    return true;
  }
  if (
    Array.isArray(meta.properties) &&
    meta.properties.some(
      (p) => p && /generation.?context|lifecycle/i.test(String(p.name ?? '')) && nonEmptyString(p.value),
    )
  ) {
    return true;
  }
  return false;
}

function hasCycloneDxEuvdVex(doc) {
  const meta = doc.metadata ?? {};
  if (
    Array.isArray(meta.properties) &&
    meta.properties.some(
      (p) => p && /euvd|vex/i.test(String(p.name ?? '')) && nonEmptyString(p.value),
    )
  ) {
    return true;
  }
  const refs = [
    ...(Array.isArray(doc.externalReferences) ? doc.externalReferences : []),
    ...(Array.isArray(meta.component?.externalReferences) ? meta.component.externalReferences : []),
  ];
  if (
    refs.some(
      (r) =>
        r &&
        (/vex|advisories|security/i.test(String(r.type ?? '')) ||
          /euvd|vex/i.test(String(r.url ?? '')) ||
          /euvd|vex/i.test(String(r.comment ?? ''))),
    )
  ) {
    return true;
  }
  if (
    Array.isArray(doc.vulnerabilities) &&
    doc.vulnerabilities.some(
      (v) =>
        v &&
        (/euvd/i.test(String(v.id ?? '')) ||
          /euvd/i.test(String(v.source?.name ?? '')) ||
          nonEmptyString(v.analysis?.state)),
    )
  ) {
    return true;
  }
  return false;
}

function validateCycloneDxSbom(doc, sbomRel, findings) {
  if (!nonEmptyString(doc.specVersion)) {
    pushCisaElementFinding(
      findings,
      sbomRel,
      'CycloneDX SBOM missing July 2026 CISA Minimum Element: Format Name/Version (specVersion).',
      'Set "specVersion" (e.g., "1.6") on the CycloneDX document.',
    );
  }

  const meta = doc.metadata ?? {};
  if (!hasCycloneDxAuthor(meta)) {
    pushCisaElementFinding(
      findings,
      sbomRel,
      'CycloneDX SBOM missing July 2026 CISA Minimum Element: SBOM Author (metadata.authors / supplier / tools).',
      'Populate metadata.authors, metadata.supplier.name, or metadata.tools.',
    );
  }

  if (!hasCycloneDxGenerationContext(meta)) {
    pushCisaElementFinding(
      findings,
      sbomRel,
      'CycloneDX SBOM missing July 2026 CISA Minimum Element: Generation Context (metadata.lifecycles or generation-context property).',
      'Populate metadata.lifecycles (e.g., [{"phase": "build"}]).',
    );
  }

  const components = Array.isArray(doc.components) ? doc.components : [];
  if (components.length === 0) {
    pushCisaElementFinding(
      findings,
      sbomRel,
      'CycloneDX SBOM contains no components to verify July 2026 CISA Minimum Elements.',
      'Include at least one component with producer, pURL/CPE, hash, and SPDX license.',
    );
  } else {
    for (let i = 0; i < components.length; i++) {
      const comp = components[i] ?? {};
      const label = nonEmptyString(comp.name) ? comp.name : `components[${i}]`;
      const missing = [];

      const hasProducer =
        nonEmptyString(comp.supplier?.name) ||
        nonEmptyString(comp.manufacturer?.name) ||
        nonEmptyString(comp.publisher) ||
        nonEmptyString(comp.author);
      if (!hasProducer) missing.push('Component Producer');

      if (!nonEmptyString(comp.purl) && !nonEmptyString(comp.cpe)) {
        missing.push('Unique Identifier (pURL/CPE)');
      }

      const hasHash =
        Array.isArray(comp.hashes) &&
        comp.hashes.some((h) => h && nonEmptyString(h.alg) && nonEmptyString(h.content));
      if (!hasHash) missing.push('Cryptographic Hash + Algorithm');

      const hasLicense =
        Array.isArray(comp.licenses) &&
        comp.licenses.some(
          (l) =>
            l &&
            (nonEmptyString(l.expression) ||
              nonEmptyString(l.license?.id) ||
              nonEmptyString(l.license?.name)),
        );
      if (!hasLicense) missing.push('SPDX License');

      if (missing.length > 0) {
        pushCisaElementFinding(
          findings,
          sbomRel,
          `CycloneDX component "${label}" missing July 2026 CISA Minimum Element(s): ${missing.join(', ')}.`,
          `Populate ${missing.join(', ')} on component "${label}" (explicit "unknown" is allowed where provenance is unavailable).`,
        );
      }
    }
  }

  if (!hasCycloneDxEuvdVex(doc)) {
    findings.push(
      createFinding({
        ruleId: 'compliance/cra-sbom-euvd-vex',
        severity: 'error',
        message: 'CycloneDX SBOM is missing EUVD / VEX monitoring or advisory metadata.',
        file: sbomRel,
        line: 1,
        remediation:
          'Add EUVD/VEX tracking in metadata.properties, externalReferences, or vulnerabilities[].analysis.',
      }),
    );
  }
}

function hasSpdxGenerationContext(doc, creationInfo) {
  if (nonEmptyString(creationInfo.generationContext)) return true;
  if (/generation.?context|build|source|post-build|analyzed|runtime/i.test(String(creationInfo.comment ?? ''))) {
    return true;
  }
  if (
    Array.isArray(doc.annotations) &&
    doc.annotations.some((a) => a && /generation.?context/i.test(String(a.comment ?? '')))
  ) {
    return true;
  }
  return false;
}

function hasSpdxEuvdVex(doc, creationInfo, packages) {
  if (/euvd|vex/i.test(String(creationInfo.comment ?? ''))) return true;
  if (
    Array.isArray(doc.externalDocumentRefs) &&
    doc.externalDocumentRefs.some(
      (r) => r && /euvd|vex/i.test(`${r.externalDocumentId ?? ''} ${r.spdxDocument ?? ''}`),
    )
  ) {
    return true;
  }
  if (
    Array.isArray(doc.annotations) &&
    doc.annotations.some((a) => a && /euvd|vex/i.test(String(a.comment ?? '')))
  ) {
    return true;
  }
  for (const pkg of packages) {
    if (
      Array.isArray(pkg?.externalRefs) &&
      pkg.externalRefs.some(
        (r) =>
          r &&
          (r.referenceCategory === 'SECURITY' ||
            /euvd|vex/i.test(`${r.referenceType ?? ''} ${r.referenceLocator ?? ''}`)),
      )
    ) {
      return true;
    }
  }
  return false;
}

function validateSpdxSbom(doc, sbomRel, findings) {
  if (!/^SPDX-\d+\.\d+/i.test(doc.spdxVersion)) {
    pushCisaElementFinding(
      findings,
      sbomRel,
      'SPDX SBOM missing July 2026 CISA Minimum Element: Format Name/Version (spdxVersion).',
      'Set "spdxVersion" (e.g., "SPDX-2.3") on the SPDX document.',
    );
  }

  const creationInfo = doc.creationInfo ?? {};
  const hasCreators =
    Array.isArray(creationInfo.creators) &&
    creationInfo.creators.some((c) => nonEmptyString(c));
  if (!hasCreators) {
    pushCisaElementFinding(
      findings,
      sbomRel,
      'SPDX SBOM missing July 2026 CISA Minimum Element: SBOM Author (creationInfo.creators).',
      'Populate creationInfo.creators with at least one non-empty creator string.',
    );
  }

  if (!hasSpdxGenerationContext(doc, creationInfo)) {
    pushCisaElementFinding(
      findings,
      sbomRel,
      'SPDX SBOM missing July 2026 CISA Minimum Element: Generation Context.',
      'Populate creationInfo.generationContext or a generation-context annotation/comment.',
    );
  }

  const packages = Array.isArray(doc.packages) ? doc.packages : [];
  if (packages.length === 0) {
    pushCisaElementFinding(
      findings,
      sbomRel,
      'SPDX SBOM contains no packages to verify July 2026 CISA Minimum Elements.',
      'Include at least one package with supplier/originator, pURL/CPE externalRef, checksum, and SPDX license.',
    );
  } else {
    for (let i = 0; i < packages.length; i++) {
      const pkg = packages[i] ?? {};
      const label = nonEmptyString(pkg.name) ? pkg.name : `packages[${i}]`;
      const missing = [];

      if (!nonEmptyString(pkg.supplier) && !nonEmptyString(pkg.originator)) {
        missing.push('Component Producer (supplier/originator)');
      }

      const hasUniqueId =
        Array.isArray(pkg.externalRefs) &&
        pkg.externalRefs.some(
          (r) =>
            r &&
            ['purl', 'cpe23Type', 'cpe22Type'].includes(r.referenceType) &&
            nonEmptyString(r.referenceLocator),
        );
      if (!hasUniqueId) missing.push('Unique Identifier (pURL/CPE)');

      const hasChecksum =
        Array.isArray(pkg.checksums) &&
        pkg.checksums.some((c) => c && nonEmptyString(c.algorithm) && nonEmptyString(c.checksumValue));
      if (!hasChecksum) missing.push('Cryptographic Hash + Algorithm');

      if (!nonEmptyString(pkg.licenseConcluded) && !nonEmptyString(pkg.licenseDeclared)) {
        missing.push('SPDX License');
      }

      if (missing.length > 0) {
        pushCisaElementFinding(
          findings,
          sbomRel,
          `SPDX package "${label}" missing July 2026 CISA Minimum Element(s): ${missing.join(', ')}.`,
          `Populate ${missing.join(', ')} on package "${label}" (explicit "unknown" or "NOASSERTION" allowed).`,
        );
      }
    }
  }

  if (!hasSpdxEuvdVex(doc, creationInfo, packages)) {
    findings.push(
      createFinding({
        ruleId: 'compliance/cra-sbom-euvd-vex',
        severity: 'error',
        message: 'SPDX SBOM is missing EUVD / VEX monitoring or advisory metadata.',
        file: sbomRel,
        line: 1,
        remediation:
          'Add EUVD/VEX metadata in annotations, externalDocumentRefs, security externalRefs, or creationInfo.comment.',
      }),
    );
  }
}

function validateCraSbom(cwd, config, findings) {
  const sbomPath = config?.rules?.sbomPath ?? config?.rules?.compliance?.sbomPath ?? null;
  if (!nonEmptyString(sbomPath)) {
    return;
  }

  const sbomRel = toPosixPath(sbomPath.trim());
  const containedSbom = resolveContainedPath(cwd, sbomRel);
  if (!containedSbom) {
    findings.push(
      createFinding({
        ruleId: 'compliance/cra-sbom-invalid',
        severity: 'error',
        message: `Configured CRA SBOM path "${sbomRel}" escapes repository root.`,
        file: sbomRel,
        line: 1,
        remediation: 'Keep rules.sbomPath within the repository root.',
      }),
    );
    return;
  }

  const raw = readContainedTextFile(cwd, sbomRel);
  if (raw === null) {
    findings.push(
      createFinding({
        ruleId: 'compliance/cra-sbom-missing',
        severity: 'error',
        message: `Configured CRA SBOM file "${sbomRel}" does not exist.`,
        file: sbomRel,
        line: 1,
        remediation: `Generate a CycloneDX or SPDX JSON SBOM at "${sbomRel}" or update rules.sbomPath.`,
      }),
    );
    return;
  }

  let doc;
  try {
    doc = JSON.parse(raw);
  } catch (err) {
    findings.push(
      createFinding({
        ruleId: 'compliance/cra-sbom-invalid',
        severity: 'error',
        message: `Malformed JSON in SBOM "${sbomRel}": ${err.message}`,
        file: sbomRel,
        line: 1,
        remediation: `Ensure "${sbomRel}" is valid CycloneDX or SPDX JSON.`,
      }),
    );
    return;
  }

  if (doc === null || typeof doc !== 'object' || Array.isArray(doc)) {
    findings.push(
      createFinding({
        ruleId: 'compliance/cra-sbom-invalid',
        severity: 'error',
        message: `SBOM "${sbomRel}" must be a JSON object.`,
        file: sbomRel,
        line: 1,
        remediation: 'Provide a valid CycloneDX or SPDX JSON object.',
      }),
    );
    return;
  }

  if (doc.bomFormat === 'CycloneDX') {
    validateCycloneDxSbom(doc, sbomRel, findings);
    return;
  }

  if (typeof doc.spdxVersion === 'string') {
    validateSpdxSbom(doc, sbomRel, findings);
    return;
  }

  findings.push(
    createFinding({
      ruleId: 'compliance/cra-sbom-format',
      severity: 'error',
      message: `Unrecognized SBOM format in "${sbomRel}". Expected CycloneDX (bomFormat: "CycloneDX") or SPDX (spdxVersion).`,
      file: sbomRel,
      line: 1,
      remediation: 'Export the SBOM in CycloneDX (ECMA-424) or SPDX (ISO/IEC 5962) JSON format.',
    }),
  );
}

function runCraPack({ cwd, config, nowUtc }) {
  const findings = [];
  validateCraScope(cwd, findings);
  validateCraReporting(cwd, findings);
  validateCraThreatModel(cwd, config, nowUtc, findings);
  validateCraAnnexVii(cwd, findings);
  validateCraSbom(cwd, config, findings);
  return findings;
}

function validateSoc2PrTemplate(cwd, findings) {
  let prPath = null;
  let raw = null;
  for (const candidate of SOC2_PR_TEMPLATE_CANDIDATES) {
    const content = readContainedTextFile(cwd, candidate);
    if (content !== null) {
      prPath = candidate;
      raw = content;
      break;
    }
  }

  if (raw === null) {
    findings.push(
      createFinding({
        ruleId: 'compliance/soc2-pr-template-missing',
        severity: 'error',
        message: 'Missing .github/PULL_REQUEST_TEMPLATE.md required by SOC 2 CC8 change management.',
        file: '.github/PULL_REQUEST_TEMPLATE.md',
        line: 1,
        remediation:
          'Add .github/PULL_REQUEST_TEMPLATE.md from templates/compliance/PULL_REQUEST_TEMPLATE.md.',
      }),
    );
    return;
  }

  const missingFields = [];
  if (!/change\s+ticket|\bticket\b|\bjira\b|\blinear\b|tracking\s+issue|issue\s*(?:#|id|link|url)/i.test(raw)) {
    missingFields.push('linked change ticket');
  }
  if (!/(?:risk|security|privacy)\s+impact|impact\s+assessment|security\s+assessment/i.test(raw)) {
    missingFields.push('risk/security impact assessment');
  }
  if (!/rollback/i.test(raw)) {
    missingFields.push('rollback plan');
  }

  if (missingFields.length > 0) {
    findings.push(
      createFinding({
        ruleId: 'compliance/soc2-pr-template-incomplete',
        severity: 'error',
        message: `"${prPath}" is missing required SOC 2 CC8 field(s): ${missingFields.join(', ')}.`,
        file: prPath,
        line: 1,
        remediation:
          'Require linked change ticket, risk/security impact assessment, and rollback plan sections.',
      }),
    );
  }
}

function validateSoc2Codeowners(cwd, isIgnored, findings) {
  const codeownersRel = '.github/CODEOWNERS';
  const raw = readContainedTextFile(cwd, codeownersRel);
  if (raw === null) {
    findings.push(
      createFinding({
        ruleId: 'compliance/soc2-codeowners-missing',
        severity: 'error',
        message: 'Missing .github/CODEOWNERS required by SOC 2 CC6/CC8 ownership controls.',
        file: codeownersRel,
        line: 1,
        remediation:
          'Create .github/CODEOWNERS with ADR-0003 governance locks and valid owner handles.',
      }),
    );
    return;
  }

  const codeownersFindings = checkCodeowners({ cwd, isIgnored: () => false });
  const lockFailures = codeownersFindings.filter((f) => CODEOWNERS_LOCK_RULES.has(f.ruleId));
  if (lockFailures.length > 0) {
    findings.push(
      createFinding({
        ruleId: 'compliance/soc2-codeowners-locks',
        severity: 'error',
        message: `.github/CODEOWNERS fails SOC 2 CC6/CC8 governance locks: ${lockFailures.map((f) => f.message).join(' ')}`,
        file: codeownersRel,
        line: 1,
        remediation:
          'Ensure .github/CODEOWNERS enforces all ADR-0003 last-match locks with valid owners.',
      }),
    );
  }
}

function validateSoc2Runbooks(cwd, config, nowUtc, isIgnored, findings) {
  const runbooks = collectFilesInDir(cwd, 'docs/runbooks', isIgnored).filter((f) =>
    f.endsWith('.md'),
  );
  if (runbooks.length === 0) {
    findings.push(
      createFinding({
        ruleId: 'compliance/soc2-runbooks-missing',
        severity: 'error',
        message: 'Missing operational/IR/DR runbooks under docs/runbooks/ required by SOC 2 CC7.',
        file: 'docs/runbooks',
        line: 1,
        remediation: 'Add at least one drill-tested operational runbook under docs/runbooks/.',
      }),
    );
    return;
  }

  const globalCadence = config?.rules?.runbookDrillCadenceDays;
  for (const relFile of runbooks) {
    const raw = readContainedTextFile(cwd, relFile);
    if (raw === null) continue;
    const parsed = parseFrontmatter(raw);
    const data = parsed.data ?? {};
    const testedUtc = parseIsoDateUtc(data.last_tested);
    const hasAlertIds =
      Array.isArray(data.alert_ids) &&
      data.alert_ids.length > 0 &&
      data.alert_ids.every((id) => typeof id === 'string' && id.trim().length > 0);
    const missingSections = findMissingRunbookSections(parsed.body ?? raw);
    const runbookProblems = [];

    if (!parsed.hasFrontmatter || parsed.error) {
      runbookProblems.push('valid YAML frontmatter');
    } else {
      if (data.record_type !== 'runbook') runbookProblems.push('record_type: runbook');
      if (data.audience !== 'internal') runbookProblems.push('audience: internal');
      if (typeof data.owner !== 'string' || !data.owner.trim()) runbookProblems.push('non-empty owner');
      if (!testedUtc) runbookProblems.push('valid YYYY-MM-DD last_tested');
      if (!hasAlertIds) runbookProblems.push('non-empty alert_ids');
    }
    if (missingSections.length > 0) {
      runbookProblems.push(`required section(s): ${missingSections.join(', ')}`);
    }

    if (runbookProblems.length > 0) {
      findings.push(
        createFinding({
          ruleId: 'compliance/soc2-runbook-invalid',
          severity: 'error',
          message: `Runbook "${relFile}" violates ADR-0003 runbook invariants (${runbookProblems.join(', ')}).`,
          file: relFile,
          line: parsed.keyLines?.last_tested ?? 1,
          remediation: 'Fix runbook frontmatter and required sections to satisfy ADR-0003 and SOC 2 CC7 drill tracking.',
        }),
      );
      if (!testedUtc) continue;
    }

    const cadenceDays =
      Number.isInteger(data.review_cadence_days) && data.review_cadence_days > 0
        ? data.review_cadence_days
        : Number.isInteger(globalCadence) && globalCadence > 0
          ? globalCadence
          : 90;

    const ageDays = Math.floor((nowUtc.getTime() - testedUtc.getTime()) / MS_PER_DAY);
    if (ageDays < 0) {
      findings.push(
        createFinding({
          ruleId: 'compliance/soc2-runbook-invalid',
          severity: 'error',
          message: `Runbook "${relFile}" has a future last_tested date (${data.last_tested}).`,
          file: relFile,
          line: parsed.keyLines?.last_tested ?? 1,
          remediation: 'Set "last_tested" to today or an earlier valid calendar date.',
        }),
      );
    } else if (ageDays > cadenceDays) {
      findings.push(
        createFinding({
          ruleId: 'compliance/soc2-runbook-drill-stale',
          severity: 'error',
          message: `Runbook "${relFile}" drill is stale (${ageDays} days since last_tested=${data.last_tested}; cadence ${cadenceDays} days).`,
          file: relFile,
          line: parsed.keyLines?.last_tested ?? 1,
          remediation: 'Execute the runbook drill and update "last_tested" in YAML frontmatter.',
        }),
      );
    }
  }
}

function validateSoc2ControlMap(cwd, findings) {
  const raw = readContainedTextFile(cwd, SOC2_CONTROL_MAP_PATH);
  if (raw === null) {
    findings.push(
      createFinding({
        ruleId: 'compliance/soc2-control-map-missing',
        severity: 'error',
        message: `Missing SOC 2 control mapping "${SOC2_CONTROL_MAP_PATH}".`,
        file: SOC2_CONTROL_MAP_PATH,
        line: 1,
        remediation: `Scaffold "${SOC2_CONTROL_MAP_PATH}" from templates/compliance/soc2-control-map.md.`,
      }),
    );
    return;
  }

  const parsed = parseFrontmatter(raw);
  if (!parsed.hasFrontmatter || parsed.error || !parsed.data || parsed.data.audience !== 'internal') {
    findings.push(
      createFinding({
        ruleId: 'compliance/soc2-control-map-invalid',
        severity: 'error',
        message: `"${SOC2_CONTROL_MAP_PATH}" must have valid YAML frontmatter with "audience: internal".`,
        file: SOC2_CONTROL_MAP_PATH,
        line: parsed.keyLines?.audience ?? 1,
        remediation: 'Add valid YAML frontmatter declaring "record_type: compliance" and "audience: internal".',
      }),
    );
  }

  const body = parsed.body ?? raw;
  const hasCc6 = /\bCC6\b/.test(body);
  const hasCc7 = /\bCC7\b/.test(body);
  const hasCc8 = /\bCC8\b/.test(body);
  const hasEvidence = /(?:\.github\/|docs\/|CODEOWNERS|PULL_REQUEST_TEMPLATE|workflows\/|runbooks\/)/.test(body);

  if (!hasCc6 || !hasCc7 || !hasCc8 || !hasEvidence) {
    findings.push(
      createFinding({
        ruleId: 'compliance/soc2-control-map-incomplete',
        severity: 'error',
        message: `"${SOC2_CONTROL_MAP_PATH}" must map CC6, CC7, and CC8 controls to concrete repository/CI evidence pointers.`,
        file: SOC2_CONTROL_MAP_PATH,
        line: 1,
        remediation: 'Include CC6, CC7, and CC8 rows with repository or CI evidence paths.',
      }),
    );
  }
}

function runSoc2Pack({ cwd, config, nowUtc, isIgnored }) {
  const findings = [];
  validateSoc2PrTemplate(cwd, findings);
  validateSoc2Codeowners(cwd, isIgnored, findings);
  validateSoc2Runbooks(cwd, config, nowUtc, isIgnored, findings);
  validateSoc2ControlMap(cwd, findings);
  return findings;
}

function hasNonEmptyFile(cwd, relPaths) {
  for (const rel of relPaths) {
    const raw = readContainedTextFile(cwd, rel);
    if (raw !== null && raw.trim().length > 0) {
      return rel;
    }
  }
  return null;
}

function hasAnyWorkflow(cwd) {
  for (const dirRel of ['.github/workflows', '.forgejo/workflows']) {
    const absDir = resolveContainedPath(cwd, dirRel);
    if (!absDir || !fs.existsSync(absDir) || !fs.statSync(absDir).isDirectory()) continue;
    const entries = fs.readdirSync(absDir, { withFileTypes: true });
    if (entries.some((e) => e.isFile() && /\.ya?ml$/i.test(e.name))) {
      return true;
    }
  }
  return false;
}

function runOspsPack({ cwd, config, options = {} }) {
  const findings = [];
  const tier = config?.tier ?? 1;
  const { inherited, lockError, lockRel } = loadOrgInheritedFiles(cwd, config);
  if (lockError && options?.['changed-only']) {
    findings.push(
      createFinding({
        ruleId: 'matrix/invalid-org-health-lock',
        severity: 'error',
        message: lockError,
        file: lockRel,
        line: 1,
        remediation: 'Fix or remove the malformed org-health lock JSON file.',
      }),
    );
  }

  if (!inherited.has('SECURITY.md')) {
    const secRaw = readContainedTextFile(cwd, 'SECURITY.md');
    if (secRaw === null || secRaw.trim().length === 0) {
      findings.push(
        createFinding({
          ruleId: 'compliance/osps-security-policy',
          severity: 'error',
          message: 'OSPS Baseline requires a non-empty SECURITY.md vulnerability reporting policy.',
          file: 'SECURITY.md',
          line: 1,
          remediation: 'Add SECURITY.md with private vulnerability reporting instructions.',
        }),
      );
    }
  }

  if (!hasNonEmptyFile(cwd, ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'COPYING'])) {
    findings.push(
      createFinding({
        ruleId: 'compliance/osps-license',
        severity: 'error',
        message: 'OSPS Baseline requires a root LICENSE file.',
        file: 'LICENSE',
        line: 1,
        remediation: 'Add a full OSI-approved LICENSE file at the repository root.',
      }),
    );
  }

  const missingGov = [];
  if (!hasNonEmptyFile(cwd, ['README.md'])) missingGov.push('README.md');
  if (!inherited.has('CONTRIBUTING.md') && !hasNonEmptyFile(cwd, ['CONTRIBUTING.md'])) {
    missingGov.push('CONTRIBUTING.md');
  }
  if (!hasNonEmptyFile(cwd, ['CHANGELOG.md'])) missingGov.push('CHANGELOG.md');
  if (missingGov.length > 0) {
    findings.push(
      createFinding({
        ruleId: 'compliance/osps-governance-docs',
        severity: 'error',
        message: `OSPS Baseline missing required documentation: ${missingGov.join(', ')}.`,
        file: missingGov[0],
        line: 1,
        remediation: `Add ${missingGov.join(', ')} (or declare org-inherited files via rules.orgHealth.inherited).`,
      }),
    );
  }

  if (!hasAnyWorkflow(cwd)) {
    findings.push(
      createFinding({
        ruleId: 'compliance/osps-ci-hygiene',
        severity: 'error',
        message: 'OSPS Baseline requires automated CI workflows under .github/workflows/ or .forgejo/workflows/.',
        file: '.github/workflows',
        line: 1,
        remediation: 'Add a SHA-pinned least-privilege CI workflow under .github/workflows/.',
      }),
    );
  }

  const hasDepUpdates = hasNonEmptyFile(cwd, [
    '.github/dependabot.yml',
    '.github/dependabot.yaml',
    'renovate.json',
    '.github/renovate.json',
  ]);
  if (!hasDepUpdates) {
    findings.push(
      createFinding({
        ruleId: 'compliance/osps-dependency-updates',
        severity: tier >= 2 ? 'error' : 'warning',
        message: 'OSPS Baseline recommends automated dependency updates (.github/dependabot.yml or renovate.json).',
        file: '.github/dependabot.yml',
        line: 1,
        remediation: 'Add .github/dependabot.yml (including weekly github-actions updates) or renovate.json.',
      }),
    );
  }

  return findings;
}

/** Validate opt-in EU CRA, SOC 2 Type II, and OpenSSF OSPS Baseline compliance packs. */
export function checkCompliance({ cwd, config, now, options = {}, isIgnored = () => false }) {
  const mode = config?.mode ?? 'oss';
  const packs = Array.isArray(config?.compliance) ? config.compliance : [];

  if (PUBLIC_PLANE_MODES.has(mode)) {
    const findings = checkPublicPlaneIsolation({ cwd, mode, packs, isIgnored });
    if (packs.includes('osps')) {
      findings.push(...runOspsPack({ cwd, config, options }));
    }
    return findings;
  }

  if (packs.length === 0) {
    return [];
  }

  const nowUtc = resolveNowUtc(now);
  const findings = [];

  if (packs.includes('cra')) {
    findings.push(...runCraPack({ cwd, config, nowUtc }));
  }
  if (packs.includes('soc2')) {
    findings.push(...runSoc2Pack({ cwd, config, nowUtc, isIgnored }));
  }
  if (packs.includes('osps')) {
    findings.push(...runOspsPack({ cwd, config, options }));
  }

  return findings;
}
