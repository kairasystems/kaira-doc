# ADR-0008: Kaira Ecosystem Unification, Living-Truth Verification, and GitHub Distribution

- **Status:** Accepted
- **Date:** 2026-12-15 · **Deciders:** Mika Odell · **Supersedes:** None

## Context & Decision Drivers

- A comprehensive audit of `kaira-doc` (`v0.2.2`) against the 2026 deep-research syntheses and sibling Kaira Engineering Kit repositories (`kaira-kit` `v2.2.0`, `kaira-audit` `v1.0.5`, `kaira-social` `ADR-0001`/`0002`) surfaced structural, interoperability, and distribution gaps:
  - `doc-guard --format sarif` omitted `locations` on repo-level (`file: null`) findings, `partialFingerprints`, `automationDetails`, and remediation text, causing GitHub Code Scanning upload failures and alert flapping.
  - Windows `.cmd`/`.bat` adapter shims failed with `EINVAL` under `shell: false`, project-local binaries (`node_modules/.bin`, `.venv/bin`) were unreachable, `oasdiff` received Git revision syntax instead of filesystem paths, and pure Node ESM repositories were misdetected as `typescript`.
  - Existence-only checks missed living-truth drift (stale `SECURITY.md` versions, undocumented CLI flags, ghost file references, tutorial reference-table bloat, broken HTML `<picture>`/`<img>`/`<a>` links, and `<org>/.github` inheritance).
  - Adopting `kaira-kit`, `kaira-audit`, and `kaira-doc` together introduced config/ignore sprawl, conflicting ADR/SPDX/Actions rules, and broken sibling discovery, while `"private": true` blocked `npx` and GitHub distribution.

## Considered Options

### 1. Three-Project Ecosystem Orchestration
- **Option A (Selected — Phased Hybrid):** Build **Shape A (Peer-Protocol Mesh)** inside all three standalone zero-dependency repositories first — universal SARIF 2.1.0 with `kaira/v1` fingerprints, `.kaira.json` fallback config precedence + `.kaira/ignore`, `kaira-spoke/v1` capability discovery, and `--exclude-rules` — then optionally wrap with a strictly rule-free `<= 300 LOC` `@kairasystems/kaira` Conductor CLI and Composite Action.
- **Option B (Rejected — Pure Peer Mesh Only):** Eliminates a fourth package but leaves multi-tool users managing three separate CI commands and risks silent deduplication gaps.
- **Option C (Rejected — Monolithic Rewrite):** Violates zero-dependency standalone usability for single-tool adopters.

### 2. Living-Truth Verification Strategy
- **Option A (Selected — Oracle Inversion):** Keep zero runtime dependencies by verifying documentation against cheap live/filesystem oracles: manifest-to-docs version parity, backticked ghost-path checks, opt-in live CLI `--help` reflection, Diátaxis structural shape ratios, HTML/reference-link parsing, `SKILL.md` frontmatter validation, `AGENTS.md` non-inferability warnings, and deterministic `llms.txt` projection (`doc-guard sync`).
- **Option B (Rejected — Heavy AST/LLM Dependencies):** Violates zero-dependency sub-second deterministic CI guarantees.

## Decision

1. **Universal SARIF 2.1.0 Backplane & `kaira-spoke/v1` Contract:**
   - Standardize `doc-guard` SARIF 2.1.0 output with `automationDetails.id = "kaira-doc/"`, `partialFingerprints["kaira/v1"]`, `%SRCROOT%` `uriBaseId`, repo-root `locations` fallback for `file: null` findings, and preserved `remediation` metadata.
   - Add `markdown` (for `$GITHUB_STEP_SUMMARY`) and `github` (inline workflow annotations) formats, `--out <file>`, `--quiet-skipped`, `--exclude-rules <csv>`, and diff-ratchet `--baseline` / `--update-baseline` support.
   - Expose `kaira-spoke/v1` capabilities via `doc-guard --capabilities` and `doc-guard doctor --format json`, and expand sibling discovery across `KAIRA_KIT_ROOT`, `~/.gemini/config/plugins/kaira-kit`, `~/.agents/plugins/kaira-kit`, `PATH`, and sibling checkouts.
2. **Unified Config Precedence (`.kaira.json` + `.kaira/ignore`) & Offline Org Inheritance:**
   - Resolve `.doc-guard.json` first (100% backward compatible), falling back to `.kaira.json` (`doc` namespace), and combine `.docguardignore` with `.kaira/ignore`.
   - Support offline `<org>/.github` community-health inheritance via `rules.orgHealth.inherited` and `.kaira/org-health.lock.json`.
3. **8-Language Profiles, Hardened Adapters & OpenSSF OSPS Baseline:**
   - Split `javascript` (`package.json`, `node --test`) from `typescript` (`tsconfig.json`, `pnpm-workspace.yaml`, `deno.json`).
   - Fix Windows `.cmd`/`.bat` execution safely without shell injection, add opt-in `--local-bins` (`node_modules/.bin`, `.venv/bin` only), fix `oasdiff` temp-file extraction and `zizmor` line-0 handling, and add `rumdl`, `cspell`, `pinact`, and `reuse` optional adapters.
   - Add `--compliance osps` (OpenSSF OSPS Baseline Level 1–2, permitted on `oss`/`open-core` public planes) while keeping `cra` and `soc2` strictly on `commercial` private planes, and reject all-zero `0000...0000` SHAs in Annex VII manifests.
4. **Living-Truth Checks, `sync` & `template` Subcommands, and GitHub Distribution:**
   - Add `drift/manifest-version`, `drift/ghost-reference`, opt-in `drift/cli-flag-parity`, `docs/diataxis-purity-ratio`, `advisory/inferable-bloat`, `advisory/skill-schema`, `github/readme-trust`, `matrix/empty-artifact`, and HTML/reference-link validation.
   - Extend CLI with `doc-guard sync [--llms] [--check]` and `doc-guard template <list|add <id>>`, plus optional `doc-guard init --scaffold`.
   - Ship a zero-install root Composite GitHub Action (`action.yml`), align visual assets to `kaira-social` `ADR-0001` (`K // 03 DOC`, `0px`, Dual-Polarity Branded House), and prepare `@kairasystems/kaira-doc` (`v0.3.0`) for public npm publication with `"files"` whitelisting and zero runtime dependencies.

## Consequences

- **Positive:** Eliminates GitHub Code Scanning upload failures, Windows adapter crashes, and self-doc drift; establishes a clean, zero-dependency interoperability contract for `kaira-kit` and `kaira-audit`; enables 1-line `npx` and GitHub Action adoption.
- **Negative:** Expands CLI surface from 4 to 6 subcommands (`check`, `init`, `doctor`, `adr`, `sync`, `template`) and introduces additional config validation paths that must be covered by unit and security tests.

## Security, Privacy & Compliance Impact

- Preserves strict default `cwd` binary hijack blocking (`resolveSafeExecutable` requires explicit `--local-bins` and restricts resolution to `node_modules/.bin` and `.venv/bin`).
- Prevents shell metacharacter injection on Windows `.cmd`/`.bat` shims and prevents untrusted `${{ inputs.* }}` interpolation in `action.yml` by passing all inputs through `env:`.
- Rejects placeholder all-zero commit SHAs in EU CRA Annex VII manifests and preserves strict `cra`/`soc2` public-plane isolation.
