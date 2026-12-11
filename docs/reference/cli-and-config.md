---
diataxis: reference
owner: "@mikaodell"
last_reviewed: "2026-12-11"
audience: public
review_cadence_days: 90
---

# CLI & Configuration Reference

Authoritative specification for `doc-guard`, `.doc-guard.json`, `.docguardignore`, and deterministic check namespaces.

## CLI Subcommands

Invocation: `node bin/doc-guard.mjs <command> [options]` (or `doc-guard <command> [options]` when linked).

| Command | Purpose |
|---|---|
| `init` | Auto-detect languages from `references/lang-*.md` and write `.doc-guard.json`. |
| `doctor` | Report Node runtime, config, ignore/constraints files, optional adapters, doctests, and sibling tools. |
| `check` | Execute deterministic file, repository, compliance, license, and adapter checks. |
| `adr <new\|supersede\|index>` | Create, supersede (archive to `docs/adr/superseded/`), or re-index MADR 4.x ADRs. |

## CLI Flags

| Flag | Applies To | Description |
|---|---|---|
| `--mode <oss\|commercial\|open-core>` | `init` | Repository distribution mode (default: `oss`). |
| `--tier <1\|2\|3>` | `init` | Documentation maturity tier (default: `1`). |
| `--languages <lang,...>` | `init` | Override language detection with comma-separated profile IDs. |
| `--force` | `init` | Overwrite an existing `.doc-guard.json`. |
| `--format <text\|json\|sarif>` | `check`, `doctor` (`text\|json`) | Output format (default: `text`). |
| `--base <ref>` | `check` | Scope file checks to files changed against git merge-base `<ref>`. |
| `--changed-only` | `check` | Skip repo-wide checks when `--base` or working-tree diff is active. |
| `--strict-freshness` | `check` | Escalate stale-document warnings to errors across the repository. |
| `--require <tool,...>` | `check` | Fail closed (`error`) if named optional adapters are unavailable. |
| `--compliance <pack,...>` | `check` | Override configured compliance packs (`cra`, `soc2`). |
| `--deciders <list>` / `--date <YYYY-MM-DD>` / `--status <status>` / `--supersedes <id>` | `adr` | Metadata overrides for ADR creation or supersession. |
| `-h`, `--help` | all | Print CLI usage summary. |
| `-v`, `--version` | all | Print package version. |

## Exit Codes

| Code | Meaning |
|---|---|
| `0` | Clean (no `error` findings; warnings, notes, and skipped optional adapters may be present). |
| `1` | Policy failure (one or more `error` findings). |
| `2` | Operational or usage error (unknown command/flag, invalid config JSON, bad git `--base`, missing `--require` binary). |

## `.doc-guard.json` Schema

| Field | Type | Default | Description |
|---|---|---|---|
| `mode` | `"oss" \| "commercial" \| "open-core"` | `"oss"` | Controls required artifacts and license/leak policies. |
| `tier` | `1 \| 2 \| 3` | `1` | Controls artifact depth and Tier 2+ frontmatter requirements. |
| `languages` | `string[]` | `[]` | Enabled language profile IDs (`typescript`, `python`, `go`, `rust`, `java`, `csharp`, `cpp`). |
| `compliance` | `("cra" \| "soc2")[]` | `[]` | Opt-in compliance verification packs. |
| `require` | `string[]` | `[]` | Optional adapters promoted to required fail-closed checks. |
| `bannedTerms` | `string[]` | `[]` | Terms flagged by `leaks/*` across governed text files. |
| `rules.license.expected` | `string` | — | Expected SPDX license expression enforced against `LICENSE` and manifests. |
| `rules.license.allowNonOsiInOss` | `boolean` | `false` | Override OSI approval requirement in `oss` mode. |
| `rules.license.requireNotice` | `boolean` | — | Require `NOTICE` file validation. |
| `rules.license.manifestParity` | `boolean` | — | Enforce license parity across package manifests. |
| `rules.license.multiArtifactPaths` | `Record<string, string>` | — | Map directory prefixes (such as `ee/`) to SPDX expressions. |
| `rules.brand.forbiddenHex` | `string[]` | `[]` | Off-palette hex colors flagged by `brand/forbidden-hex`. |
| `rules.brand.forbidRoundedRx` | `boolean` | `false` | Flag non-zero `rx` attributes in `.svg` files (`brand/rounded-corners`). |
| `rules.brand.includeExtensions` | `string[]` | `[".svg", ".md", ".html", ".css"]` | File extensions scanned by `brand/*` checks. |
| `rules.sbomPath` / `rules.compliance.sbomPath` | `string` | — | Override path to CycloneDX/SPDX SBOM for `cra` checks. |

## `.docguardignore`

Line-oriented gitignore-style exclusions (relative paths, `#` comments, directory prefixes ending with `/`, and `*`/`**` globs) skipped by file walking and Diátaxis folder checks.

## Check Rule Namespaces

| Namespace | Module | Scope |
|---|---|---|
| `core/*` | [src/commands/check.mjs](../../src/commands/check.mjs) | UTF-8 BOM rejection (`core/no-utf8-bom`). |
| `matrix/*` | [src/checks/matrix.mjs](../../src/checks/matrix.mjs) | Tier × Mode required root files and directories. |
| `docs/*` | [src/checks/frontmatter.mjs](../../src/checks/frontmatter.mjs) | YAML frontmatter schema, Diátaxis folder parity, populated-only quadrant dirs, runbook sections. |
| `freshness/*` | [src/checks/freshness.mjs](../../src/checks/freshness.mjs) | Review cadence expiration and diff-scoped freshness ratchet. |
| `links/*` | [src/checks/links.mjs](../../src/checks/links.mjs) | Relative Markdown links and heading anchor resolution. |
| `adr/*` | [src/checks/adr.mjs](../../src/checks/adr.mjs) | MADR 4.x structure, `docs/adr/README.md` sync, and `Accepted` ADR body immutability. |
| `advisory/*` | [src/checks/advisory.mjs](../../src/checks/advisory.mjs) | `AGENTS.md`/`CLAUDE.md`/`GEMINI.md`/`SKILL.md` line/token budgets, volatile state, and bidi-Unicode checks. |
| `codeowners/*` | [src/checks/codeowners.mjs](../../src/checks/codeowners.mjs) | `.github/CODEOWNERS` syntax, required last-match locks, and `.github/areas.yaml` parity. |
| `workflows/*` | [src/checks/workflows.mjs](../../src/checks/workflows.mjs) | Full 40-char SHA action pins, least-privilege permissions, `pull_request_target` and expression injection safety. |
| `leaks/*` | [src/checks/leaks.mjs](../../src/checks/leaks.mjs) | `bannedTerms`, local user home paths, and internal hostname/ticket leaks on public planes. |
| `license/*` | [src/checks/license.mjs](../../src/checks/license.mjs) | Root `LICENSE` fingerprinting, SPDX AST validation, manifest parity, `REUSE.toml`, and open-core boundaries. |
| `brand/*` | [src/checks/brand.mjs](../../src/checks/brand.mjs) | ADR-0001 brand token enforcement (`brand/forbidden-hex`, `brand/rounded-corners`). |
| `compliance/*` | [src/checks/compliance.mjs](../../src/checks/compliance.mjs) | Opt-in EU CRA (SBOM, Annex VII, 24h/72h/14d reporting) and SOC 2 Type II control checks. |
| `adapter/*` | [src/adapters/runner.mjs](../../src/adapters/runner.mjs) | Optional external linters (`markdownlint-cli2`, `vale`, `lychee`, `zizmor`, `actionlint`, `oasdiff`) and language doctests. |
