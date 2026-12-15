# Horizon Map: Kaira Engineering Kit Unification (`v1`)

- **Destination:** Make `K // 01 KIT` (`kaira-kit`), `K // 02 AUDIT` (`kaira-audit`), and `K // 03 DOC` (`kaira-doc`) operate both as 100% standalone zero-dependency MIT tools and as one cohesive, collision-free engineering suite sharing a SARIF 2.1.0 backplane (`kaira/v1`), optional `.kaira.json` + `.kaira/` drawer, and unified `agentskills.io` packaging.
- **Anchor ADR:** [ADR-0008](../adr/0008-kaira-ecosystem-unification-living-truth-verification-and-github-distribution.md)
- **Out of Scope:** Merging the three repositories into a single monolith; adding runtime npm dependencies to any tool.

## Decided

- **Phased Hybrid Orchestration:** Ship Shape A (Peer-Protocol Mesh: SARIF 2.1.0 `kaira/v1` fingerprints, `.kaira.json` fallback, `kaira-spoke/v1` capabilities, `--exclude-rules`) inside all three repos first, followed by an optional rule-free `<= 300 LOC` `@kairasystems/kaira` Conductor CLI + Composite Action.
- **Single Authoritative Owner per Domain:**
  - `kaira-kit`: Code anti-cheat floor (`floor-guard.mjs`), hooks (`command-guard`, `context-nudge`), TDD/review workflows, cross-family `second-opinion`, `memory-audit`.
  - `kaira-audit`: AST/graph, SAST/SCA, secrets, Git forensics, PII, agent-surface exfil, unified localhost SARIF triage workbench (`kaira-audit view`), baselines & waivers.
  - `kaira-doc`: Docs, Diátaxis, Archiving ADRs (`docs/adr/superseded/`), SPDX 3.29 licensing, GitHub/Forgejo workflow hygiene, `CODEOWNERS`, brand tokens, CRA/SOC 2/OSPS compliance, `llms.txt` sync.

## Phase 1 — `kaira-doc` (`v0.3.0`, Current Branch)

- [x] `ADR-0008` locked and indexed.
- [x] GitHub-compliant SARIF 2.1.0 (`locations` fallback, `partialFingerprints["kaira/v1"]`, `automationDetails`, `remediation`), `markdown` & `github` formats, `--out`, `--quiet-skipped`, `--exclude-rules`, `--baseline` / `--update-baseline`.
- [x] `.kaira.json` fallback precedence, `.kaira/ignore`, `kaira-spoke/v1` capabilities, sibling `floor-guard.mjs` / `kaira-audit` discovery.
- [x] Windows `.cmd`/`.bat` fix, opt-in `--local-bins`, `oasdiff` temp-file fix, `zizmor` line-0 fix, `rumdl`/`cspell`/`pinact`/`reuse` adapters.
- [x] 8-language split (`javascript` vs `typescript`), SPDX catalog fingerprints, `--compliance osps`, Annex VII zero-SHA rejection.
- [x] Living-truth checks (`drift/*`, `docs/diataxis-purity-ratio`, `advisory/inferable-bloat`, `advisory/skill-schema`, `github/readme-trust`, HTML/reference links, `<org>/.github` inheritance), `doc-guard sync`, `doc-guard template`, `action.yml`, `ADR-0001` visual brand alignment, npm-ready `@kairasystems/kaira-doc`.

## Phase 2 — Sibling Repository Alignment (Dedicated Repo Branches)

### `kaira-kit` (`K // 01 KIT`)
1. **ADR Lifecycle Alignment:** Update `references/domain-modeling-guide.md` (`grill-domain`) to archive superseded ADRs to `docs/adr/superseded/` via `doc-guard adr supersede` instead of deleting accepted ADRs.
2. **SARIF 2.1.0 & Capabilities:** Add `--format sarif` (`partialFingerprints["kaira/v1"]`, `KAIRA-KIT-*`) and `--capabilities` to `scripts/floor-guard.mjs`.
3. **Capability-Aware Routing & Memory Promotion:** Update `skills/kaira-router/SKILL.md` to detect and route to `kaira-doc` skills and `kaira-audit` profiles; extend `skills/retro-evolve/SKILL.md` with explicit promotion paths for `kit_target: "kaira-doc" | "kaira-audit"`.
4. **Portability, CI & Brand:** Adopt symlink-free `scripts/export-skills.mjs`, SHA-pin `.github/workflows/ci.yml`, migrate `assets/logo.svg` to `K // 01 KIT` `0px` monogram (`ADR-0001`), remove `"private": true` and publish `@kairasystems/kaira-kit`.

### `kaira-audit` (`K // 02 AUDIT`)
1. **Eliminate Forks & Collisions:**
   - SHA-pin `src/engine/ci-init.mjs` generated workflows (`actions/checkout`, `actions/setup-node`, `actions/upload-artifact`) so generated CI passes `doc-guard`.
   - Replace the stripped internal `floor-guard.mjs` fork with CLI spoke delegation to `floor-guard` when installed (keeping minimal fallback flagged in `coverage-ledger`).
   - Replace the hardcoded 22-token `VALID_SPDX_TOKENS` list in `hygiene-compliance.mjs` with a SHA-256 provenance-stamped read-only SPDX 3.29 snapshot synced from `kaira-doc`.
2. **Unified Workbench Ingestion:** Upgrade `kaira-audit view` and `kaira-audit baseline` to ingest `.kaira/reports/*.sarif` emitted by `kaira-doc` and `kaira-kit` alongside `kaira-audit`.
3. **Config, Skills, Brand & Publish:** Support `.kaira.json` (`audit` namespace) + `.kaira/ignore`, add thin `agentskills.io` `SKILL.md` wrappers, align `assets/` and `index.html` to `ADR-0001` (`K // 02 AUDIT`), remove `"private": true` and publish `@kairasystems/kaira-audit`.

## Phase 3 — Optional Thin Conductor (`<= 300 LOC`)

- Publish a strictly rule-free `@kairasystems/kaira` CLI + unified GitHub Composite Action (`kaira-spoke/v1` `--capabilities --json` handshake + dynamic `--exclude-rules` deduplication + single `npx @kairasystems/kaira init|doctor|check|view`).
