# Horizon Map: Kaira Doc (Deterministic Documentation, Governance & Compliance Suite)

## Destination
A production-grade `kaira-doc` hybrid suite—combining progressive-disclosure `agentskills.io` workflows, curated templates, and a zero-dependency Node.js (`>=20`) `doc-guard` CLI—that enforces tier- and mode-aware Docs-as-Code quality, archiving ADRs, 7-language executable docs, supply-chain hygiene, and opt-in EU CRA / SOC 2 Type II readiness while composing cleanly with `kaira-kit`, `kaira-audit`, and `archify`.

## Notes
- **Canonical Vocabulary & Synthesis:** [GLOSSARY.md](../../GLOSSARY.md) | [Master Synthesis Handbook (2025–2026)](../research/2026-documentation-engineering-synthesis.md)
- **Standing Constraints:** 100% English repository artifacts, BOM-free UTF-8 + LF line endings, zero hardcoded local user paths, `agentskills.io` + `agy plugin validate --strict` clean compatibility, zero duplication of `kaira-audit` SAST/forensics or `archify` HTML diagram rendering, and zero Tier-3 ceremony leaked onto Tier-1 repositories.

## Decided
- [Stage 1 Reframe Gate & Scope Locks](kaira-doc/reframe-gate.md): Locked Shape A (Antigravity plugin + 0-dep Node `>=20` `doc-guard` CLI + Master Playbook), Seamless Kaira Composition + `docs/adr/superseded/` archiving ADR lifecycle, Full Matrix (3 modes × Tiers 1–3 × 7 languages + opt-in EU CRA/SOC 2) via progressive disclosure, 100% English artifacts, and 7 verified domain terms.
- [Survey: Antigravity Strict Plugin Validator & Multi-Client Schema](kaira-doc/survey-plugin-and-skill-spec.md): Empirically verified `agy plugin validate --strict --json` rejects UTF-8 BOMs, requires `"logo"` for zero notes, accepts skill `references/`/`templates/`/`scripts/`, and validates cleanly when `version`/`tags` reside inside string-valued `metadata:`.
- [Survey: Sibling Ecosystem Seams (`kaira-kit`, `kaira-audit`, `archify`)](kaira-doc/survey-kaira-ecosystem-seams.md): Mapped `kaira-kit` `floor-guard.mjs` (`0|1|2` exit parity) and `grill-domain` ADR alignment, `kaira-audit`'s CLI/scanner ownership (avoiding SAST/forensics duplication), and `archify` / `archify-pr` visual diagram handoffs.
- [Decide Deterministic `doc-guard` CLI Architecture & Check Surface](kaira-doc/decide-doc-guard-cli-and-rule-engine.md): Locked Shape 1 (zero-dep built-in engine + optional adapter discovery with `--require`), self-contained doc/governance hygiene seam with `kaira-audit`, 4 subcommands (`check`, `init`, `adr`, `doctor`), `0|1|2` exits, `text|json|sarif`, `.doc-guard.json` + `.docguardignore`, and `--base <ref>` diff mode ([ADR-0001](../adr/0001-doc-guard-cli-architecture.md)).
- [Decide Skill Set Topology, Invocation Budget & Multi-Client Packaging](kaira-doc/decide-skill-topology-and-portability-adapters.md): Locked Shape 1 (6 specialized skills), hybrid invocation (2 model-invoked + 4 `disable-model-invocation: true`), zero always-on `rules/AGENTS.md`, plugin-root SSoT + `scripts/export-skills.mjs` multi-client packager, and strict `agentskills.io` + `agy --strict` frontmatter ([ADR-0002](../adr/superseded/0002-skill-topology-and-packaging.md)).
- [Decide Lifecycle Record Schemas, Archiving ADRs & Template Contracts](kaira-doc/decide-lifecycle-records-and-template-contracts.md): Locked Shape 1 tier-gated frontmatter (`diataxis` vs. `record_type`) + diff-scoped freshness ratchet, MADR header archiving ADRs (`docs/adr/superseded/` + `README.md`), `CODEOWNERS` + optional `areas.yaml` drift validation in `doc-guard check`, populated-only Diátaxis folders, alert-bound runbooks, and dual-audience changelogs ([ADR-0003](../adr/0003-lifecycle-records-and-template-contracts.md)).
- [Decide EU CRA / SOC 2 Packs, 7-Language Profiles & Sibling Seams](kaira-doc/decide-compliance-and-ecosystem-packs.md): Locked Shape 1 opt-in compliance packs (`cra`, `soc2`) with deterministic manifest/SBOM/PR-field/plane-isolation checks, Shape 1 hybrid YAML-frontmatter `references/lang-*.md` SSoT profiles, and Option A `doc-guard doctor` probing + advisory sibling handoffs ([ADR-0004](../adr/0004-compliance-packs-and-language-seams.md)).

## Frontier (Open Decision Tickets)
- *(Empty — all frontier decisions locked; graduated to Stage 4 Vertical Slices below.)*

## Fog (Not Yet Specifiable)
- *(Empty — all frontier decisions locked; graduated to Stage 4 Vertical Slices below.)*

## Stage 4: Vertical Implementation Slices

1. **Slice 1: Plugin Shell, `doc-guard` CLI Core (`init`, `doctor`, `check`) & `CONSTRAINTS.md`**
   - **Goal & Files:** Establish the Antigravity plugin shell, `CONSTRAINTS.md`, and zero-dependency `doc-guard` CLI entrypoint/config/exit-code spine (`package.json`, `plugin.json`, `assets/logo.svg`, `CONSTRAINTS.md`, `bin/doc-guard.mjs`, `src/{cli,config,findings}.mjs`, `src/commands/{init,doctor,check}.mjs`, `test/cli-core.test.mjs`).
   - **Acceptance Criteria:** `doc-guard init`, `doctor`, and `check` (`--format text|json|sarif`, `--base <ref>`, `--changed-only`) run cleanly on Node `>=20`, enforcing `0 | 1 | 2` exits and `CONSTRAINTS.md` boundaries; `agy plugin validate --strict --json .` passes with `0` errors and `0` warnings.
   - **Verify:** `node --test test/cli-core.test.mjs`, `agy plugin validate --strict --json .`, `floor-guard.mjs`.
2. **Slice 2: Frontmatter, Diátaxis Purity, Freshness Ratchet & Link/Anchor Checks**
   - **Goal & Files:** Implement lightweight YAML frontmatter parsing and Layer 2/3 verification (`src/parsers/frontmatter.mjs`, `src/checks/{frontmatter,freshness,links,matrix}.mjs`, `test/docs-checks.test.mjs`).
   - **Acceptance Criteria:** Enforces Tier × Mode artifact presence, exclusive `diataxis` vs. `record_type` discriminator, Tier 2+ metadata (`owner`, `last_reviewed`, `audience`), diff-scoped freshness warnings vs. blocking (`--base <ref>` / `--strict-freshness`), populated-only Diátaxis folder checks, and relative link/anchor resolution.
   - **Verify:** `node --test test/docs-checks.test.mjs`, `floor-guard.mjs`.
3. **Slice 3: Archiving ADR Engine (`doc-guard adr`) & Governance/Supply-Chain Hygiene**
   - **Goal & Files:** Implement MADR header parsing, deterministic ADR lifecycle commands, and governance/security checks (`src/parsers/{madr,areas-yaml}.mjs`, `src/commands/adr.mjs`, `src/checks/{adr,advisory,codeowners,workflows,leaks}.mjs`, `templates/scripts/compile-codeowners.mjs`, `test/adr-and-governance.test.mjs`).
   - **Acceptance Criteria:** `doc-guard adr <new|supersede|index>` maintains `docs/adr/README.md` and `docs/adr/superseded/` immutably; `check` verifies ADR archive integrity, `AGENTS.md`/`SKILL.md` budgets + Trojan-Source bidi-Unicode, `.github/CODEOWNERS` locks + `areas.yaml` parity, GitHub Actions 40-char SHAs/permissions/`pull_request_target`, and `bannedTerms` leaks.
   - **Verify:** `node --test test/adr-and-governance.test.mjs`, `floor-guard.mjs`.
   - **Integration Checkpoint 1:** Run full `node --test`, dogfood `node bin/doc-guard.mjs check` against `kaira-doc`, and run `agy plugin validate --strict --json .`.
4. **Slice 4: 7-Language SSoT Profiles (`references/lang-*.md`) & External Adapter Discovery**
   - **Goal & Files:** Author `references/detection.md` and all 7 hybrid-frontmatter language profiles (`references/lang-{typescript,python,rust,go,csharp,java,cpp}.md`), plus `src/profiles.mjs`, `src/adapters/runner.mjs`, and `test/profiles-and-adapters.test.mjs`.
   - **Acceptance Criteria:** `doc-guard init` auto-detects languages from `references/lang-*.md` `manifests`; `doctor` and `check` discover optional adapters (`markdownlint-cli2`, `vale`, `lychee`, `zizmor`, `actionlint`, `oasdiff`, native `doctest_cmd`) reporting `skipped` unless `--require <tool>` fails closed.
   - **Verify:** `node --test test/profiles-and-adapters.test.mjs`, `floor-guard.mjs`.
5. **Slice 5: Opt-In EU CRA & SOC 2 Type II Compliance Packs (`--compliance cra,soc2`)**
   - **Goal & Files:** Implement opt-in compliance validation, references, and disclaimer-bearing templates (`src/checks/compliance.mjs`, `references/compliance/{cra,soc2}.md`, `templates/compliance/*`, `test/compliance-packs.test.mjs`).
   - **Acceptance Criteria:** Default `compliance: []` adds zero Tier-1/OSS overhead; `cra` and `soc2` packs deterministically verify Art. 2 scope, Art. 14 ENISA SRP runbook, Annex VII manifest, July 2026 CISA SBOM Minimum Elements + EUVD/VEX metadata, SOC 2 PR/lock/drill checks, and strict plane isolation (`oss` / `open-core` rejection).
   - **Verify:** `node --test test/compliance-packs.test.mjs`, `floor-guard.mjs`.
6. **Slice 6: 6 Specialized Skills, Curated Templates & Multi-Client Export (`scripts/export-skills.mjs`)**
   - **Goal & Files:** Author the 6 `skills/*/SKILL.md` workflows (2 model-invoked, 4 `disable-model-invocation: true`), remaining curated templates (`templates/**/*`), and the zero-dep Windows-safe exporter (`scripts/export-skills.mjs`, `test/export-and-skills.test.mjs`).
   - **Acceptance Criteria:** All 6 skills satisfy `agentskills.io` + `agy --strict`, encode sibling handoffs (`kaira-audit`, `archify` / `archify-pr`, `floor-guard.mjs`), and export self-contained bundles to `.agents/skills/`, `.claude/skills/`, `.gemini/skills/`, and `.github/skills/`.
   - **Verify:** `node --test test/export-and-skills.test.mjs`, `agy plugin validate --strict --json .`, `floor-guard.mjs`.
   - **Integration Checkpoint 2:** Dogfood `kaira-doc`'s own `README.md`, `AGENTS.md`, `ARCHITECTURE.md`, `.github/workflows/ci.yml`, `.github/CODEOWNERS`, and `docs/adr/README.md`, then verify `node --test`, `node bin/doc-guard.mjs check`, `agy plugin validate --strict --json .`, and `floor-guard.mjs` all exit `0`.

## Out of Scope
- **Reimplementing AST/SAST, SCA, or Git-history secret forensics** — owned by sibling `kaira-audit`.
- **Reimplementing TDD workflows or code-level anti-cheating `floor-guard` rules** — owned by sibling `kaira-kit`.
- **Reimplementing interactive HTML/SVG/WebM architecture diagram renderers** — owned by `archify` / `archify-pr` (Git-native Mermaid remains the plain-text baseline).
- **Autonomous Git tagging, package registry publishing, or unconfirmed GitHub ruleset/security API mutations** — prohibited by guardrails; requires explicit human approval.
- **Providing formal legal counsel on EU CRA / GDPR / SOC 2 applicability** — engineering templates and checklists only.
