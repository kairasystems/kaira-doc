# Decision Ticket: Decide Deterministic `doc-guard` License Check Surface, Mode × License Matrix & Manifest Parsers

- **Type:** `grill` (HITL)
- **Status:** Decided (2026-12-09)
- **Readiness:** Ready
- **Output Target:** `docs/adr/0006-license-governance-engine.md`, `GLOSSARY.md` updates, and evaluation of [ADR-0001](../../adr/0001-doc-guard-cli-architecture.md)

## Context

`src/checks/matrix.mjs` currently verifies only file existence for `LICENSE` (`LICENSE`, `LICENSE.md`, `LICENSE.txt`) in `oss` and `open-core` modes and ignores license content, `mode` alignment, `README.md` honesty, `NOTICE` attribution, `ee/LICENSE` / CLA signals, and 7-language manifest parity. Meanwhile, `src/config.mjs` `validateConfig` strips unrecognized top-level keys from `.doc-guard.json` unless stored under `rules.*` or explicitly added to `DEFAULT_CONFIG`, and [ADR-0001](../../adr/0001-doc-guard-cli-architecture.md) locks `doc-guard` to 4 subcommands (`check`, `init`, `adr`, `doctor`) while keeping deep SCA/OSV and per-file SPDX/PII crawling in sibling `kaira-audit`.

## Contrasting Shapes to Resolve (Stage 3 Dual-Shape)

1. **Shape 1 (Inference-First from `LICENSE` + Ecosystem Manifests with Optional `rules.license` Overrides in `.doc-guard.json`):**
   - Infers declared license(s) directly from root `LICENSE*` + detected ecosystem manifests (`package.json`, `Cargo.toml`, `pyproject.toml`, `*.csproj`/`Directory.Build.props`, `pom.xml`, `vcpkg.json`) without changing `.doc-guard.json`'s 7-key top-level schema.
   - Optional policy overrides (`allowNonOsiInOss`, `requireNoticeForApache`, `manifestParity`, `multiArtifactPaths`) live under `rules.license.*` in `.doc-guard.json`.
   - *Trade-off:* Zero migration friction for existing `.doc-guard.json` files and zero extra prompts in `doc-guard init`, at the cost of heuristic license identification from `LICENSE` text when manifests lack a license field (e.g., Go).

2. **Shape 2 (Explicit Top-Level `license` & `artifacts` Config Schema Written by `doc-guard init`):**
   - Expands `DEFAULT_CONFIG` and `validateConfig` in `src/config.mjs` with explicit top-level `license` (SPDX expression or `"proprietary"`) and optional `artifacts` map (`docs`, `data`, `fonts`, `hardware`, `models`), surfaced via `doc-guard init` and `doc-guard doctor`.
   - *Trade-off:* Eliminates heuristic guessing for non-code/Go repositories, at the cost of altering `.doc-guard.json` schema and risking config-to-`LICENSE` drift if edited in only one place.

## Key Questions to Lock

1. **Exact `license/*` Rule IDs & Severities (`error` vs `warning`):**
   - Root `LICENSE` missing/bare-name/unpopulated-placeholder (`[yyyy]`, `<COPYRIGHT HOLDER>`, `BUSL-1.1` parameters, `FSL-1.1-*` Permitted Purpose).
   - `mode: "oss"` paired with non-OSI license (`BUSL-1.1`, `FSL-1.1-*`, `Elastic-2.0`, `SSPL-1.0`, `SUL-1.0`, `PolyForm-*`, ethical-source) and `README.md` `"open source"` honesty check (`templates/root/README.md` alignment).
   - `Apache-2.0` `NOTICE` check, `open-core` `ee/LICENSE` + `CONTRIBUTING.md` CLA/DCO signal, and `CC-*`/`CC0-1.0` on software code manifests.
2. **SPDX 3.29 Expression Parser & Collision Rules:**
   - Grammar for `OR`, `AND`, `WITH`, parentheses, deprecated bare IDs (`GPL-2.0`, `GPL-3.0`, `LGPL-2.1`, `LGPL-3.0`, `AGPL-3.0`), and `BSL-1.0` vs. `BUSL-1.1` guardrails.
3. **7-Language Manifest Parsers (Zero-Dependency ESM):**
   - Exact zero-dep parsing boundaries for `package.json`, `Cargo.toml`, `pyproject.toml` (PEP 621/639), `*.csproj`/`Directory.Build.props`, `pom.xml`, Go root `LICENSE`, and `vcpkg.json`/`conanfile.py`, plus execution placement in `fileChecks` vs `repoChecks` (`--base`, `--changed-only`).
4. **ADR & Glossary Scope:**
   - Whether `ADR-0001` remains intact (4 subcommands preserved) with a new `ADR-0006` for `src/checks/license.mjs`, and which verified licensing terms graduate into `GLOSSARY.md`.

## Prerequisites

- [Stage 1 Reframe Gate & Scope Locks](reframe-gate.md)
- [Survey: `doc-guard` & Multi-Client Bundler Seams](survey-doc-guard-license-seams.md)
- [Survey: SPDX 3.29 Taxonomy, 7-Language Manifests & Deterministic Traps](survey-spdx-and-artifact-traps.md)

## Resolution

Locked in [ADR-0006: Deterministic License Governance Check Engine](../../adr/0006-license-governance-engine.md) and [GLOSSARY.md](../../../GLOSSARY.md) (§11–§14):

- **Config & Detection Architecture (Shape 1):** Preserves [ADR-0001](../../adr/0001-doc-guard-cli-architecture.md)'s 4 subcommands and `.doc-guard.json`'s 7-key top-level schema (`doc-guard init` stays mode/tier/language-only without a `--license` flag). Infers declared licenses from root `LICENSE*` + root manifests, with optional `rules.license.*` overrides (`allowNonOsiInOss`, `requireNotice`, `manifestParity`, `expected`, `multiArtifactPaths`).
- **Balanced Fail-Closed `license/*` Rules:** Errors for `license/bare-or-empty`, `license/unpopulated-placeholder`, `license/non-osi-in-oss`, `license/readme-open-source-mismatch`, `license/bsl-busl-collision`, `license/cc-on-code-manifest`, `license/manifest-mismatch`, `license/deprecated-spdx-id`, and `license/invalid-spdx-expression`; warnings for `license/missing-notice` (configurable to `error` via `rules.license.requireNotice`), `license/open-core-boundary` (`warning` at Tier 1, `error` at Tier 2+), and `license/high-risk-advisory`. `mode: "commercial"` never flags a missing root `LICENSE`.
- **SPDX 3.29 Parser & 7-Language Root Manifest Scope:** Zero-dep recursive-descent SPDX 3.29 parser (`OR`, `AND`, `WITH`, parentheses, `LicenseRef-*`/`DocumentRef-*`), `COPYING` added to `LICENSE_VARIANTS`, and root manifest parsing across `package.json`, `Cargo.toml`, `pyproject.toml`, root `*.csproj`/`Directory.Build.props`, `pom.xml`, and `vcpkg.json` (Go via root `LICENSE*`) registered as `checkLicense` in `repoChecks` (full-repo and `--base <ref>`, skipped in `--changed-only`).
- **ADR & Glossary Scope:** `ADR-0001` remains intact; `ADR-0006` captures the engine contract, and `GLOSSARY.md` adds §11–§14 (*Three-Tier Openness Taxonomy*, *Obligation Trigger Boundary*, *Copyright Ownership & Relicensing Authority (DCO vs. CLA)*, and *SPDX Expression Algebra*).
