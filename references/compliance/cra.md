# EU Cyber Resilience Act (CRA) Engineering Compliance Pack

> **Disclaimer:** Engineering reference and checklist only — not formal legal, regulatory, or audit counsel. Consult qualified legal counsel and accredited conformity-assessment bodies for formal applicability and compliance determinations.

This reference defines the deterministic `doc-guard` compliance baseline (`--compliance cra`) for commercial products with digital elements and remote data processing solutions.

## 1. Enforcement Timeline (2026–2027)

- **11 September 2026:** CRA **Article 14** vulnerability and severe-incident reporting obligations are legally enforceable.
- **11 December 2027:** Full essential cybersecurity requirements and **Annex VII** technical documentation obligations apply.

## 2. Step 0 — Article 2 Scope Gate (`docs/compliance/cra-scope-and-conformity.md`)

Pure browser-only SaaS without distributed software is typically governed outside CRA (e.g., NIS2/DORA), whereas a SaaS backend **is** in CRA scope under **Article 2** when it operates as a remote data processing solution for a distributed product with digital elements (CLI, SDK, desktop/mobile app, browser extension, local agent, or self-hosted container). Article 24 defines a lighter regime for open-source software stewards.

Required deterministic invariants in `docs/compliance/cra-scope-and-conformity.md`:

- YAML frontmatter with `record_type: compliance`, non-empty `owner`, `last_reviewed`, and `audience: internal`.
- Explicit **Article 2** applicability determination (remote data processing / distributed-software boundary, in-scope vs. out-of-scope rationale).
- Explicit **product classification** (`Default`, `Important Class I`, `Important Class II`, or `Critical`).

## 3. Article 14 ENISA SRP Runbook (`docs/runbooks/cra-reporting.md`)

Actively exploited vulnerabilities and severe incidents must follow the ENISA Single Reporting Platform (SRP) escalation clock:

1. **<= 24 hours (Early Warning):** Initial facts (product, suspected malicious activity, affected Member States) submitted via ENISA SRP — do not wait for root cause.
2. **<= 72 hours (Vulnerability / Incident Notification):** Technical details, initial severity/impact assessment, mitigations taken, and user guidance.
3. **Final Report:** **<= 14 days** after corrective measure availability (for vulnerabilities) or **<= 1 month** after the 72-hour notification (for severe incidents).

Required deterministic invariants in `docs/runbooks/cra-reporting.md`:

- Satisfies `ADR-0003` runbook invariants: `record_type: runbook`, `audience: internal`, non-empty `owner`, calendar-valid `last_tested`, non-empty `alert_ids`, and the 5 standard runbook sections (`Symptoms`, `Triage`, `Mitigation`, `Rollback`, `Escalation`).
- Documents ENISA **Single Reporting Platform (SRP)** steps (MFA-protected EU Login primary + backup contacts, designated national CSIRT) and all three reporting windows (`24h`, `72h`, `14d` / `1 month`).

## 4. Threat Model (`docs/security/threat-model.md`)

- Must exist with `audience: internal` and a valid calendar `last_reviewed` date.
- Freshness defaults to a 90-day cadence (overridable via frontmatter `review_cadence_days` or `.doc-guard.json` `rules.threatModelCadenceDays`); stale threat models fail `doc-guard check --compliance cra`.

## 5. Annex VII Release Dossier & 10-Year WORM Retention (`docs/compliance/annex-vii-manifest.json`)

Every release dossier manifest must link the technical dossier and SBOM to immutable retention:

- `releaseCommitSha`: 40-character hexadecimal Git commit SHA.
- `sbomUri`: Valid URI or repository-relative path to the release SBOM (no placeholder tokens).
- `wormRetentionUri`: Immutable retention URI (`https://`, `s3://`, `gs://`, `az://`, `urn:`, `ipfs://`) backed by 10-year WORM storage.
- `retentionYears`: Number `>= 10`.
- `supportEndOfLifeDate`: Valid `YYYY-MM-DD` date matching published external support/security-update commitments.

## 6. July 2026 CISA SBOM Minimum Elements + EUVD/VEX

When `rules.sbomPath` is configured in `.doc-guard.json`, `doc-guard check --compliance cra` validates the CycloneDX (ECMA-424) or SPDX (ISO/IEC 5962) JSON artifact for:

1. **Format Name / Version:** `bomFormat: "CycloneDX"` + `specVersion`, or `spdxVersion` (`SPDX-<major>.<minor>`).
2. **SBOM Author:** CycloneDX `metadata.authors` / `metadata.supplier` / `metadata.manufacturer` / `metadata.tools`, or SPDX `creationInfo.creators`.
3. **Generation Context:** CycloneDX `metadata.lifecycles` (or generation-context property), or SPDX `creationInfo.generationContext` / generation-context `comment` or `annotations`.
4. **Component Producer:** Per-component `supplier` / `manufacturer` / `publisher` / `author` (CycloneDX) or `supplier` / `originator` (SPDX); explicit `unknown` / `NOASSERTION` is allowed when provenance is genuinely unavailable.
5. **Unique Component Identifier:** Per-component `purl` or `cpe` (`externalRefs` `purl` / `cpe23Type` / `cpe22Type` in SPDX).
6. **Cryptographic Hash + Algorithm:** Per-component `hashes` (`alg` + `content` in CycloneDX) or `checksums` (`algorithm` + `checksumValue` in SPDX).
7. **SPDX License:** Per-component `licenses` (`license.id` / `license.name` / `expression` in CycloneDX) or `licenseConcluded` / `licenseDeclared` in SPDX (`unknown` / `NOASSERTION` allowed).
8. **EUVD / VEX Tracking Metadata:** Explicit EUVD or VEX property, external reference, annotation, or vulnerability analysis state linking SBOM monitoring to the EU Vulnerability Database (EUVD) and VEX advisories.

## 7. Information Plane Isolation (`GLOSSARY.md` §10)

- The `cra` pack is strictly restricted to private `commercial` repositories (`mode: "commercial"`).
- `doc-guard check` rejects `--compliance cra` and rejects internal compliance artifacts (`docs/compliance/`, `docs/runbooks/cra-reporting.md`, `docs/security/threat-model.md`) on `oss` and `open-core` public planes.
