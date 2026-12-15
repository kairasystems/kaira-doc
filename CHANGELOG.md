# Changelog

All notable changes to `kaira-doc` are documented in this file.

The format is based on Keep a Changelog 1.1.0, and this project adheres to Semantic Versioning 2.0.0.

## [Unreleased]

## [0.3.0] - 2026-12-15

### Added
- **Kaira Engineering Kit Unification (`ADR-0008`):** GitHub Code Scanning–compliant SARIF 2.1.0 (`automationDetails`, `partialFingerprints["kaira/v1"]`, `%SRCROOT%` `uriBaseId`, fallback `locations` for `file: null`, preserved `remediation`), `markdown` & `github` annotation formats, `--out`, `--quiet-skipped`, `--exclude-rules`, `--baseline` / `--update-baseline`, `kaira-spoke/v1` `--capabilities`, `.kaira.json` fallback config precedence, and `.kaira/ignore`.
- **Living-Truth Checks (`src/checks/drift.mjs`):** `drift/manifest-version`, `drift/ghost-reference`, opt-in `drift/cli-flag-parity`, `github/readme-trust`, `docs/diataxis-purity-ratio`, `advisory/inferable-bloat`, `advisory/skill-schema`, `matrix/empty-artifact`, `<org>/.github` offline inheritance (`.kaira/org-health.lock.json`), and HTML `<picture>`/`<img>`/`<a>` + reference-style link verification.
- **New Subcommands & GitHub Distribution:** `doc-guard sync [--llms] [--check]`, `doc-guard template <list|add <id>>`, `doc-guard init --scaffold`, official root Composite GitHub Action (`action.yml`), OpenSSF OSPS Baseline pack (`--compliance osps`), `javascript` profile split from `typescript`, modern optional adapters (`rumdl`, `cspell`, `pinact`, `reuse`), 7 additional curated templates (`AI_POLICY.md`, `ARCHITECTURE.md`, `CODE_OF_CONDUCT.md`, `GOVERNANCE.md`, `MAINTAINERS.md`, `dependency-review.yml`, `cargo-deny.toml`), `ADR-0001` `K // 03 DOC` `0px` visual assets, and `@kairasystems/kaira-doc` public npm packaging.

### Fixed
- Fixed Windows `.cmd`/`.bat` adapter `EINVAL` crash via contained JS shim resolution and safe `cmd.exe` argument checks, added opt-in `--local-bins`, fixed `oasdiff` base-ref temp-file extraction and `zizmor` line-1 (`row: 0`) drop, rejected all-zero SHAs in EU CRA Annex VII manifests, populated missing SPDX catalog fingerprints, and synced `SECURITY.md`, `CONSTRAINTS.md`, `docs/reference/cli-and-config.md`, and `.forgejo/workflows/ci.yml`.

## [0.2.2] - 2026-12-11

### Added
- Optional `rules.stalePatterns` check (`leaks/stale-pattern`, warning) in `src/checks/leaks.mjs` for outdated product names and hardcoded volatile versions.
- Optional `rules.adrRequiredKeys` check (`adr/ssot-key-missing`, warning) in `src/checks/adr.mjs` detecting Accepted ADRs whose required keys are missing from SSoT JSON files.
- Untracked repository hygiene check (`src/checks/hygiene.mjs`, `hygiene/unignored-artifact`, warning) flagging unignored root `.zip` archives, `.sqlite`/`.db` files, and local `.gemini/`/`stitch-pack/`/`.impeccable/` folders.
- `--no-doctests` CLI flag (`src/cli.mjs`, `src/adapters/runner.mjs`) preventing untrusted repository doctest/build binary execution on demand.
- Security audit & POSIX containment regression suite (`test/security-audit-fixes.test.mjs`).

### Security
- Remediated all 33 `run-1` security-audit leads across containment, parsing, CI workflow hygiene, advisory scanning, governance, and licensing.
- Enforced universal symlink/realpath containment (`resolveContainedPath`, `assertContainedRealpath`) with POSIX `ENOTDIR`, `ENAMETOOLONG`, and NUL-byte (`\0`) guards across checks, commands, `compile-codeowners.mjs`, and `export-skills.mjs`.
- Replaced superlinear regexes with linear-time scanners across `codeowners`, `workflows`, `brand`, `leaks`, `compliance`, `frontmatter`, `links`, `madr`, and XML `manifests`.
- Hardened workflow YAML parsing (`on:[...]`, inline `with:{...}`, multiline `${{ }}`, plain/quoted `run:`/`script:` scalars), Forgejo parity, `CODEOWNERS` `/**/` + live file lock probes, `.docguardignore` bypass protection on security gates, ADR immutability, public-plane `audience: internal` isolation, SPDX `AND`/`OR` parity, and Windows/POSIX `resolveSafeExecutable` checks.

## [0.2.1] - 2026-12-11

### Added
- Deterministic ADR-0001 brand contract check (`src/checks/brand.mjs`, `rules.brand.forbiddenHex` and `rules.brand.forbidRoundedRx`) detecting forbidden off-palette hex colors (`brand/forbidden-hex`) and rounded SVG corners (`brand/rounded-corners`, `rx > 0`).
- Schema validation for `rules.brand` in `src/config.mjs` and unit tests in `test/brand-contract.test.mjs`.

## [0.2.0] - 2026-12-10

### Added
- Deterministic license governance check engine (`src/checks/license.mjs`, `ADR-0006`), SPDX 3.29 expression AST parser (`src/parsers/spdx.mjs`), manifest/REUSE parsers (`src/parsers/manifests.mjs`), curated license templates (`templates/licenses/`), and `license-advisor` skill (`ADR-0007`).
- OSS Tier 2 project governance files (`CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SUPPORT.md`, `GOVERNANCE.md`) and `.doc-guard.json` dogfooding baseline (`mode: "oss"`, `tier: 2`, `rules.license.expected: "MIT"`).
- Diátaxis documentation suite under `docs/` (`tutorials/getting-started.md`, `how-to/github-and-forgejo-setup.md`, `reference/cli-and-config.md`, `explanation/architecture-and-governance.md`).
- GitHub (`.github/`) and Forgejo (`.forgejo/`) issue forms, pull request templates, `dependabot.yml`, SHA-pinned Forgejo CI workflow, and `.forgejo/` protection rules in `.github/CODEOWNERS`.
- Repository dogfooding test suite (`test/dogfood.test.mjs`) verifying `doc-guard doctor`, `doc-guard check --strict-freshness`, SARIF output, and GitHub/Forgejo CI & template integrity.
- Cross-mode `leaks/local-user-path` detection for hardcoded local user home paths (`C:\Users\<user>`, `/Users/<user>`, `/home/<user>`) in `src/checks/leaks.mjs`, plus `dev` branch CI triggers on GitHub and Forgejo.

### Changed
- Hardened workflow, `CODEOWNERS`, SPDX, symlink containment, option-injection, and ReDoS checks across `src/`.
- Excluded git-ignored `.agent-memory` directories in `walkFiles` (`src/commands/check.mjs`) for parity with `git ls-files`.
- Synchronized `README.md`, `docs/reference/cli-and-config.md`, and `ARCHITECTURE.md` with the 7-skill topology, `ADR-0001`–`ADR-0007`, and GitHub/Forgejo CI setup.

## [0.1.0] - 2026-12-09

### Added
- Antigravity plugin shell (`plugin.json`, `assets/logo.svg`, `CONSTRAINTS.md`) and zero-dependency `doc-guard` CLI (`init`, `doctor`, `check`, `adr`) with `0|1|2` exit codes and `text|json|sarif` formatters.
- Lightweight YAML frontmatter parser, page-level Diátaxis quadrant purity checks, populated-only folder enforcement, diff-scoped freshness ratchet, Tier × Mode artifact matrix, and relative link/anchor resolution.
- MADR 4.x archiving ADR engine (`doc-guard adr new|supersede|index`) with immutable `docs/adr/superseded/` archiving, advisory Trojan-Source/budget checks, `.github/CODEOWNERS` + `.github/areas.yaml` parity validation, GitHub Actions SHA/permission checks, and `bannedTerms` leak detection.
- 7-language canonical SSoT profiles (`references/lang-*.md`), detection rules (`references/detection.md`), and optional external adapter discovery (`markdownlint-cli2`, `vale`, `lychee`, `zizmor`, `actionlint`, `oasdiff`, and native doctest runners).
- Opt-in EU CRA and SOC 2 Type II compliance packs (`--compliance cra,soc2`) with CISA Minimum Elements SBOM validation, Annex VII manifest checks, and plane-isolation enforcement.
- 6 specialized `agentskills.io` workflows (`diataxis-doc-writer`, `docs-drift-auditor`, `repo-bootstrapper`, `adr-architect`, `release-changelog-curator`, `repo-security-hardener`), curated templates (`templates/**/*`), and zero-dependency Windows-safe multi-client exporter (`scripts/export-skills.mjs`).
