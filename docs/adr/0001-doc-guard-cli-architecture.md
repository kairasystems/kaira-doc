# ADR-0001: Deterministic `doc-guard` CLI Architecture & Check Surface

- **Status:** Accepted
- **Date:** 2026-12-09 · **Deciders:** Repository Owner (HITL Frontier Grill) · **Supersedes:** None

## Context & Decision Drivers

- `AGENTS.md` and `SKILL.md` files are advisory context, never deterministic enforcement (`GLOSSARY.md` §2).
- Locked Shape A requires a zero-dependency Node.js (`>=20`) ESM CLI (`doc-guard`) aligned with `kaira-kit`'s `floor-guard.mjs` and `kaira-audit`'s `0 | 1 | 2` exit-code discipline.
- `kaira-doc` must compose cleanly with `kaira-kit`, `kaira-audit`, and `archify` without duplicating AST/SAST/SCA/Git-history forensics or interactive HTML diagram rendering.

## Considered Options

### 1. Check Engine Architecture
- **Shape 1 (Selected): Built-in Zero-Dependency Engine + Optional External Adapter Discovery** — ships core deterministic checks out of the box and auto-discovers optional external tools (`markdownlint-cli2`, `vale`, `lychee`, `zizmor`, `actionlint`, `oasdiff`, native doctests) with `--require <tool>` fail-closed flags.
- **Shape 2 (Rejected): Thin Orchestrator Wrapper** — minimal built-in presence checks delegating nearly everything to external binaries. Rejected because it breaks zero-dep CI portability and cannot enforce Kaira-specific invariants (archiving ADR immutability, `AGENTS.md` Non-Inferability budget, tier×mode matrix).

### 2. Seam Boundary with `kaira-audit`
- **Option A (Selected): Self-Contained Doc & Governance Hygiene** — built-in GitHub Actions hardening, doc-plane banned-term leak patterns, and advisory-file bidi-Unicode checks always run in `doc-guard`; deep AST/SAST/SCA, Git-history secret forensics, and general PII/SPDX stay in `kaira-audit`.
- **Option B (Rejected): Delegated Fallback Seam** — conditional fallback for bidi-Unicode introduces nondeterministic behavior depending on local tool installation.
- **Option C (Rejected): Hard Split (Purely Structural Docs)** — leaves documentation and workflow governance unprotected in standalone `kaira-doc` installations.

### 3. CLI Subcommand Surface
- **Option A (Selected): Verifier + Deterministic Utilities (`check`, `init`, `adr`, `doctor`)** — deterministic CLI handles both verification and mechanical ADR/config operations; `CODEOWNERS` validation runs inside `check`.
- **Option B (Rejected): Minimal Read-Only Verifier (`check`, `doctor`)** — leaves mechanical ADR supersession and indexing prone to LLM drift in `SKILL.md` workflows.
- **Option C (Rejected): Full Governance CLI (`check`, `init`, `adr`, `codeowners`, `baseline`, `doctor`)** — premature scope overlap with `kaira-audit`'s baseline subsystem.

## Decision

1. **Engine & Adapter Architecture (Shape 1):** We will implement `doc-guard` as a zero-dependency Node.js `>=20` ESM CLI with a single normalized `Finding` model owned by the core engine. Built-in deterministic checks run out of the box:
   - Tier × Mode (`oss` | `commercial` | `open-core` × `Tier 1–3`) artifact presence matrix.
   - Markdown frontmatter schema, Diátaxis quadrant/record-type validity, and freshness SLA checks.
   - Relative Markdown link and heading-anchor resolution.
   - Archiving ADR invariants (`docs/adr/` + `docs/adr/superseded/` index integrity, bidirectional `Supersedes` / `Superseded by` headers, accepted-ADR immutability).
   - Advisory-file hygiene (`AGENTS.md` / `SKILL.md` line/token budget, static-prefix/Non-Inferability checks, and Trojan-Source bidi-Unicode scan).
   - Repository governance & supply-chain hygiene (`.github/CODEOWNERS` syntax/path checks; `.github/workflows/*.yml` 40-char commit SHA pins, top-level least-privilege `permissions`, `pull_request_target` + fork checkout hazard, and untrusted `github.event.*` expression interpolation).
   - Doc-plane internal-leak pattern scan (configurable `bannedTerms` / internal hostname & ticket-prefix rules for `commercial` / `open-core` public planes).
   - Auto-discovery of optional external adapters (`markdownlint-cli2`, `vale`, `lychee`, `zizmor`, `actionlint`, `oasdiff`, and native doctest runners), mapping their output into the normalized `Finding` model. Missing adapters report as `skipped` unless locked fail-closed via `--require <tool>` (or `require` in `.doc-guard.json`).
2. **Explicit `kaira-audit` Seam:** We will keep `doc-guard` strictly scoped to documentation, advisory-file, and repository-governance hygiene. It will never implement AST/SAST, SCA/OSV vulnerability scanning, Git-history secret/bloat forensics, or general code-level PII/SPDX scanning — those delegate to `kaira-audit`.
3. **CLI Subcommands:** We will expose exactly 4 subcommands:
   - `doc-guard check [--base <ref>] [--changed-only] [--format text|json|sarif] [--require <tool,...>]` — runs verification (default full-repo; `--base <ref>` filters file-scoped checks to changed files while preserving repo-level invariants unless `--changed-only` is set).
   - `doc-guard init` — scaffolds `.doc-guard.json` with explicit `mode`, `tier`, `languages`, and `compliance` profile.
   - `doc-guard adr <new|supersede|index>` — executes deterministic Archiving ADR lifecycle operations (`docs/adr/` + `docs/adr/superseded/`).
   - `doc-guard doctor` — reports Node version, config validity, installed optional adapters, and sibling tool availability (`kaira-audit`, `floor-guard.mjs`).
4. **Exit Codes, Outputs, Config & Ignores:**
   - Exit codes: `0` clean, `1` policy/check violation, `2` operational/configuration error (exact parity with `floor-guard.mjs` and `kaira-audit`).
   - Output formats: `--format text` (default human-readable), `--format json`, and `--format sarif` (SARIF 2.1.0 for GitHub Code Scanning and `kaira-audit` interoperability).
   - Config & Ignores: `.doc-guard.json` (`mode`, `tier`, `languages`, `compliance`, `require`, `rules`, `bannedTerms`) + `.docguardignore` (gitignore-style exclusions). Read-only awareness of `CONSTRAINTS.md` without duplicating `floor-guard.mjs`.

## Consequences

- **Positive:** Zero-dep CI portability; deterministic ADR archiving prevents LLM context drift; SARIF 2.1.0 + `0 | 1 | 2` parity enables seamless `kaira-kit` / `kaira-audit` composition.
- **Negative:** Built-in Markdown link, frontmatter, and YAML-workflow checks require disciplined zero-dep parser tests to avoid regex edge-case bugs.
- **Follow-up actions:** Use this CLI contract to anchor `Decide Lifecycle Record Schemas, Archiving ADRs & Template Contracts` (now unblocked) and `Decide EU CRA / SOC 2 Packs, 7-Language Profiles & Sibling Seams`.

## Security, Privacy & Compliance Impact

- Built-in bidi-Unicode checks on `AGENTS.md` / `SKILL.md` mitigate prompt and character-smuggling attacks.
- Workflow rules enforce supply-chain hygiene (40-char SHAs, least-privilege tokens, `pull_request_target` safety, and expression injection prevention).
- Doc-plane `bannedTerms` enforce Information Plane Isolation across `commercial` and `open-core` repositories.
- SARIF 2.1.0 output and exit-code `0 | 1 | 2` provide auditable CI gate evidence for SOC 2 CC8 and EU CRA readiness. Findings must never echo live secret values.

## References

- [GLOSSARY.md](../../GLOSSARY.md)
- [Stage 1 Reframe Gate & Scope Locks](../maps/kaira-doc/reframe-gate.md)
- [Survey: Sibling Ecosystem Seams](../maps/kaira-doc/survey-kaira-ecosystem-seams.md)
- [Decision Ticket: Decide Deterministic doc-guard CLI Architecture & Check Surface](../maps/kaira-doc/decide-doc-guard-cli-and-rule-engine.md)
