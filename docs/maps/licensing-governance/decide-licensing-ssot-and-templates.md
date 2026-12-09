# Decision Ticket: Decide Canonical Licensing Knowledge SSoT, Multi-Artifact Decision Matrix & Curated License Templates

- **Type:** `grill` (HITL)
- **Status:** Decided (2026-12-09)
- **Readiness:** Ready
- **Output Target:** `references/licensing*`, `templates/licenses/`, and updated `templates/root/` starters

## Context

`kaira-doc` maintains a single plugin-root Source of Truth (`references/`, `templates/`) consumed by both `doc-guard` (`src/profiles.mjs`) and `scripts/export-skills.mjs` (`SHARED_REF_RX` + `MARKDOWN_LINK_RX`). Meanwhile, [Software Licensing Deep Research](../../research/2026-software-licensing-synthesis.md) spans 30 scenarios across code, SaaS/open-core, source-available, documentation, databases, fonts, hardware, and AI models (`OSAID 1.0`, `OpenMDW-1.1`), plus copyright/DCO/CLA/relicensing rules and curated license/attribution/contribution texts.

## Contrasting Shapes to Resolve (Stage 3 Dual-Shape)

1. **Shape 1 (Single Hybrid YAML-Frontmatter + Progressive Markdown `references/licensing.md` SSoT):**
   - Mirrors `references/lang-*.md`: structured YAML frontmatter holds the canonical SPDX 3.29 license catalog (`id`, `osi`, `category`, `deprecated_aliases`, `requires_notice`, `code_suitable`), while the concise Markdown body holds the 8-question decision tree, compatibility rules, and 30-scenario matrix.
   - *Trade-off:* Single file for `doc-guard` and skills to read with zero cross-file drift (`GLOSSARY.md` §3), but risks exceeding progressive-disclosure context targets if all 30 scenarios, multi-artifact rules, and DCO/CLA templates live in one large file.

2. **Shape 2 (Modular `references/licensing/` Suite Separating Machine Metadata from Progressive Prose):**
   - Stores machine-parsed SPDX 3.29 taxonomy/fingerprints in one small canonical asset (`references/licensing/catalog.md` or `references/licensing.md` frontmatter) and splits heavy scenario/artifact guidance (`decision-framework.md`, `multi-artifact-matrix.md`, `dco-cla-and-relicensing.md`) for on-demand skill loading via `MARKDOWN_LINK_RX` bundling.
   - *Trade-off:* Keeps per-run skill token footprint tight and preserves single-source catalog parity with `doc-guard`, while requiring clean relative-link discipline across `references/licensing/` for `scripts/export-skills.mjs`.

## Key Questions to Lock

1. **SSoT Schema & Bundler Compatibility:**
   - Exact frontmatter/data schema shared between `src/checks/license.mjs` and skills, respecting `scripts/export-skills.mjs` `SHARED_REF_RX` (`[A-Za-z0-9_./-]+`) and `MARKDOWN_LINK_RX` relative-link resolution.
2. **Curated `templates/licenses/` Inventory:**
   - Which full unmodified license texts (`MIT`, `MIT-0`, `0BSD`, `Apache-2.0`, `MPL-2.0`, `GPL-3.0-or-later`, `AGPL-3.0-only`, `LGPL-3.0-or-later`, `EUPL-1.2`, `BSD-2-Clause`, `BSD-3-Clause`, `FSL-1.1-ALv2`, `FSL-1.1-MIT`, `BUSL-1.1`, `Elastic-2.0`, `CC-BY-4.0`, `CC-BY-SA-4.0`, `CC0-1.0`, `OFL-1.1`, `OpenMDW-1.1`, `CERN-OHL-P-2.0`, etc.) and companion templates (`NOTICE`, `LICENSE-COMMERCIAL`, DCO/CLA blocks in `templates/root/CONTRIBUTING.md`, `README.md` license section) ship locally vs. parameterized templates.
3. **Multi-Artifact Repository Layout & `REUSE.toml` Awareness:**
   - Canonical conventions when one repository mixes code (`src/`), docs (`docs/`), datasets (`data/`), fonts (`fonts/`), hardware (`hardware/`), or AI weights (`models/`), including optional read-only `REUSE.toml` guidance without duplicating `reuse lint` or `kaira-audit`.

## Prerequisites

- [Stage 1 Reframe Gate & Scope Locks](reframe-gate.md)
- [Survey: `doc-guard` & Multi-Client Bundler Seams](survey-doc-guard-license-seams.md)
- [Survey: SPDX 3.29 Taxonomy, 7-Language Manifests & Deterministic Traps](survey-spdx-and-artifact-traps.md)

## Resolution

Locked in [ADR-0006: Deterministic License Governance Check Engine](../../adr/0006-license-governance-engine.md) and [Horizon Map: Purpose-Driven Software & Multi-Artifact Licensing Governance](../licensing-governance.md):

- **Canonical SSoT Architecture (Shape 2):** Modular `references/licensing/` suite separating machine-parsed metadata from progressive Markdown guides:
  - `references/licensing/catalog.json` — single machine-parsed SSoT loaded by `src/checks/license.mjs` via native `JSON.parse` (zero deps; avoids extending flat-only `src/parsers/frontmatter.mjs`). Schema: `spdxListVersion: "3.29.0"`, `deprecatedGnuIds`, `highRiskIds`, and `licenses` entries containing `{ id, name, osi, category, deprecatedAliases, requiresNotice, codeSuitable, highRisk, fingerprints, placeholders, templateFile, spdxUrl }`.
  - `references/licensing/decision-framework.md` — 8-question decision tree, 30-scenario selection matrix, compatibility rules, and mandatory non-legal-counsel disclaimer.
  - `references/licensing/multi-artifact-matrix.md` — code vs. docs/data/fonts/hardware/AI (`OSAID 1.0`, `OpenMDW-1.1`) conventions, subtree layouts, and `REUSE.toml` guidance.
  - `references/licensing/dco-cla-and-relicensing.md` — copyright ownership, DCO vs. CLA, `open-core` `ee/LICENSE` boundaries, and pre-relicensing checklist.
  - Bundler compatibility (`scripts/export-skills.mjs`): `SKILL.md` references `../../references/licensing/...` within `SHARED_REF_RX` (`[A-Za-z0-9_./-]+`, no trailing dots); `.md` guides link siblings and templates using standard relative Markdown links (`./...`, `../../templates/licenses/...`) resolved by `MARKDOWN_LINK_RX`.
- **Curated `templates/licenses/` Inventory & Companions (Core Curated Set, `.txt` naming):**
  - **11 OSI code texts:** `MIT.txt`, `MIT-0.txt`, `0BSD.txt`, `Apache-2.0.txt`, `BSD-2-Clause.txt`, `BSD-3-Clause.txt`, `MPL-2.0.txt`, `LGPL-3.0-or-later.txt`, `GPL-3.0-or-later.txt`, `AGPL-3.0-only.txt`, `EUPL-1.2.txt`.
  - **4 source-available / fair-source texts:** `BUSL-1.1.txt`, `FSL-1.1-ALv2.txt`, `FSL-1.1-MIT.txt`, `Elastic-2.0.txt`.
  - **5 multi-artifact texts:** `CC-BY-4.0.txt`, `CC-BY-SA-4.0.txt`, `CC0-1.0.txt`, `OFL-1.1.txt`, `OpenMDW-1.1.txt`.
  - **2 companion templates:** `templates/licenses/NOTICE.txt` (`Apache-2.0`), `templates/licenses/LICENSE-COMMERCIAL.txt` (`open-core` `ee/LICENSE` header).
  - **2 updated root starters:** `templates/root/CONTRIBUTING.md` (selectable DCO vs. CLA blocks) and `templates/root/README.md` (explicit `## License` section with mode-honesty note).
  - **Naming & placeholder parity:** `.txt` extensions prevent GitHub/scanners from mistaking bundled templates for repo licenses; verbatim unmodified SPDX/official texts for OSI/CC/OFL/OpenMDW (standard `[yyyy] [fullname]` where official) and explicit `<LICENSOR>`, `<LICENSED_WORK>`, `<ADDITIONAL_USE_GRANT>`, `<CHANGE_DATE>`, `<CHANGE_LICENSE>`, `<PERMITTED_PURPOSE>` placeholders for `BUSL-1.1` / `FSL-1.1-*` / `LICENSE-COMMERCIAL` aligned 1:1 with `doc-guard`'s `license/unpopulated-placeholder` check. Niche licenses stay in `catalog.json` with canonical `spdxUrl`.
- **Multi-Artifact Layout, `rules.license.multiArtifactPaths` & Read-Only `REUSE.toml` Precedence:**
  - `rules.license.multiArtifactPaths` in `.doc-guard.json` is an optional flat map of directory prefixes to SPDX 3.29 expressions (e.g., `{ "docs/": "CC-BY-4.0", "models/": "OpenMDW-1.1", "fonts/": "OFL-1.1" }`).
  - Each configured prefix is validated against the SPDX 3.29 parser and artifact-suitability rules (allowing `CC-*`, `OFL-1.1`, `OpenMDW-1.1` on non-code subtrees while keeping `CC-*` blocked on code manifests) and satisfied by either `<prefix>/LICENSE*` (`LICENSE`, `LICENSE.md`, `LICENSE.txt`) OR a matching root `REUSE.toml` `[[annotations]]` entry.
  - When root `REUSE.toml` exists, `doc-guard` performs read-only structural validation (`version = 1`, `[[annotations]]` entries have `path` and a valid `SPDX-License-Identifier` parsed by the SPDX 3.29 parser) without crawling per-source-file SPDX headers (delegated to `reuse lint` / `kaira-audit`).
- **ADR Scope:** No new ADR required; [ADR-0006](../../adr/0006-license-governance-engine.md) updated inline to finalize `rules.license.multiArtifactPaths` and read-only `REUSE.toml` validation.
