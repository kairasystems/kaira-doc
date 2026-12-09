# Decision Ticket: Decide `license-advisor` Skill Contract, `ADR-0002` 7-Skill Supersession & Existing Skill Wiring

- **Type:** `grill` (HITL)
- **Status:** Decided (2026-12-09)
- **Readiness:** Ready
- **Output Target:** `docs/adr/0007-seven-skill-topology-and-licensing.md` (via `doc-guard adr supersede 0002`), `skills/license-advisor/SKILL.md`, `plugin.json`, existing `skills/*/SKILL.md`, and `test/export-and-skills.test.mjs`

## Context

[ADR-0002](../../adr/superseded/0002-skill-topology-and-packaging.md) currently locks 6 specialized skills (`2` model-invoked + `4` user-invoked) and `test/export-and-skills.test.mjs` asserts that exact count and template list. Stage 1 locked adding a 7th user-invoked skill (`skills/license-advisor/SKILL.md`, `disable-model-invocation: true`, `0` background tokens) plus wiring licensing SSoT and boundary checks across the existing 6 skills.

## Contrasting Shapes to Resolve (Stage 3 Dual-Shape)

1. **Shape 1 (8-Question Purpose-Driven Wizard + Structured ADR Decision Capture in `license-advisor`):**
   - `license-advisor` walks the user through the 8 decision questions (artifact type, business model, cloud-competition shield, patents, community vs. reciprocity, relicensing/CLA authority, distribution form, regulation/EU/CRA), presents 2–3 ranked options with trade-offs and traps from the 30-scenario matrix, requires explicit human confirmation before writing `LICENSE`/`NOTICE`/manifest/`CONTRIBUTING.md`, offers an optional licensing ADR handoff to `adr-architect`, and verifies via `doc-guard check`.
   - *Trade-off:* Captures rationale ("why we chose this license and DCO/CLA") durably in ADRs, at the cost of a slightly longer multi-step interaction on simple Tier-1 libraries.

2. **Shape 2 (Fast-Path 30-Scenario Router + Template Emitter in `license-advisor`):**
   - Starts with a 3-question fast filter (artifact type, OSI-open vs. source-available/commercial, reciprocity/patent stance), maps directly to the 30-scenario table, emits curated templates and manifest updates on human confirmation, and runs `doc-guard check` without proposing an ADR unless the repo is Tier 2+ or `open-core`/dual-licensed.
   - *Trade-off:* Faster for Tier-1 projects while keeping full depth progressive for `open-core`, SaaS, and AI/multi-artifact setups.

## Key Questions to Lock

1. **`license-advisor` Contract, Guardrails & Handoffs:**
   - Exact positive/negative triggers (vs. `repo-bootstrapper`, `adr-architect`, and `repo-security-hardener`), mandatory non-legal-counsel disclaimer, strict prohibition on autonomous license selection or relicensing without copyright-control verification, and sibling handoff (`kaira-audit scan --profile deep` for dependency SCA and per-file SPDX hygiene).
2. **`ADR-0002` Supersession & `plugin.json` / Test Updates:**
   - Supersede `ADR-0002` cleanly via `doc-guard adr supersede 0002` locking the 7-skill (`2` model-invoked + `5` user-invoked, `0` `rules/*.md`) topology, update `plugin.json` `suggestedPrompts`, and update `test/export-and-skills.test.mjs` (`USER_INVOKED_SKILLS`, `EXPECTED_TEMPLATES`, bundle assertions).
3. **Minimal Cross-Skill Touchpoints (Zero Duplication):**
   - `repo-bootstrapper`: hand off / invoke `license-advisor` rationale for `LICENSE` + DCO/CLA selection instead of ad-hoc prompts.
   - `diataxis-doc-writer`: honor code-vs-docs license boundaries (`CC-BY-4.0`/`CC-BY-SA-4.0` vs. docs-as-code `MIT`/`Apache-2.0`) and avoid `"open source"` mislabeling on source-available/open-weights docs.
   - `adr-architect`: include licensing/CLA/relicensing impact awareness when recording ecosystem or distribution decisions.
   - `docs-drift-auditor`: surface `doc-guard` `license/*` findings and delegate transitive SCA/SPDX scanning to `kaira-audit`.
   - `release-changelog-curator`: enforce `open-core` `[OSS]` / `[Enterprise]` edition honesty and check `NOTICE`/license updates on release prep.
   - `repo-security-hardener`: integrate SBOM/CRA license metadata checks and `dependency-review-action` / `cargo-deny` CI templates.

## Prerequisites

- [Stage 1 Reframe Gate & Scope Locks](reframe-gate.md)
- [Decide Deterministic `doc-guard` License Check Surface, Mode × License Matrix & Manifest Parsers](decide-doc-guard-license-engine.md)
- [Decide Canonical Licensing Knowledge SSoT, Multi-Artifact Decision Matrix & Curated License Templates](decide-licensing-ssot-and-templates.md)

## Resolution

Locked in [ADR-0007: Seven-Skill Topology and Licensing](../../adr/0007-seven-skill-topology-and-licensing.md) and [Horizon Map: Purpose-Driven Software & Multi-Artifact Licensing Governance](../licensing-governance.md):

- **7-Skill Topology & `ADR-0002` Supersession:** Superseded [ADR-0002](../../adr/superseded/0002-skill-topology-and-packaging.md) with [ADR-0007](../../adr/0007-seven-skill-topology-and-licensing.md) (`Accepted`), locking `2` model-invoked (`diataxis-doc-writer`, `docs-drift-auditor`) + `5` user-invoked (`repo-bootstrapper`, `adr-architect`, `release-changelog-curator`, `repo-security-hardener`, `license-advisor` with `disable-model-invocation: true` and `0` standing tokens) and preserving `0` `rules/*.md` files.
- **`license-advisor` Contract (Shape 1 — Full 8-Question Purpose-Driven Wizard):** Walks all 8 decision questions against `references/licensing/{decision-framework,multi-artifact-matrix,dco-cla-and-relicensing}.md`, ranks 2–3 options with obligation triggers/traps, displays a mandatory non-legal-counsel disclaimer, forbids autonomous license selection or relicensing without 100% copyright-holder/CLA verification, requires explicit human confirmation before writing `LICENSE`/`NOTICE`/manifests/`CONTRIBUTING.md`, always offers an `adr-architect` licensing ADR handoff, hands off deep dependency SCA and per-file SPDX crawling to `kaira-audit scan --profile deep`, and verifies via `doc-guard check`.
- **Minimal Cross-Skill Pointer Wiring (All 6 Existing Skills, Zero Duplication):** Adds 1–2 line pointers across `repo-bootstrapper` (delegate `LICENSE` + DCO/CLA selection to `license-advisor`), `diataxis-doc-writer` (honor code-vs-docs license boundaries and prevent `"open source"` mislabeling), `adr-architect` (capture licensing/CLA/relicensing impact), `docs-drift-auditor` (surface `doc-guard` `license/*` findings and delegate SCA/SPDX to `kaira-audit`), `release-changelog-curator` (verify `NOTICE`/license updates alongside `[OSS]`/`[Enterprise]` honesty), and `repo-security-hardener` (integrate SBOM/CRA license metadata and `dependency-review-action`/`cargo-deny` CI templates).
- **`plugin.json` & Test Contract:** Adds a `license-advisor` prompt to `plugin.json` `suggestedPrompts` and updates `test/export-and-skills.test.mjs` (`USER_INVOKED_SKILLS` = 5, `ALL_SKILLS` = 7, `EXPECTED_TEMPLATES` including `templates/licenses/*.txt`, and 4-client bundle assertions for 7 skills).
