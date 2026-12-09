# Survey: `doc-guard` & Multi-Client Bundler Seams for Licensing Governance

- **Type:** `research` (AFK)
- **Status:** Decided (2026-12-09)

## Verified Codebase Seams (`c:\dev\kaira-doc`)

### 1. Matrix, Check Execution, Config, Init & Doctor
- **`src/checks/matrix.mjs`:**
  - `LICENSE_VARIANTS = ['LICENSE', 'LICENSE.md', 'LICENSE.txt']` (line 5) and `LICENSE_SPEC` (lines 19–23) are required at Tier `1` for `oss` and `open-core` (`MATRIX_BY_MODE` maps both to `OSS_TIERS`, lines 25–60). `COMMERCIAL_TIERS` (lines 44–54) does not require `LICENSE_SPEC`.
  - `artifactExists` checks file existence only (`fs.existsSync` + `stat.isFile()`) without inspecting license text, placeholders, or SPDX alignment.
- **`src/commands/check.mjs`:**
  - `fileChecks` (lines 147–155): `[checkNoUtf8Bom, checkFrontmatter, checkFreshness, checkLinks, checkAdvisory, checkWorkflows, checkLeaks]`.
  - `repoChecks` (line 156): `[checkMatrix, checkDiataxisFolders, checkAdr, checkCodeowners, checkCompliance]`.
  - `fileChecks` run on `targetFiles` (all non-ignored files in full-repo mode, or changed/untracked files under `--base` / `--changed-only`). `repoChecks` run in full-repo mode and under `--base <ref>`, and are skipped under `--changed-only` (except `checkCompliance` when `--compliance` is explicitly passed, lines 206–214).
- **`src/config.mjs`:**
  - `DEFAULT_CONFIG` (`mode`, `tier`, `languages`, `compliance`, `require`, `rules`, `bannedTerms`).
  - `validateConfig` (lines 37–94) returns a fixed 7-key object (lines 85–93), stripping unrecognized top-level keys from `.doc-guard.json`. Any new configuration must either live under `rules.*` (shallow-copied at line 91 and optionally validated alongside `rules.sbomPath` at lines 76–83) or be added explicitly to `DEFAULT_CONFIG` and `validateConfig`.
- **`src/commands/init.mjs` & `src/commands/doctor.mjs`:**
  - `runInitCommand` scaffolds `.doc-guard.json` via `validateConfig` using detected or `--languages` CSV and `--require`.
  - `runDoctorCommand` reports `{ mode, tier, languages, compliance }` in `report.config` and does not currently inspect `rules` or license files.

### 2. ADR Lifecycle & Architectural Constraints (`ADR-0001`, `ADR-0002`)
- **`doc-guard adr supersede` & immutability:**
  - `handleSupersede` (`src/commands/adr.mjs`, lines 237–287) rewrites only the `- **Status:**` header line via `updateMadrStatus` (`src/parsers/madr.mjs`, lines 164–193), moves the old file to `docs/adr/superseded/`, writes the new ADR linking `**Supersedes:**`, and rebuilds `docs/adr/README.md` via `writeAdrIndex`.
  - `checkImmutability` (`src/checks/adr.mjs`, lines 59–125) tracks ADRs by 4-digit number across both `docs/adr/` and `docs/adr/superseded/`, allows `Accepted -> Superseded` moves, and compares `extractAdrBody(baseContent)` verbatim.
- **`ADR-0001` (`docs/adr/0001-doc-guard-cli-architecture.md`):**
  - Locks `doc-guard` to **4 subcommands** (`check`, `init`, `adr`, `doctor`, §3 lines 40–44). New deterministic license checks fit cleanly inside `doc-guard check` (and optional `init`/`doctor` config/diagnostics) without adding a 5th subcommand.
  - Prohibits duplicating AST/SAST, SCA/OSV, Git-history forensics, or general code-level PII/SPDX crawling inside `doc-guard` (§2 line 39 — owned by `kaira-audit`).
- **`ADR-0002` (`docs/adr/superseded/0002-skill-topology-and-packaging.md`):**
  - Locks **6 specialized skills** (`2` model-invoked + `4` user-invoked) and `0` `rules/*.md` files. Adding `skills/license-advisor/SKILL.md` (`disable-model-invocation: true`, `0` standing tokens) requires superseding `ADR-0002` via `doc-guard adr supersede 0002`.

### 3. `scripts/export-skills.mjs` Multi-Client Bundling Behavior
- `SHARED_REF_RX = /(?:\.\.\/){2}(references|templates)\/([A-Za-z0-9_./-]+)/g` (line 26) and `MARKDOWN_LINK_RX` (line 27) bundle both `references/` and `templates/` assets into self-contained client bundles.
- **Extensionless & `.txt` license templates:** `resolveSharedAsset` (lines 87–127) and `readNormalizedFileBuffer` (lines 54–61) handle arbitrary text extensions (including extensionless `MIT`, `NOTICE`, `.txt`) by normalizing BOM and CRLF→LF, and `collectDirectoryFiles` (lines 75–85) recursively bundles subdirectories.
- **Bundler caveats:**
  1. `SHARED_REF_RX` only matches `[A-Za-z0-9_./-]+` (characters like `+` or spaces truncate, and trailing periods directly after bare paths in prose would be captured — keep references inside `[...](../../templates/licenses/...)` or backticks without trailing dots).
  2. `SHARED_REF_RX` rewriting (`../../kind/rel` → `kind/rel`) runs only on `SKILL.md` (line 177); `.md` files inside `references/` must use standard relative links (`../templates/licenses/...`).
  3. `checkLinks` (`src/checks/links.mjs`, lines 233–250) skips heading checks for non-`.md` targets and directories while still confirming file existence.

### 4. Test Assertions Tied to the 6-Skill Topology
- Only `test/export-and-skills.test.mjs` hardcodes the 6-skill list and template inventory:
  - `EXPECTED_TEMPLATES` (lines 18–35, 16 template paths).
  - `MODEL_INVOKED_SKILLS`, `USER_INVOKED_SKILLS`, `ALL_SKILLS` (lines 133–140).
  - `describe('6 specialized skills ...')` (line 181) and `assert.equal(summary.skills.length, 6)` (line 285).
- Other test suites (`cli-core`, `docs-checks`, `adr-and-governance`, `profiles-and-adapters`, `compliance-packs`) have no hardcoded skill counts.

## References
- [Stage 1 Reframe Gate & Scope Locks](reframe-gate.md)
- [ADR-0001: Deterministic `doc-guard` CLI Architecture & Check Surface](../../adr/0001-doc-guard-cli-architecture.md)
- [ADR-0002: Skill Set Topology, Invocation Budget & Multi-Client Packaging](../../adr/superseded/0002-skill-topology-and-packaging.md)
