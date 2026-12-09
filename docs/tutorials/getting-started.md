---
diataxis: tutorial
owner: "@mikaodell"
last_reviewed: "2026-12-09"
audience: public
review_cadence_days: 90
---

# Tutorial: Getting Started with `doc-guard`

In this tutorial you will inspect a repository with `doc-guard doctor`, generate a configuration file, run your first documentation and governance verification pass, and record an Architecture Decision Record (ADR).

## Prerequisites

- Node.js `>=20.0.0` installed and on `PATH`.
- A Git repository cloned locally (for example, `kaira-doc`).

## Step 1: Inspect Your Environment

Run `doc-guard doctor` from the repository root to verify the Node runtime, configuration presence, detected languages, and optional external adapters:

```sh
node bin/doc-guard.mjs doctor
```

Expected output starts with the runtime check and detected profile:

```text
doc-guard doctor (Node v26.12.1, supported=true)
config (.doc-guard.json): present (mode=oss, tier=2)
```

## Step 2: Initialize a Configuration Baseline

In a repository without `.doc-guard.json`, run `doc-guard init` with your repository mode and maturity tier (for example, an open-source Tier 2 project):

```sh
node bin/doc-guard.mjs init --mode oss --tier 2
```

This auto-detects repository languages from `references/lang-*.md` and writes a BOM-free LF `.doc-guard.json` file.

## Step 3: Run Verification Checks

Execute `doc-guard check` to verify Tier × Mode artifacts, Markdown frontmatter, relative links, ADR invariants, `CODEOWNERS` locks, GitHub/Forgejo workflow pins, and license metadata:

```sh
node bin/doc-guard.mjs check --strict-freshness
```

A clean repository exits with code `0`:

```text
doc-guard: 0 error(s), 0 warning(s), 0 note(s), 6 skipped
```

Optional adapters (`markdownlint-cli2`, `vale`, `lychee`, `zizmor`, `actionlint`, `oasdiff`) are reported as `skipped` unless installed or explicitly required with `--require`.

## Step 4: Create an Architecture Decision Record

To record a new architectural decision without manually numbering files or editing the index, run:

```sh
node bin/doc-guard.mjs adr new "Adopt Deterministic Doc Checks"
```

This creates the next numbered MADR 4.x file under `docs/adr/` and regenerates `docs/adr/README.md`.

## Next Steps

- Configure CI and Forge templates with [GitHub & Forgejo Setup](../how-to/github-and-forgejo-setup.md).
- Look up every subcommand, flag, and rule ID in the [CLI & Configuration Reference](../reference/cli-and-config.md).
- Understand the design principles behind `kaira-doc` in [Architecture & Governance](../explanation/architecture-and-governance.md).
