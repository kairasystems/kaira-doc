# ADR-0007: Seven-Skill Topology and Licensing

- **Status:** Accepted
- **Date:** 2026-12-09 · **Deciders:** Repository Owner (HITL Frontier Grill) · **Supersedes:** [ADR-0002](superseded/0002-skill-topology-and-packaging.md)

## Context & Decision Drivers

- [ADR-0002](superseded/0002-skill-topology-and-packaging.md) established 6 specialized skills (`2` model-invoked + `4` user-invoked) with `0` `rules/*.md` files, plugin-root Single Source of Truth (`references/`, `templates/`), and Windows-safe multi-client bundling via `scripts/export-skills.mjs`.
- Purpose-driven software and multi-artifact licensing governance ([ADR-0006](0006-license-governance-engine.md) and the modular `references/licensing/` + `templates/licenses/` SSoT) requires a dedicated interactive advisory workflow (`license-advisor`) and consistent cross-skill boundary pointers without duplicating normative licensing prose or bloating always-on context.
- Standing `kaira-doc` constraints still hold: preserve the `~200`-token ambient catalog budget (`disable-model-invocation: true` for high-impact workflows), ship `0` `rules/*.md` files, maintain `agentskills.io` + `agy plugin validate --strict` cleanliness, require a prominent non-legal-counsel disclaimer, and forbid autonomous license selection or relicensing without explicit human confirmation.

## Considered Options

### 1. `license-advisor` Workflow Shape
- **Shape 1 (Selected): Full 8-Question Purpose-Driven Wizard + Always-Offered `adr-architect` Licensing ADR Handoff** — walks every user through all 8 decision dimensions (artifact type, business model, cloud-competition shield, patent stance, community vs. reciprocity, relicensing/CLA authority, distribution form, and EU/CRA regulatory posture), ranks 2–3 options with trade-offs and traps from `references/licensing/decision-framework.md`, requires explicit human confirmation before writing `LICENSE`/`NOTICE`/manifest/`CONTRIBUTING.md`, always offers an `adr-architect` licensing ADR handoff, and verifies with `doc-guard check`.
- **Shape 2 (Rejected): Fast-Path 3-Question Router + Conditional Escalation** — uses a 3-question filter for Tier-1 projects and skips proposing a licensing ADR unless Tier 2+, `open-core`, or dual-licensed. Rejected because skipping the 8-question check risks silent traps (patent silence, cloud-competition exposure, DCO vs. CLA lock-in) and loses durable ADR decision provenance.

### 2. Existing Skill Wiring Depth
- **Option A (Selected): Minimal 1–2 Line Pointer Wiring Across All 6 Existing Skills** — adds concise, zero-duplication handoffs and boundary pointers to `license-advisor` and `references/licensing/` across all 6 existing skills while keeping each `SKILL.md` around 40–50 lines.
- **Option B (Rejected): Bootstrap & Audit Only** — wires `repo-bootstrapper` and `docs-drift-auditor` while leaving `diataxis-doc-writer`, `adr-architect`, `release-changelog-curator`, and `repo-security-hardener` unaware of code-vs-docs/AI license boundaries, CLA relicensing impacts, `NOTICE` checks, and SBOM/CRA license metadata.
- **Option C (Rejected): Inline Licensing Checklists per Skill** — duplicates 30-scenario rules across `skills/*/SKILL.md`, violating `GLOSSARY.md` §3 (*One Canonical Source Per Fact*).

## Decision

1. **7 Specialized Skills & Hybrid Invocation Budget (2 Model-Invoked + 5 User-Invoked, `0` `rules/*.md`):**

| Skill (`SKILL.md`) | Invocation Mode | Background Cost | Primary Scope & Guardrail Boundary |
|---|---|---|---|
| `diataxis-doc-writer` | Model-invoked | ~100 tok | Write/refactor product docs (`docs/` only) with page-level Diátaxis purity; honors code-vs-docs license boundaries and avoids `"open source"` mislabeling. |
| `docs-drift-auditor` | Model-invoked | ~100 tok | Read-only PR/branch doc-drift and `doc-guard` `license/*` audit; hands transitive SCA and per-file SPDX crawling to `kaira-audit scan --profile deep`. |
| `repo-bootstrapper` | User-invoked (`disable-model-invocation: true`) | 0 tok | Mode- & tier-gated repo scaffolding; delegates `LICENSE` + DCO/CLA selection to `license-advisor` instead of ad-hoc prompts. |
| `adr-architect` | User-invoked (`disable-model-invocation: true`) | 0 tok | Author or supersede ADRs in `docs/adr/` + `docs/adr/superseded/` via `doc-guard adr`; captures licensing/CLA/relicensing impact when distribution or ecosystem choices change. |
| `release-changelog-curator` | User-invoked (`disable-model-invocation: true`) | 0 tok | Draft `CHANGELOG.md` and mode-aware release notes; verifies `NOTICE`/license updates on release prep alongside `open-core` `[OSS]` / `[Enterprise]` edition honesty. |
| `repo-security-hardener` | User-invoked (`disable-model-invocation: true`) | 0 tok | Audit Actions SHAs, CODEOWNERS, AI safety, and CRA/SOC 2 readiness including SBOM/CRA license metadata and `dependency-review-action` / `cargo-deny` CI templates. |
| `license-advisor` | User-invoked (`disable-model-invocation: true`) | 0 tok | 8-question purpose-driven software & multi-artifact license advisor; confirms with human, emits curated templates/manifests, offers `adr-architect` ADR handoff, verifies via `doc-guard check`. |

2. **`license-advisor` Contract, Guardrails & Handoffs (`skills/license-advisor/SKILL.md`, Shape 1):**
   - **Positive Triggers:** Selecting a license for a new or existing software, documentation, dataset, font, hardware, or AI-weight repository; evaluating DCO vs. CLA or `open-core` `ee/LICENSE` boundaries; authoring a licensing decision rationale; or resolving `doc-guard` `license/*` findings.
   - **Negative Boundaries & Guardrails:**
     - Display a prominent **Engineering-Only / Non-Legal-Counsel Disclaimer** on every run.
     - **Never** select a license autonomously or write `LICENSE`, `NOTICE`, `CONTRIBUTING.md`, or manifest license fields without explicit human confirmation.
     - **Never** recommend or execute relicensing without verifying 100% copyright-holder / CLA assignment coverage (and flagging permanently forkable prior OSI releases per `GLOSSARY.md` §13).
     - **Never** duplicate transitive dependency SCA, lockfile crawling, or per-source-file SPDX header crawling (`kaira-audit` / `reuse lint` ownership).
     - Hand off generic repo scaffolding to `repo-bootstrapper`, standalone ADR authoring to `adr-architect`, and security/CRA hardening to `repo-security-hardener`.
   - **Workflow:**
     1. Inspect repo baseline (`doc-guard check --format json`, `doc-guard doctor --format json`, root manifests, `LICENSE*`, `CONTRIBUTING.md`, `REUSE.toml`) and load `references/licensing/decision-framework.md`, `references/licensing/multi-artifact-matrix.md`, and `references/licensing/dco-cla-and-relicensing.md`.
     2. Walk the user through all **8 decision questions** (artifact type, business model, cloud-competition shield, patent grant stance, community vs. reciprocity, relicensing/CLA authority, distribution form, EU/CRA regulatory posture).
     3. Present **2–3 ranked license/multi-artifact options** from the 30-scenario matrix with explicit obligation triggers, trade-offs, compatibility traps (`BSL-1.0` vs. `BUSL-1.1`, `AND` vs. `OR`, `CC-*` on code), and DCO vs. CLA implications.
     4. Require **explicit human confirmation**, then write the selected curated texts from `templates/licenses/` (`.txt` templates copied to `LICENSE`, `NOTICE`, `ee/LICENSE`, or subtree `LICENSE*` with all placeholders populated), update root manifests / `CONTRIBUTING.md` / `README.md`, and optionally configure `rules.license.multiArtifactPaths`.
     5. Always offer an **`adr-architect` handoff** to record the licensing and DCO/CLA rationale durably in `docs/adr/`.
     6. Verify via `doc-guard check` (`0` `license/*` errors).
   - **Sibling Handoffs:** Recommend `kaira-audit scan --profile deep` for transitive dependency SCA and per-file SPDX/PII forensics, and hand off ADR persistence to `adr-architect`.

3. **Minimal Cross-Skill Pointer Wiring (Zero Duplication):**
   - `repo-bootstrapper`: delegate `LICENSE` + DCO/CLA selection to `license-advisor` rather than ad-hoc prompts.
   - `diataxis-doc-writer`: honor code-vs-docs license boundaries (`references/licensing/multi-artifact-matrix.md`) and forbid `"open source"` mislabeling on source-available or open-weights documentation.
   - `adr-architect`: include licensing/CLA/relicensing impact checks when recording distribution, ecosystem, or governance decisions.
   - `docs-drift-auditor`: surface `doc-guard` `license/*` findings and delegate transitive SCA/SPDX scanning to `kaira-audit scan --profile deep`.
   - `release-changelog-curator`: verify `NOTICE` and license metadata updates during release prep alongside `open-core` `[OSS]` / `[Enterprise]` edition honesty.
   - `repo-security-hardener`: include SBOM/CRA license metadata checks and `dependency-review-action` / `cargo-deny` CI templates while delegating deep SCA to `kaira-audit`.

4. **Plugin Metadata, Packaging & Test Contract:**
   - Preserve `ADR-0002` §2–§4 unchanged: `0` `rules/*.md` files, plugin-root SSoT (`references/`, `templates/`) + `scripts/export-skills.mjs` zero-dependency multi-client bundling, BOM-free UTF-8 + LF line endings, `"logo": "assets/logo.svg"`, and `agentskills.io` + `agy plugin validate --strict` frontmatter.
   - Update `plugin.json` `suggestedPrompts` to include a `license-advisor` workflow prompt.
   - Update `test/export-and-skills.test.mjs` (`USER_INVOKED_SKILLS` = 5, `ALL_SKILLS` = 7, `EXPECTED_TEMPLATES` including `templates/licenses/*.txt`, and bundler assertions verifying 7 self-contained skills across `.agents/skills/`, `.claude/skills/`, `.gemini/skills/`, and `.github/skills/`).

## Consequences

- **Positive:** Preserves the `~200`-token ambient catalog footprint and zero `rules/*.md` standing context while giving users a structured, trap-aware 8-question licensing advisor and consistent cross-skill guardrails across all 7 skills.
- **Negative:** Users must explicitly invoke `license-advisor` (`disable-model-invocation: true`); walking all 8 questions adds deliberate prompts on Tier-1 repos to prevent silent patent/cloud/DCO mistakes.
- **Follow-up actions:** Execute Stage 4 vertical TDD slices charted in [Horizon Map: Licensing Governance](../maps/licensing-governance.md), including archived-ADR link resolution in `src/checks/links.mjs` so immutable `Accepted`/`Superseded` ADRs referencing `ADR-0002` remain valid without mutating historical ADR bodies.

## Security, Privacy & Compliance Impact

- Keeping `license-advisor` user-invoked (`disable-model-invocation: true`) prevents unprompted AI edits to `LICENSE`, `NOTICE`, package manifests, or `CONTRIBUTING.md` DCO/CLA terms.
- Mandatory non-legal-counsel disclaimers, human confirmation gates, and copyright-control checks prevent unauthorized relicensing and `"open source"` misrepresentation under EU CRA / commercial compliance baselines.

## References

- [GLOSSARY.md](../../GLOSSARY.md)
- [ADR-0002: Skill Set Topology, Invocation Budget & Multi-Client Packaging (Superseded)](superseded/0002-skill-topology-and-packaging.md)
- [ADR-0006: Deterministic License Governance Check Engine](0006-license-governance-engine.md)
- [Decision Ticket: Decide `license-advisor` Skill Contract, `ADR-0002` 7-Skill Supersession & Existing Skill Wiring](../maps/licensing-governance/decide-license-advisor-and-skill-wiring.md)
