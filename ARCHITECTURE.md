# Kaira Doc Architecture

`kaira-doc` combines deterministic verification (`bin/doc-guard.mjs`) with progressive-disclosure agent workflows (`skills/*/SKILL.md`) over a single canonical plugin-root source of truth (`references/`, `templates/`).

## System Overview

```mermaid
flowchart LR
  SSoT["Plugin-Root SSoT (references/, templates/)"] --> CLI["doc-guard CLI (init, doctor, check, adr)"]
  SSoT --> Exporter["scripts/export-skills.mjs"]
  Exporter --> Clients[".agents/ .claude/ .gemini/ .github/ skills"]
  CLI --> Gates["5-Layer Checks (Matrix, Diataxis, ADR, Governance, Compliance)"]
  CLI -. probes .-> Siblings["Siblings: kaira-audit, floor-guard.mjs, archify"]
```

## Core Subsystems

1. **Zero-Dependency `doc-guard` Engine (`src/`):**
   - **Commands (`src/commands/`):** `init` (language auto-detection + `.doc-guard.json`), `doctor` (runtime, adapters, sibling probes), `check` (`text|json|sarif`, `--base <ref>`, `--changed-only`, `--strict-freshness`, `--compliance`), and `adr` (`new|supersede|index`).
   - **Checks (`src/checks/`):** UTF-8 BOM check, Tier × Mode matrix, YAML frontmatter & Diátaxis purity, diff-scoped freshness ratchet, relative link/anchor verification, MADR archiving ADR invariants, advisory file hygiene, `.github/CODEOWNERS` + `.github/areas.yaml` parity, GitHub Actions supply-chain hygiene, `bannedTerms` leak gate, deterministic license governance (`src/checks/license.mjs`), brand token contract (`src/checks/brand.mjs`), and opt-in EU CRA / SOC 2 packs.
   - **Adapters (`src/adapters/runner.mjs`):** Optional external adapter discovery (`markdownlint-cli2`, `vale`, `lychee`, `zizmor`, `actionlint`, `oasdiff`) plus native `doctest_cmd` execution from `references/lang-*.md`.
   - **CI & Forge Parity (`.github/`, `.forgejo/`):** Hardened SHA-pinned workflows, structured YAML issue forms, and PR checklists mirrored across GitHub and Forgejo.
2. **Progressive-Disclosure Skills & Multi-Client Export (`skills/`, `scripts/export-skills.mjs`):**
   - 2 model-invoked skills (`diataxis-doc-writer`, `docs-drift-auditor`) and 5 user-invoked skills (`disable-model-invocation: true`: `repo-bootstrapper`, `adr-architect`, `release-changelog-curator`, `repo-security-hardener`, `license-advisor`), with zero always-on `rules/*.md`.
   - `scripts/export-skills.mjs` copies SSoT assets into self-contained, symlink-free client directories across Windows and POSIX hosts.
3. **Sibling Seams (Zero Duplication):**
   - `kaira-kit` (`floor-guard.mjs`) owns code anti-cheating enforcement; `kaira-audit` owns AST/SAST/SCA and Git-history forensics; `archify` / `archify-pr` own interactive HTML/SVG/WebM diagramming.

## Decision Records

All foundational architecture decisions are tracked in [docs/adr/README.md](docs/adr/README.md) (`ADR-0001` through `ADR-0007`, with `ADR-0002` archived in `docs/adr/superseded/`).
