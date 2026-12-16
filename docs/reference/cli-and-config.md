---
diataxis: reference
owner: "@mikaodell"
last_reviewed: "2026-12-15"
audience: public
review_cadence_days: 90
---

# CLI & Configuration Reference

Authoritative specification for `doc-guard`, `.doc-guard.json` (and `.kaira.json` fallback), `.docguardignore` (and `.kaira/ignore`), and deterministic check namespaces.

## CLI Subcommands

Invocation: `node bin/doc-guard.mjs <command> [options]` (or `doc-guard <command> [options]` when installed).

| Command | Purpose |
|---|---|
| `init` | Auto-detect languages from `references/lang-*.md` and write `.doc-guard.json` (optional `--scaffold`). |
| `doctor` | Report Node runtime, config, `kaira-spoke/v1` capabilities, ignore/constraints files, optional adapters, doctests, and sibling tools. |
| `check` | Execute deterministic file, repository, living-truth drift, compliance, license, and adapter checks. |
| `adr <new\|supersede\|index>` | Create, supersede (archive to `docs/adr/superseded/`), or re-index MADR 4.x ADRs. |
| `sync [--llms] [--check]` | Compile or verify deterministic `/llms.txt` AI routing index from verified repo docs and active ADRs. |
| `template <list\|add <id>>` | List curated templates or copy a template into the repository safely (`--target`, `--force`). |
| `mcp` | Start the zero-dependency read-only JSON-RPC 2.0 stdio Docs MCP server (`list_docs`, `search_docs`, `get_adr`, `get_glossary`). |
| `verify-examples [file...]` | Opt-in runner executing `doc-guard:run` Markdown fences inside isolated ephemeral `mkdtemp` sandboxes. |

## CLI Flags

| Flag | Applies To | Description |
|---|---|---|
| `--mode <oss\|commercial\|open-core>` | `init` | Repository distribution mode (default: `oss`). |
| `--tier <1\|2\|3>` | `init` | Documentation maturity tier (default: `1`). |
| `--languages <lang,...>` | `init` | Override language detection with comma-separated profile IDs. |
| `--scaffold` | `init` | Scaffold missing Tier-gated starter files without overwriting existing files. |
| `--force` | `init`, `template` | Overwrite an existing target file. |
| `--target <path>` | `template` | Override destination path for `template add`. |
| `--format <text\|json\|sarif\|markdown\|github>` | `check`, `doctor` (`text\|json`), `template list` | Output format (default: `text`). |
| `--out <path>` | `check` | Write formatted output to a contained file inside the repository root. |
| `--base <ref>` | `check` | Scope file checks to files changed against git merge-base `<ref>`. |
| `--changed-only` | `check` | Skip repo-wide checks when `--base` or working-tree diff is active. |
| `--no-doctests` | `check` | Skip native language doctest execution and CLI `--help` reflection (recommended on untrusted PRs). |
| `--local-bins` | `check`, `doctor` | Allow trusted `node_modules/.bin` and `.venv/bin` adapter binaries (bare repo root stays blocked). |
| `--quiet-skipped` | `check` | Collapse skipped optional adapter lines into the summary count in `text` output. |
| `--strict-freshness` | `check` | Escalate stale-document warnings to errors across the repository. |
| `--require <tool,...>` | `check` | Fail closed (`error`) if named optional adapters are unavailable. |
| `--exclude-rules <rule,...>` | `check` | Exclude exact rule IDs or `namespace/*` prefixes (for multi-tool orchestration). |
| `--baseline <path>` | `check` | Downgrade findings matching `kaira/v1` fingerprints in the baseline file to `note`. |
| `--update-baseline` | `check` | Write current active findings into `--baseline` (default `.kaira/doc-baseline.json`). |
| `--compliance <pack,...>` | `check` | Override enabled compliance packs (`cra`, `soc2`, `osps`). |
| `--llms` / `--check` | `sync` | Generate `/llms.txt` or fail (`exit 1`) on drift without writing. |
| `--deciders <list>` / `--date <YYYY-MM-DD>` / `--status <status>` / `--supersedes <id>` | `adr` | Metadata overrides for ADR creation or supersession. |
| `--timeout <ms>` / `--dry-run` | `verify-examples` | Per-example timeout (`1000`..`60000`, default `10000`) or dry-run discovery without execution. |
| `--capabilities` | global | Emit `kaira-spoke/v1` capability JSON and exit `0`. |
| `-h`, `--help` | all | Print CLI usage summary. |
| `-v`, `--version` | all | Print package version. |

## Exit Codes

| Code | Meaning |
|---|---|
| `0` | Clean (no `error` findings; warnings, notes, and skipped optional adapters may be present). |
| `1` | Policy failure (one or more `error` findings, or `sync --check` drift). |
| `2` | Operational or usage error (unknown command/flag, invalid config JSON, bad git `--base`, symlink escape). |

## `.doc-guard.json` & `.kaira.json` Schema

`doc-guard` reads `.doc-guard.json` first and falls back to `.kaira.json` (`"doc": { ... }`) when `.doc-guard.json` is absent.

| Field | Type | Default | Description |
|---|---|---|---|
| `mode` | `"oss" \| "commercial" \| "open-core"` | `"oss"` | Controls required artifacts and license/leak policies. |
| `tier` | `1 \| 2 \| 3` | `1` | Controls artifact depth and Tier 2+ frontmatter requirements. |
| `languages` | `string[]` | `[]` | Enabled language profile IDs (`javascript`, `typescript`, `python`, `go`, `rust`, `java`, `csharp`, `cpp`). |
| `compliance` | `("cra" \| "soc2" \| "osps")[]` | `[]` | Opt-in compliance verification packs (`osps` allowed on public OSS planes). |
| `require` | `string[]` | `[]` | Optional adapters promoted to required fail-closed checks. |
| `bannedTerms` | `string[]` | `[]` | Terms flagged by `leaks/*` across governed text files. |
| `rules.license.*` | `object` | `{}` | `expected`, `allowNonOsiInOss`, `requireNotice`, `manifestParity`, `multiArtifactPaths`. |
| `rules.brand.*` | `object` | `{}` | `forbiddenHex`, `forbidRoundedRx`, `includeExtensions` (`brand/forbidden-hex`, `brand/rounded-corners`). |
| `rules.orgHealth.*` | `object` | `{}` | `inherited` list and `lockFile` (default `.kaira/org-health.lock.json`) for `<org>/.github` inheritance. |
| `rules.cliReflection.*` | `object` | `{}` | Opt-in `{ enabled, command, docFiles }` live `--help` flag parity check. |
| `rules.manifestVersionParity` / `rules.ghostRefs` | `boolean \| "strict"` | `true` | Toggle or escalate living-truth drift checks. |
| `rules.diataxisPurity` / `rules.nonInferability` / `rules.readmeTrust` | `boolean` | `true` | Toggle Diátaxis shape ratio, `AGENTS.md` tree bloat, and README trust warnings. |
| `rules.stalePatterns` / `rules.hygiene` / `rules.adrRequiredKeys` | `various` | — | Stale phrase warnings, untracked tool-artifact hygiene, and Accepted ADR JSON SSoT key checks. |
| `rules.runDoctests` / `rules.baselinePath` / `rules.sbomPath` | `various` | — | Doctest toggle, default baseline path, and CRA CycloneDX/SPDX SBOM path. |
| `rules.threatModelCadenceDays` / `rules.runbookDrillCadenceDays` / `rules.internalTicketPrefixes` | `various` | — | Compliance review cadences and public-plane internal ticket prefixes. |

## `.docguardignore` & `.kaira/ignore`

Line-oriented gitignore-style exclusions (relative paths, `#` comments, directory prefixes ending with `/`, and `*`/`**` globs) loaded from `.docguardignore` and `.kaira/ignore`. Security gates (`workflows`, `advisory`, `leaks`, `codeowners`, `adr`, `compliance`) cannot be silenced via ignore files.

## Check Rule Namespaces

| Namespace | Module | Scope |
|---|---|---|
| `core/*` | [src/commands/check.mjs](../../src/commands/check.mjs) | UTF-8 BOM rejection (`core/no-utf8-bom`). |
| `matrix/*` | [src/checks/matrix.mjs](../../src/checks/matrix.mjs) | Tier × Mode required root files/directories, empty-file rejection, and `<org>/.github` inheritance. |
| `docs/*` | [src/checks/frontmatter.mjs](../../src/checks/frontmatter.mjs) · [src/checks/freshness.mjs](../../src/checks/freshness.mjs) · [src/checks/links.mjs](../../src/checks/links.mjs) | YAML frontmatter, Diátaxis purity ratios, diff-scoped freshness ratchet, inline/reference/HTML `<picture>`/`<img>`/`<a>` links, and heading anchors. |
| `drift/*` & `github/*` | [src/checks/drift.mjs](../../src/checks/drift.mjs) | Manifest-to-docs version parity, ghost repository paths, opt-in CLI `--help` flag parity, and README 30-second trust checks. |
| `adr/*` | [src/checks/adr.mjs](../../src/checks/adr.mjs) | MADR 4.x structure, `docs/adr/README.md` sync, `Accepted` ADR body immutability, and SSoT key checks. |
| `advisory/*` | [src/checks/advisory.mjs](../../src/checks/advisory.mjs) | `AGENTS.md`/`SKILL.md` line/token budgets, volatile state, non-inferability tree warnings, `SKILL.md` schema, and Trojan-Source bidi-Unicode checks. |
| `codeowners/*` | [src/checks/codeowners.mjs](../../src/checks/codeowners.mjs) | `.github/CODEOWNERS` syntax, required last-match locks, and `.github/areas.yaml` parity. |
| `workflows/*` | [src/checks/workflows.mjs](../../src/checks/workflows.mjs) | Full 40-char SHA action pins, least-privilege permissions, `pull_request_target` and expression injection safety. |
| `leaks/*` | [src/checks/leaks.mjs](../../src/checks/leaks.mjs) | `bannedTerms`, `stalePatterns`, local user home paths, and internal hostname/ticket leaks on public planes. |
| `hygiene/*` | [src/checks/hygiene.mjs](../../src/checks/hygiene.mjs) | Untracked local agent/design directories, SQLite databases, and root zip archives. |
| `license/*` | [src/checks/license.mjs](../../src/checks/license.mjs) | Root `LICENSE` fingerprinting, SPDX 3.29 AST validation, manifest parity, `REUSE.toml`, and open-core boundaries. |
| `brand/*` | [src/checks/brand.mjs](../../src/checks/brand.mjs) | ADR-0001 brand token enforcement (`brand/forbidden-hex`, `brand/rounded-corners`). |
| `compliance/*` | [src/checks/compliance.mjs](../../src/checks/compliance.mjs) | Opt-in EU CRA, SOC 2 Type II, and OpenSSF OSPS Baseline (`osps`) checks. |
| `adapter/*` | [src/adapters/runner.mjs](../../src/adapters/runner.mjs) | Optional external linters (`markdownlint-cli2`, `rumdl`, `vale`, `cspell`, `lychee`, `zizmor`, `actionlint`, `pinact`, `reuse`, `oasdiff`) and native doctests. |
