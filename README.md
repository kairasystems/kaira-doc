<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/header-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="assets/header-light.svg" />
  <img alt="Kaira Doc — K // 03 DOC" src="assets/header-light.svg" width="100%" />
</picture>

# Kaira Doc (`@kairasystems/kaira-doc`)

Deterministic documentation, archiving ADR, SPDX 3.29 licensing, and GitHub/Forgejo governance engine pairing a zero-dependency `doc-guard` CLI (Node.js `>=20`) with progressive-disclosure `agentskills.io` workflows.

[![CI](https://github.com/kairasystems/kaira-doc/actions/workflows/ci.yml/badge.svg)](https://github.com/kairasystems/kaira-doc/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-003580.svg)](LICENSE)
[![Node >=20](https://img.shields.io/badge/Node-%3E%3D20-0F172A.svg)](package.json)
[![Dependencies: Zero](https://img.shields.io/badge/Dependencies-0%20runtime-003580.svg)](package.json)
[![SARIF 2.1.0](https://img.shields.io/badge/Output-SARIF%202.1.0-0F172A.svg)](docs/adr/0008-kaira-ecosystem-unification-living-truth-verification-and-github-distribution.md)

## 30-Second Quickstart

```sh
# Local / zero-install CLI
node bin/doc-guard.mjs doctor
node bin/doc-guard.mjs check --strict-freshness --quiet-skipped
node bin/doc-guard.mjs sync --llms --check
node --test
```

### GitHub Actions (Composite Action)

```yaml
- uses: kairasystems/kaira-doc@<40-char-sha> # v0.3.0
  with:
    strict-freshness: "true"
    compliance: "osps"
    sarif-file: ".kaira/reports/doc.sarif.json"
```

## CLI Commands (`doc-guard`)

- `doc-guard init [--mode oss|commercial|open-core] [--tier 1|2|3] [--scaffold]` — detect languages (`references/lang-*.md`) and write `.doc-guard.json` (plus optional Tier-gated starters).
- `doc-guard check [--format text|json|sarif|markdown|github] [--out <path>] [--base <ref>] [--changed-only] [--strict-freshness] [--compliance cra,soc2,osps] [--baseline <path>] [--quiet-skipped]` — run deterministic Tier × Mode, Diátaxis, freshness, link (inline, reference, HTML `<picture>`/`<img>`/`<a>`), ADR, advisory, `CODEOWNERS`, workflow, leak, license, brand contract, living-truth drift, and compliance checks.
- `doc-guard adr <new|supersede|index>` — maintain MADR 4.x records in `docs/adr/`, immutable archives in `docs/adr/superseded/`, and `docs/adr/README.md`.
- `doc-guard sync [--llms] [--check]` — compile or verify deterministic `/llms.txt` AI routing index from verified repo docs and active ADRs.
- `doc-guard template <list|add <id>> [--target <path>] [--force]` — list or add any curated template on demand.
- `doc-guard doctor` — inspect Node runtime, config (`.doc-guard.json` or `.kaira.json`), `kaira-spoke/v1` capabilities, language profiles, optional adapters (`markdownlint-cli2`, `rumdl`, `vale`, `cspell`, `lychee`, `zizmor`, `actionlint`, `pinact`, `reuse`, `oasdiff`), and sibling tools (`kaira-audit`, `floor-guard.mjs`).

## Kaira Engineering Kit (`K // 01–03`)

`kaira-doc` works standalone with zero dependencies and composes cleanly over a shared SARIF 2.1.0 (`kaira/v1`) backplane and optional `.kaira.json` / `.kaira/` drawer:

| Index | Project | Scope |
|---|---|---|
| `K // 01 KIT` | [`kaira-kit`](https://github.com/kairasystems/kaira-kit) | Anti-cheating `floor-guard.mjs`, `PreToolUse` hooks, TDD & cross-family review skills |
| `K // 02 AUDIT` | [`kaira-audit`](https://github.com/kairasystems/kaira-audit) | AST/graph, SAST/SCA, secrets, Git forensics, unified localhost SARIF triage workbench |
| `K // 03 DOC` | **`kaira-doc`** | Documentation, Diátaxis, Archiving ADRs, SPDX 3.29 licensing, CI & OSPS/CRA governance |

## Specialized Skills (`skills/`)

| Skill | Invocation | Scope |
|---|---|---|
| [`diataxis-doc-writer`](skills/diataxis-doc-writer/SKILL.md) | Model-invoked | Page-level Diátaxis authoring & doctest verification in `docs/` |
| [`docs-drift-auditor`](skills/docs-drift-auditor/SKILL.md) | Model-invoked | Read-only branch/PR drift, link, freshness, and governance audits |
| [`repo-bootstrapper`](skills/repo-bootstrapper/SKILL.md) | User-invoked | Mode- and tier-gated repo scaffolding & `.doc-guard.json` setup |
| [`adr-architect`](skills/adr-architect/SKILL.md) | User-invoked | Immutable Archiving ADR creation, supersession, and indexing |
| [`release-changelog-curator`](skills/release-changelog-curator/SKILL.md) | User-invoked | Keep a Changelog drafts, `[OSS]`/`[Enterprise]` tags, redacted notes |
| [`repo-security-hardener`](skills/repo-security-hardener/SKILL.md) | User-invoked | Actions SHA pinning, `CODEOWNERS` locks, Trojan-Source & CRA/SOC 2/OSPS diffs |
| [`license-advisor`](skills/license-advisor/SKILL.md) | User-invoked | 8-question SPDX 3.29 license selection, DCO/CLA, and multi-artifact guidance |

Export self-contained, symlink-free client bundles to `.agents/skills/`, `.claude/skills/`, `.gemini/skills/`, and `.github/skills/`:

```sh
node scripts/export-skills.mjs --target <repo-dir>
```

## Documentation Map

- [Tutorial: Getting Started](docs/tutorials/getting-started.md) — 5-minute walkthrough from `doctor` and `init` to `check` and `adr new`.
- [How-To: GitHub & Forgejo Setup](docs/how-to/github-and-forgejo-setup.md) — Hardened CI workflows, `action.yml`, `CODEOWNERS` locks, and issue/PR templates.
- [Reference: CLI & Configuration](docs/reference/cli-and-config.md) — Complete `doc-guard` subcommands, flags, exit codes, `.doc-guard.json` / `.kaira.json`, and rule namespaces.
- [Explanation: Architecture & Governance](docs/explanation/architecture-and-governance.md) — Rationale for deterministic checks, Tier × Mode gating, and immutable ADRs.
- [ARCHITECTURE.md](ARCHITECTURE.md) · [GLOSSARY.md](GLOSSARY.md) · [CONSTRAINTS.md](CONSTRAINTS.md) · [docs/adr/README.md](docs/adr/README.md) · [llms.txt](llms.txt)
- [CONTRIBUTING.md](CONTRIBUTING.md) · [GOVERNANCE.md](GOVERNANCE.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) · [SUPPORT.md](SUPPORT.md) · [SECURITY.md](SECURITY.md) · [CHANGELOG.md](CHANGELOG.md) · [LICENSE](LICENSE)

---

*Built by Kaira Systems — 100% MIT open source. Selective architecture reviews & deterministic engineering collaborations: contact@kairasystems.fi*
