# ADR-0006: Deterministic License Governance Check Engine

- **Status:** Accepted
- **Date:** 2026-12-09 · **Deciders:** Repository Owner (HITL Frontier Grill) · **Supersedes:** None

## Context & Decision Drivers

- `src/checks/matrix.mjs` currently verifies only file existence for `LICENSE` (`LICENSE`, `LICENSE.md`, `LICENSE.txt`) in `oss` and `open-core` modes, ignoring license text completeness, placeholders, `mode` alignment, `README.md` honesty, `NOTICE` attribution, `ee/LICENSE` / CLA signals, and 7-language manifest parity.
- `src/config.mjs` `validateConfig` enforces a strict 7-key top-level whitelist (`mode`, `tier`, `languages`, `compliance`, `require`, `rules`, `bannedTerms`), stripping unrecognized top-level keys from `.doc-guard.json`.
- [ADR-0001](0001-doc-guard-cli-architecture.md) locks `doc-guard` to 4 subcommands (`check`, `init`, `adr`, `doctor`) and prohibits duplicating deep AST/SAST, SCA/OSV dependency crawling, Git-history forensics, or general per-file SPDX/PII crawling inside `doc-guard` (owned by sibling `kaira-audit`).

## Considered Options

### 1. Config & Detection Architecture
- **Shape 1 (Selected): Inference-First from Root `LICENSE*` + Root Manifests with Optional `rules.license.*` Overrides** — infers declared license(s) directly from root `LICENSE*` and root ecosystem manifests while storing optional policy overrides under `rules.license.*` in `.doc-guard.json`. Preserves the 7-key top-level schema, avoids config-to-`LICENSE` drift, and keeps `doc-guard init` mode/tier/language-only.
- **Shape 2 (Rejected): Explicit Top-Level `license` & `artifacts` Schema Written by `doc-guard init --license`** — expands `DEFAULT_CONFIG` and `validateConfig` with top-level `license` and `artifacts` keys. Rejected because it alters `.doc-guard.json`'s schema and creates config-to-`LICENSE` drift risk whenever one is edited without the other.

### 2. Rule Severity Posture
- **Option A (Selected): Balanced Fail-Closed** — emits `error` for high-confidence structural/honesty defects (`bare-or-empty`, `unpopulated-placeholder`, `non-osi-in-oss`, `readme-open-source-mismatch`, `bsl-busl-collision`, `cc-on-code-manifest`, `manifest-mismatch`, `deprecated-spdx-id`, `invalid-spdx-expression`) and graduates attribution/tier-sensitive checks (`missing-notice` configurable to `error`, `open-core-boundary` `warning` at Tier 1 and `error` at Tier 2+, `high-risk-advisory` `warning`).
- **Option B (Rejected): Strict All-Errors** — enforces `Apache-2.0` `NOTICE` and `open-core` `ee/LICENSE` + DCO/CLA as `error` across all tiers including Tier 1 solo MVPs.
- **Option C (Rejected): Advisory-First** — emits most `license/*` findings as `warning`, weakening deterministic CI enforcement.

### 3. Manifest Parser Scope & Placement
- **Option A (Selected): Root-Level 6 Manifests + Go Root `LICENSE` in `repoChecks`** — parses root ecosystem manifests plus `COPYING` in `repoChecks` (full-repo and `--base <ref>`, skipped under `--changed-only`).
- **Option B (Rejected): Extended Parsers + Workspace Sub-Manifests** — adds `conanfile.py`, `meson.build`, and monorepo sub-package crawling (`packages/*`, `crates/*`), introducing brittle Python/Meson parsing and monorepo false-positive drift.
- **Option C (Rejected): Minimal 3 Manifests** — parses only `package.json`, `Cargo.toml`, and `pyproject.toml`, leaving C#, Java, and C++ (`vcpkg.json`) unchecked.

## Decision

1. **Config & Detection Architecture (Shape 1):**
   - Preserve [ADR-0001](0001-doc-guard-cli-architecture.md)'s 4 subcommands (`check`, `init`, `adr`, `doctor`) and `.doc-guard.json`'s 7-key top-level schema. `doc-guard init` remains mode/tier/language-only with no `--license` flag.
   - Support optional policy overrides under `rules.license.*` (validated in `src/config.mjs` `validateConfig`):
     - `allowNonOsiInOss` (boolean, default `false`)
     - `requireNotice` (boolean, default `false`)
     - `manifestParity` (boolean, default `true`)
     - `expected` (optional non-empty SPDX 3.29 expression string override)
     - `multiArtifactPaths` (optional flat map of directory prefixes to SPDX 3.29 expressions, e.g., `{ "docs/": "CC-BY-4.0", "models/": "OpenMDW-1.1", "fonts/": "OFL-1.1" }`, satisfied by `<prefix>/LICENSE*` or a matching root `REUSE.toml` `[[annotations]]` entry; when root `REUSE.toml` exists, `doc-guard` validates `version = 1` and `[[annotations]]` `path` + valid `SPDX-License-Identifier` read-only without per-file header crawling)
2. **Exact `license/*` Rule IDs & Balanced Fail-Closed Severities (`src/checks/license.mjs`):**
   - `license/bare-or-empty` (`error`): root `LICENSE*` is empty or contains only a bare SPDX ID/name without full license text.
   - `license/unpopulated-placeholder` (`error`): root `LICENSE*` contains unfilled placeholders (`[yyyy]`, `[fullname]`, `<COPYRIGHT HOLDER>`, `<year>`, `<name of author>`, unfilled `BUSL-1.1` parameters such as `Licensor`/`Licensed Work`/`Additional Use Grant`/`Change Date`/`Change License`, or unfilled `FSL-1.1-*` `Permitted Purpose`).
   - `license/non-osi-in-oss` (`error`, suppressed only if `rules.license.allowNonOsiInOss === true`): `mode: "oss"` paired with any non-OSI license (`BUSL-1.1`, `FSL-1.1-*`, `Elastic-2.0`, `SSPL-1.0`, `SUL-1.0`, `PolyForm-*`, ethical-source, or proprietary).
   - `license/readme-open-source-mismatch` (`error`): `README.md` claims `"open source"` / `"open-source"` while the detected root license is non-OSI.
   - `license/bsl-busl-collision` (`error`): conflicting `BSL-1.0` (Boost OSI-permissive) vs. `BUSL-1.1` (Business Source non-OSI) identifiers or text signals.
   - `license/cc-on-code-manifest` (`error`): `CC-*` or `CC0-1.0` declared on a software code manifest.
   - `license/manifest-mismatch` (`error`, toggleable via `rules.license.manifestParity`): root manifest SPDX expression disagrees with root `LICENSE*` (or `rules.license.expected`).
   - `license/deprecated-spdx-id` (`error`): deprecated bare GNU IDs (`GPL-2.0`, `GPL-3.0`, `LGPL-2.1`, `LGPL-3.0`, `AGPL-3.0`) without `-only` / `-or-later`.
   - `license/invalid-spdx-expression` (`error`): syntactically invalid SPDX 3.29 expression in a manifest or `rules.license.expected`.
   - `license/missing-notice` (`warning`; `error` when `rules.license.requireNotice === true`): `Apache-2.0` detected without a non-empty root `NOTICE`.
   - `license/open-core-boundary` (`warning` at Tier 1; `error` at Tier 2+): in `mode: "open-core"`, missing `ee/LICENSE` distinct from OSI core `LICENSE`, or missing DCO (`Signed-off-by` / `git commit -s`) / CLA signal in `CONTRIBUTING.md`.
   - `license/high-risk-advisory` (`warning`): high-risk licenses or combinations (`BSD-4-Clause`, `JSON`, pre-3.0 `OpenSSL`, `RPL-1.5`, `Apache-2.0 AND GPL-2.0-only`, or `AND`-vs-`OR` heuristic hint).
   - In `mode: "commercial"`, a missing root `LICENSE` never produces a finding, while hygiene checks still run on any `LICENSE*` or manifest files that are present.
3. **SPDX 3.29 Expression Parser & Taxonomy:**
   - Implement a zero-dependency recursive-descent SPDX 3.29.0 expression parser supporting `OR`, `AND`, `WITH`, parentheses, and `LicenseRef-*` / `DocumentRef-*`.
   - Maintain a canonical classification table distinguishing OSI-approved licenses, non-OSI source-available/fair-source/ethical-source licenses, and content/data/font/hardware/AI licenses, plus deprecated bare GNU ID detection and `BSL-1.0` vs. `BUSL-1.1` guardrails.
4. **7-Language Root Manifest Parsers & `repoChecks` Placement:**
   - Extend `LICENSE_VARIANTS` in `src/checks/matrix.mjs` to `['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'COPYING']`.
   - Parse root-level manifests with zero runtime dependencies:
     - `package.json` (`"license"`)
     - `Cargo.toml` (`[package]` `license` / `license-file`)
     - `pyproject.toml` (PEP 639 `[project]` `license-expression` + `license-files`, and legacy `[project]` `license`)
     - Root `*.csproj` / `Directory.Build.props` (`<PackageLicenseExpression>` / `<PackageLicenseFile>`)
     - `pom.xml` (`<licenses><license><name>`)
     - `vcpkg.json` (`"license"`)
     - Go (`go.mod` / `go.work`): relies directly on root `LICENSE*`
   - Register `checkLicense` (`src/checks/license.mjs`) in `repoChecks` in `src/commands/check.mjs` so it runs in full-repo mode and under `--base <ref>`, and is skipped under `--changed-only`. Per-file SPDX header crawling and monorepo/workspace sub-manifest crawling remain out of scope for `doc-guard`.

## Consequences

- **Positive:** Closes the presence-only license blind spot across 7 ecosystems with zero runtime dependencies, preserves `.doc-guard.json` backward compatibility and `ADR-0001` subcommand discipline, and enforces mode honesty (`oss` vs. source-available) deterministically.
- **Negative:** Zero-dep TOML/XML manifest parsing and `LICENSE*` text fingerprinting require disciplined boundary tests to prevent false positives on custom/dual-license wording.
- **Follow-up actions:** Unblocks [Decide `license-advisor` Skill Contract, `ADR-0002` 7-Skill Supersession & Existing Skill Wiring](../maps/licensing-governance/decide-license-advisor-and-skill-wiring.md) once the SSoT ticket locks, and closes the `doc-guard init --license` fog item.

## Security, Privacy & Compliance Impact

- Prevents accidental "all-rights-reserved" exposure from bare/placeholder `LICENSE` files and catches `README.md` / `mode: "oss"` misrepresentation of source-available software.
- Enforces `Apache-2.0` `NOTICE` attribution hygiene, `open-core` `ee/LICENSE` + DCO/CLA contribution-authority signals, and EU CRA / enterprise readiness without duplicating `kaira-audit` SCA or PII scanning.

## References

- [GLOSSARY.md](../../GLOSSARY.md)
- [ADR-0001: Deterministic `doc-guard` CLI Architecture & Check Surface](0001-doc-guard-cli-architecture.md)
- [Decision Ticket: Decide Deterministic `doc-guard` License Check Surface, Mode × License Matrix & Manifest Parsers](../maps/licensing-governance/decide-doc-guard-license-engine.md)
- [Decision Ticket: Decide Canonical Licensing Knowledge SSoT, Multi-Artifact Decision Matrix & Curated License Templates](../maps/licensing-governance/decide-licensing-ssot-and-templates.md)
- [Survey: `doc-guard` & Multi-Client Bundler Seams](../maps/licensing-governance/survey-doc-guard-license-seams.md)
- [Survey: SPDX 3.29 Taxonomy, 7-Language Manifests & Deterministic Traps](../maps/licensing-governance/survey-spdx-and-artifact-traps.md)
