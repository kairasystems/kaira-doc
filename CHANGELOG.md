# Changelog

All notable changes to `kaira-doc` are documented in this file.

The format is based on Keep a Changelog 1.1.0, and this project adheres to Semantic Versioning 2.0.0.

## [0.1.0] - 2026-12-09

### Added
- Antigravity plugin shell (`plugin.json`, `assets/logo.svg`, `CONSTRAINTS.md`) and zero-dependency `doc-guard` CLI (`init`, `doctor`, `check`, `adr`) with `0|1|2` exit codes and `text|json|sarif` formatters.
- Lightweight YAML frontmatter parser, page-level Diátaxis quadrant purity checks, populated-only folder enforcement, diff-scoped freshness ratchet, Tier × Mode artifact matrix, and relative link/anchor resolution.
- MADR 4.x archiving ADR engine (`doc-guard adr new|supersede|index`) with immutable `docs/adr/superseded/` archiving, advisory Trojan-Source/budget checks, `.github/CODEOWNERS` + `.github/areas.yaml` parity validation, GitHub Actions SHA/permission checks, and `bannedTerms` leak detection.
- 7-language canonical SSoT profiles (`references/lang-*.md`), detection rules (`references/detection.md`), and optional external adapter discovery (`markdownlint-cli2`, `vale`, `lychee`, `zizmor`, `actionlint`, `oasdiff`, and native doctest runners).
- Opt-in EU CRA and SOC 2 Type II compliance packs (`--compliance cra,soc2`) with CISA Minimum Elements SBOM validation, Annex VII manifest checks, and plane-isolation enforcement.
- 6 specialized `agentskills.io` workflows (`diataxis-doc-writer`, `docs-drift-auditor`, `repo-bootstrapper`, `adr-architect`, `release-changelog-curator`, `repo-security-hardener`), curated templates (`templates/**/*`), and zero-dependency Windows-safe multi-client exporter (`scripts/export-skills.mjs`).
