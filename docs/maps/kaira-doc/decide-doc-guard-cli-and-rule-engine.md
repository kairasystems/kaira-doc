# Decision Ticket: Decide Deterministic `doc-guard` CLI Architecture & Check Surface

- **Type:** `grill` (HITL)
- **Status:** Decided (2026-12-09)
- **Output Target:** `docs/adr/0001-doc-guard-cli-architecture.md`

## Context

Report D establishes that `AGENTS.md` and `SKILL.md` files are *advisory context*, never deterministic enforcement. Under locked **Shape A**, `kaira-doc` pairs progressive-disclosure skills with a zero-dependency Node `>=20` ESM CLI (`doc-guard`) aligned with `kaira-kit`'s `floor-guard.mjs` and `kaira-audit`'s `0 | 1 | 2` exit-code discipline.

## Key Questions & Contrasting Shapes to Resolve

1. **Check Architecture — Two Contrasting Shapes:**
   - **Shape 1 (Core Deterministic Engine + Optional External Adapter Discovery):** `doc-guard` runs zero-dep built-in checks out of the box (tier×mode artifact matrix, frontmatter/quadrant/freshness checks, relative Markdown links & anchors, `docs/adr/` + `superseded/` index & immutability, `AGENTS.md` line/token budget & Trojan-Source bidi-Unicode scan, GitHub Actions 40-char SHA + least-privilege `permissions` + `pull_request_target`, commercial internal-leak pattern scan) and auto-discovers optional external tools (`markdownlint-cli2`, `vale`, `lychee`, `zizmor`, `actionlint`, `oasdiff`, native doctests) with `--require` fail-closed flags.
   - **Shape 2 (Thin Orchestrator Wrapper):** Minimal built-in rules, delegating almost all lint/link/workflow checks to installed external binaries.
2. **CLI Surface & Scope Modes:**
   - Exact subcommands (`check`, `init`, `adr`, `codeowners`, `doctor`?) vs. diff-scoped (`--base <ref>`) and full-repo scanning.
   - Output formats (`text`, `--json`, optional `--format sarif` for `kaira-audit` / GitHub Code Scanning interoperability) and `.docguardignore` / `CONSTRAINTS.md` integration.
3. **Seam Boundary with `kaira-audit`:**
   - Ensure zero duplication of `kaira-audit`'s deep secret/PII, AST, and SAST scanners while keeping `kaira-doc` self-sufficient for pure documentation/governance hygiene.

## Prerequisites

- [Stage 1 Reframe Gate & Scope Locks](reframe-gate.md)
- [Survey: Sibling Ecosystem Seams](survey-kaira-ecosystem-seams.md)

## Resolution

Locked in [ADR-0001: Deterministic `doc-guard` CLI Architecture & Check Surface](../../adr/0001-doc-guard-cli-architecture.md):

- **Engine & Adapters (Shape 1):** Built-in zero-dependency Node `>=20` ESM core engine with a normalized `Finding` model, plus auto-discovery of optional external adapters (`markdownlint-cli2`, `vale`, `lychee`, `zizmor`, `actionlint`, `oasdiff`, native doctests) and `--require` fail-closed flags.
- **`kaira-audit` Seam:** Self-contained doc and governance hygiene (Actions hardening, doc-plane `bannedTerms` leak patterns, advisory-file bidi-Unicode scan) while AST/SAST/SCA, Git-history secret forensics, and general PII/SPDX remain in `kaira-audit`.
- **CLI Subcommands:** `check`, `init`, `adr` (`new|supersede|index`), and `doctor` (`CODEOWNERS` validation runs inside `check`).
- **Contract Defaults:** Exit codes `0 | 1 | 2`, output formats `--format text|json|sarif` (SARIF 2.1.0), `.doc-guard.json` + `.docguardignore` config, and `--base <ref>` diff mode (preserving repo invariants unless `--changed-only` is set).
