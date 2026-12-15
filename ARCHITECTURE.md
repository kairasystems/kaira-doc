# Kaira Doc Architecture

`kaira-doc` combines deterministic verification (`bin/doc-guard.mjs`) with progressive-disclosure agent workflows (`skills/*/SKILL.md`) over a single canonical plugin-root source of truth (`references/`, `templates/`).

## System Overview

```mermaid
flowchart LR
  SSoT["Plugin-Root SSoT (references/, templates/)"] --> CLI["doc-guard CLI (init, doctor, check, adr, sync, template)"]
  SSoT --> Exporter["scripts/export-skills.mjs"]
  Exporter --> Clients[".agents/ .claude/ .gemini/ .github/ skills"]
  CLI --> Gates["5-Layer Checks (Matrix, Diataxis, ADR, Living-Truth, Compliance)"]
  CLI -. probes .-> Siblings["Siblings: kaira-audit, floor-guard.mjs, archify"]
```

## Core Subsystems

1. **Zero-Dependency `doc-guard` Engine (`src/`):**
   - **Commands (`src/commands/`):** `init` (8-language auto-detection + `.doc-guard.json` + `--scaffold`), `doctor` (runtime, `kaira-spoke/v1` capabilities, adapters, sibling probes), `check` (`text|json|sarif|markdown|github`, `--out`, `--base <ref>`, `--changed-only`, `--strict-freshness`, `--exclude-rules`, `--baseline`/`--update-baseline`, `--compliance`), `adr` (`new|supersede|index`), `sync` (`--llms`, `--check`), and `template` (`list|add <id>`).
   - **Checks (`src/checks/`):** UTF-8 BOM check, Tier × Mode matrix & `<org>/.github` inheritance, YAML frontmatter & Diátaxis purity ratios, diff-scoped freshness ratchet, inline/reference/HTML link & anchor verification, living-truth drift checks (`src/checks/drift.mjs`), MADR archiving ADR invariants, advisory & `SKILL.md` schema hygiene, `.github/CODEOWNERS` + `.github/areas.yaml` parity, GitHub Actions supply-chain hygiene, `bannedTerms` leak gate, deterministic SPDX 3.29 license governance (`src/checks/license.mjs`), brand token contract (`src/checks/brand.mjs`), and opt-in EU CRA / SOC 2 / OpenSSF OSPS packs.
   - **Adapters (`src/adapters/runner.mjs`):** Optional external adapter discovery (`markdownlint-cli2`, `rumdl`, `vale`, `cspell`, `lychee`, `zizmor`, `actionlint`, `pinact`, `reuse`, `oasdiff`) with opt-in `--local-bins` plus native `doctest_cmd` execution from 8 `references/lang-*.md` profiles.
   - **CI, Action & Forge Parity (`action.yml`, `.github/`, `.forgejo/`):** Zero-install root Composite GitHub Action (`action.yml`), hardened SHA-pinned workflows, structured YAML issue forms, and PR checklists mirrored across GitHub and Forgejo.
2. **Progressive-Disclosure Skills & Multi-Client Export (`skills/`, `scripts/export-skills.mjs`):**
   - 2 model-invoked skills (`diataxis-doc-writer`, `docs-drift-auditor`) and 5 user-invoked skills (`disable-model-invocation: true`: `repo-bootstrapper`, `adr-architect`, `release-changelog-curator`, `repo-security-hardener`, `license-advisor`), with zero always-on `rules/*.md`.
   - `scripts/export-skills.mjs` copies SSoT assets into self-contained, symlink-free client directories across Windows and POSIX hosts.
3. **Sibling Seams (Zero Duplication):**
   - `kaira-kit` (`floor-guard.mjs`) owns code anti-cheating enforcement; `kaira-audit` owns AST/SAST/SCA and Git-history forensics; `archify` / `archify-pr` own interactive HTML/SVG/WebM diagramming.

## Decision Records

All foundational architecture decisions are tracked in [docs/adr/README.md](docs/adr/README.md) (`ADR-0001` through `ADR-0008`, with `ADR-0002` archived in `docs/adr/superseded/`).
