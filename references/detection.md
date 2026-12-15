# Repository Detection & Adapter Discovery Rules

This guide is the single canonical explanation of how `doc-guard` detects repository languages, classifies governance baselines, and discovers optional external adapters.

## 1. Language Auto-Detection (SSoT via `references/lang-*.md`)

- `doc-guard init` and `doc-guard doctor` read the YAML frontmatter `manifests` lists directly from the 8 canonical language profiles:
  - [JavaScript / Node.js ESM](./lang-javascript.md) (`javascript`)
  - [TypeScript](./lang-typescript.md) (`typescript`)
  - [Python](./lang-python.md) (`python`)
  - [Rust](./lang-rust.md) (`rust`)
  - [Go](./lang-go.md) (`go`)
  - [C# / .NET](./lang-csharp.md) (`csharp`)
  - [Java](./lang-java.md) (`java`)
  - [C / C++](./lang-cpp.md) (`cpp`)
- Scanning traverses the repository root and subdirectories up to depth `2` (supporting monorepos such as `apps/web/package.json` or `services/api/Cargo.toml`) while honoring `.docguardignore` and `.kaira/ignore` and skipping build/vendor directories (`.git`, `node_modules`, `target`, `dist`, `build`, `bin`, `obj`, `.venv`, `venv`, `coverage`).
- Detected languages are returned in deterministic sorted order. Passing `--languages <lang,...>` to `doc-guard init` overrides auto-detection and validates each identifier against the 8 canonical profiles.

## 2. Mode & Maturity Tier Heuristics

- **Repository Mode (`oss` | `commercial` | `open-core`):**
  - Default is `oss` (public OSI-licensed software).
  - Use `commercial` for proprietary products, internal services, or compliance-regulated offerings (`--compliance cra,soc2` stays opt-in and is never auto-enabled by `init`).
  - Use `open-core` when a public core coexists with commercial extensions, enforcing strict plane isolation (`bannedTerms`).
- **Maturity Tier (`1` | `2` | `3`):**
  - **Tier 1:** Solo OSS or MVP — minimal trust, security contact, and build verification.
  - **Tier 2:** Active library or growing SaaS — structured Diátaxis docs, `CODEOWNERS`, ADRs, doc-tests, and freshness tracking.
  - **Tier 3:** Regulated enterprise or foundation OSS — threat models, CAB/PR templates, drill-tested runbooks, and compliance packs.

## 3. Optional External Adapters & Native Doc-Test Discovery

- `doc-guard doctor` and `doc-guard check` probe `PATH` (plus `node_modules/.bin` and `.venv/bin` when `--local-bins` is passed) for 10 optional adapters (`markdownlint-cli2`, `rumdl`, `vale`, `cspell`, `lychee`, `zizmor`, `actionlint`, `pinact`, `reuse`, `oasdiff`) as well as the native `doctest_cmd` binaries declared in each active language profile.
- Missing optional tools emit normalized findings with `status: "skipped"` and exit `0`.
- Passing `--require <tool,...>` (or configuring `require` in `.doc-guard.json`) fails closed (`exit 1`) when a required external adapter or `doctest:<lang>` runner is unavailable.
- Sibling tools (`kaira-audit` and `floor-guard.mjs`) are probed by `doc-guard doctor` for operator visibility without coupling `doc-guard check` to their execution.
