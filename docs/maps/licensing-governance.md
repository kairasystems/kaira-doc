# Horizon Map: Purpose-Driven Software & Multi-Artifact Licensing Governance

## Destination
Integrate the 2025–2026 software and multi-artifact licensing deep research into `kaira-doc` so projects and documentation select purpose-matched licenses via a user-invoked `license-advisor` skill, curated SSoT references/templates, and deterministic `doc-guard` verification without duplicating `kaira-audit` SCA/SPDX forensics.

## Notes
- **Canonical Vocabulary & Constraints:** [GLOSSARY.md](../../GLOSSARY.md) | [CONSTRAINTS.md](../../CONSTRAINTS.md) | [docs/adr/README.md](../adr/README.md)
- **Research Foundations:** [2026-software-licensing-synthesis.md](../research/2026-software-licensing-synthesis.md) | [2026-documentation-engineering-synthesis.md](../research/2026-documentation-engineering-synthesis.md)
- **Standing Constraints:** 100% English repo artifacts, BOM-free UTF-8 + LF line endings, zero runtime npm dependencies, `agentskills.io` + `agy plugin validate --strict` clean, mandatory non-legal-counsel disclaimer, and explicit human confirmation for every license choice.

## Decided
- [Stage 1 Reframe Gate & Scope Locks](licensing-governance/reframe-gate.md): Locked Shape B (hybrid purpose-driven selection workflow + deterministic `doc-guard` repo/manifest/mode verification), 7th user-invoked `license-advisor` skill (`0` standing tokens) + cross-skill wiring, full 30-scenario multi-artifact scope, and 7 verified licensing domain terms.
- [Survey: `doc-guard` & Multi-Client Bundler Seams](licensing-governance/survey-doc-guard-license-seams.md): Mapped `src/checks/matrix.mjs` (`LICENSE` presence-only), `src/config.mjs` (7-key `validateConfig` whitelist), `doc-guard adr supersede` immutability rules, `scripts/export-skills.mjs` asset bundling caveats, and `test/export-and-skills.test.mjs` 6-skill assertions.
- [Survey: SPDX 3.29 Taxonomy, 7-Language Manifests & Deterministic Traps](licensing-governance/survey-spdx-and-artifact-traps.md): Locked deterministic `doc-guard` vs. `kaira-audit` vs. counsel boundaries, SPDX 3.29 operators/deprecated-IDs/collisions (`BSL-1.0` vs. `BUSL-1.1`), 7-language manifest license fields, and 10 verifiable repository licensing traps.
- [Decide Deterministic `doc-guard` License Check Surface, Mode × License Matrix & Manifest Parsers](licensing-governance/decide-doc-guard-license-engine.md): Locked Shape 1 (inference-first + `rules.license.*` keeping 7-key `.doc-guard.json` and 4-subcommand `ADR-0001` intact), balanced fail-closed `license/*` rules, zero-dep SPDX 3.29 parser + 6 root manifests + Go root `LICENSE` in `repoChecks`, [ADR-0006](../adr/0006-license-governance-engine.md), and `GLOSSARY.md` §11–§14.
- [Decide Canonical Licensing Knowledge SSoT, Multi-Artifact Decision Matrix & Curated License Templates](licensing-governance/decide-licensing-ssot-and-templates.md): Locked Shape 2 modular `references/licensing/` (`catalog.json` + 3 progressive `.md` guides), Core Curated Set (20 `.txt` license texts + `NOTICE.txt`/`LICENSE-COMMERCIAL.txt` + updated `CONTRIBUTING.md`/`README.md`), and `rules.license.multiArtifactPaths` with read-only `REUSE.toml` precedence.
- [Decide `license-advisor` Skill Contract, `ADR-0002` 7-Skill Supersession & Existing Skill Wiring](licensing-governance/decide-license-advisor-and-skill-wiring.md): Locked Shape 1 (8-question wizard + `adr-architect` handoff) for `skills/license-advisor/SKILL.md`, minimal 1–2 line pointer wiring across all 6 existing skills, [ADR-0007](../adr/0007-seven-skill-topology-and-licensing.md) superseding `ADR-0002`, and `plugin.json`/`test/export-and-skills.test.mjs` 7-skill updates.

## Frontier (Open Decision Tickets)
- _None — all decisions locked; ready for Stage 4 execution._

## Fog (Not Yet Specifiable)
- _None._

## Stage 4: Vertical TDD Slices

1. **Slice 1: Canonical `catalog.json` SSoT, SPDX 3.29 Parser & Core `checkLicense` Hygiene**
   - **Goal & Files:** Establish the machine-parsed SPDX 3.29 catalog, zero-dependency SPDX expression parser, `rules.license.*` config validation, core `license/*` hygiene checks (`bare-or-empty`, `unpopulated-placeholder`, `non-osi-in-oss`, `readme-open-source-mismatch`, `bsl-busl-collision`, `deprecated-spdx-id`, `invalid-spdx-expression`, `high-risk-advisory`), `COPYING` in `LICENSE_VARIANTS`, and `repoChecks` wiring (`references/licensing/catalog.json`, `src/parsers/spdx.mjs`, `src/checks/license.mjs`, `src/checks/matrix.mjs`, `src/config.mjs`, `src/commands/check.mjs`, `test/license-check.test.mjs`).
   - **Acceptance Criteria:** `parseSpdxExpression` handles `OR`/`AND`/`WITH`/parentheses/`LicenseRef-*`/`DocumentRef-*`, rejects malformed syntax, and flags deprecated bare GNU IDs; `checkLicense` enforces all core `license/*` rules per `ADR-0006` while keeping `mode: "commercial"` missing-`LICENSE` clean and preserving the 7-key `.doc-guard.json` schema.
   - **Verify:** `node --test test/license-check.test.mjs`, `node ./bin/doc-guard.mjs check`, `floor-guard.mjs`.

2. **Slice 2: 7-Language Root Manifest Parity, `NOTICE`, `open-core` Boundary & Read-Only `REUSE.toml` Multi-Artifact Checks**
   - **Goal & Files:** Add zero-dependency root manifest parsers across `package.json`, `Cargo.toml`, `pyproject.toml`, root `*.csproj`/`Directory.Build.props`, `pom.xml`, and `vcpkg.json` (Go via root `LICENSE*`), plus `Apache-2.0` `NOTICE` attribution, `open-core` `ee/LICENSE` + DCO/CLA signal checks, `CC-*` code-manifest blocking, and `rules.license.multiArtifactPaths` with read-only `REUSE.toml` validation (`src/parsers/manifests.mjs`, `src/checks/license.mjs`, `test/license-manifests.test.mjs`).
   - **Acceptance Criteria:** Detects `license/manifest-mismatch`, `license/cc-on-code-manifest`, `license/missing-notice` (escalating to `error` when `rules.license.requireNotice === true`), and `license/open-core-boundary` (`warning` at Tier 1, `error` at Tier 2+); validates `rules.license.multiArtifactPaths` against `<prefix>/LICENSE*` or root `REUSE.toml` (`version = 1` + `[[annotations]]` `path` and `SPDX-License-Identifier`) without crawling per-file source headers.
   - **Verify:** `node --test test/license-manifests.test.mjs`, `floor-guard.mjs`.
   - **Integration Checkpoint 1:** Run `npm test`, `node ./bin/doc-guard.mjs check`, and `floor-guard.mjs`; all suites and dogfooded checks pass with `0` errors.

3. **Slice 3: Curated `templates/licenses/` Inventory, Progressive `references/licensing/*.md` Guides & Updated Root Starters**
   - **Goal & Files:** Author the 3 progressive licensing guides, populate the 22 curated `.txt` license/companion templates, and update root `CONTRIBUTING.md` (selectable DCO vs. CLA blocks) and `README.md` (`## License` mode-honesty note) (`references/licensing/{decision-framework,multi-artifact-matrix,dco-cla-and-relicensing}.md`, `templates/licenses/*.txt` [20 verbatim/placeholder license texts + `NOTICE.txt` + `LICENSE-COMMERCIAL.txt`], `templates/root/{CONTRIBUTING,README}.md`, `test/export-and-skills.test.mjs`).
   - **Acceptance Criteria:** All 22 `templates/licenses/*.txt` files and `references/licensing/*.md` guides are BOM-free UTF-8 with LF endings, clean relative links, placeholder parity with `catalog.json` and `license/unpopulated-placeholder`, and verified in `EXPECTED_TEMPLATES` inside `test/export-and-skills.test.mjs`.
   - **Verify:** `node --test test/export-and-skills.test.mjs`, `node ./bin/doc-guard.mjs check`, `floor-guard.mjs`.

4. **Slice 4: `license-advisor` 7th Skill, 6-Skill Pointer Wiring, `plugin.json` & Multi-Client Export Parity**
   - **Goal & Files:** Author `skills/license-advisor/SKILL.md` (Shape 1: 8-question wizard, mandatory disclaimer, human confirmation gate, `adr-architect` + `kaira-audit` handoffs, `disable-model-invocation: true`), add minimal 1–2 line pointer wiring to all 6 existing `skills/*/SKILL.md` files, add `license-advisor` to `plugin.json` `suggestedPrompts`, and update 7-skill assertions/bundler tests (`skills/license-advisor/SKILL.md`, `skills/{repo-bootstrapper,diataxis-doc-writer,adr-architect,docs-drift-auditor,release-changelog-curator,repo-security-hardener}/SKILL.md`, `plugin.json`, `scripts/export-skills.mjs` if needed, `test/export-and-skills.test.mjs`).
   - **Acceptance Criteria:** All 7 skills pass `agentskills.io` frontmatter, budget (`<=200` ambient tokens, `0` `rules/*.md`), link, and encoding checks; `scripts/export-skills.mjs` exports 7 self-contained, symlink-free skill bundles across `.agents/skills/`, `.claude/skills/`, `.gemini/skills/`, and `.github/skills/` with `references/licensing/` and `templates/licenses/` resolved cleanly.
   - **Verify:** `node --test test/export-and-skills.test.mjs`, `agy plugin validate --strict --json .`, `floor-guard.mjs`.
   - **Integration Checkpoint 2:** Run `npm test`, `node ./bin/doc-guard.mjs check`, `node ./scripts/export-skills.mjs --check` (or full export smoke check), `agy plugin validate --strict --json .`, and `floor-guard.mjs` with `0` errors.

## Out of Scope
- **Transitive dependency-graph SCA and lockfile license crawling** — delegated to sibling `kaira-audit` (`osv-scanner`) and CI tools (`dependency-review-action`, `cargo-deny`, `syft`).
- **Per-source-file SPDX header crawling and PII forensics** — delegated to sibling `kaira-audit` (`hygiene-compliance`) and `reuse lint`.
- **Formal legal counsel or autonomous license selection / relicensing** — engineering frameworks and deterministic hygiene only; human decision-owners (and IP counsel where material) always confirm.
- **Modifying external sibling repositories** (`kaira-kit`, `kaira-audit`, `archify`) — `kaira-doc` stays self-contained with explicit handoffs.
