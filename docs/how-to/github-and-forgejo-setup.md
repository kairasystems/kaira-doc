---
diataxis: how-to
owner: "@mikaodell"
last_reviewed: "2026-12-15"
audience: public
review_cadence_days: 90
---

# How to Configure `kaira-doc` for GitHub and Forgejo

This guide shows how to run `doc-guard` CI workflows, pull-request checklists, issue templates, and `CODEOWNERS` protections on both GitHub (`.github/`) and Forgejo (`.forgejo/`).

## 1. Pin CI Workflows on GitHub and Forgejo

`doc-guard` enforces strict workflow supply-chain hygiene on `.github/workflows/*.yml`:

- Every `uses:` reference must pin a full 40-character commit SHA (never mutable tags like `@v4`).
- Workflows must declare explicit least-privilege `permissions` (for example `permissions: contents: read`) and never `write-all`.
- Avoid interpolating untrusted event fields directly inside `run:` blocks.

Mirror the same hardened configuration across [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) and [`.forgejo/workflows/ci.yml`](../../.forgejo/workflows/ci.yml):

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1

      - name: Setup Node.js 20
        uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: "20"

      - name: Run test suite
        run: node --test

      - name: Run doc-guard checks
        run: node bin/doc-guard.mjs check
```

Keep [`.github/dependabot.yml`](../../.github/dependabot.yml) enabled so `github-actions` SHA pins receive automated weekly updates.

## 1b. Consume the Official Composite GitHub Action

Consumer repositories can run `kaira-doc` in one step using the root [`action.yml`](../../action.yml) (pinned to a full 40-character release commit SHA) with SARIF 2.1.0, inline annotations, and `$GITHUB_STEP_SUMMARY`:

```yaml
- name: Run Kaira Doc
  uses: kairasystems/kaira-doc@<40-char-release-sha>
  with:
    compliance: osps
    sarif-file: .kaira/reports/doc.sarif.json
    annotations: "true"
    step-summary: "true"
```

## 2. Protect Governance Paths in `CODEOWNERS`

Keep protected lock entries **last** in [`.github/CODEOWNERS`](../../.github/CODEOWNERS) because `CODEOWNERS` uses last-match-wins semantics. Place `.forgejo/` ownership rules before the final governance lock block:

```text
/.forgejo/ @mikaodell
/.forgejo/workflows/ @mikaodell

# Governance locks (last-match wins)
/.github/ @mikaodell
/.github/workflows/ @mikaodell
/.docguardignore @mikaodell
/AGENTS.md @mikaodell
/CLAUDE.md @mikaodell
/GEMINI.md @mikaodell
/skills/ @mikaodell
```

For larger teams, manage area owners in `.github/areas.yaml` and regenerate `CODEOWNERS` using `templates/scripts/compile-codeowners.mjs`.

## 3. Maintain Native Issue & PR Templates on Both Forges

Forgejo supports `.forgejo/` natively alongside GitHub's `.github/` directory:

- **Pull Requests:** Keep [`.github/PULL_REQUEST_TEMPLATE.md`](../../.github/PULL_REQUEST_TEMPLATE.md) and [`.forgejo/PULL_REQUEST_TEMPLATE.md`](../../.forgejo/PULL_REQUEST_TEMPLATE.md) aligned with `node --test`, `node bin/doc-guard.mjs check`, and `agy plugin validate --strict --json .`.
- **Issue Forms:** Maintain structured YAML forms (`bug_report.yml`, `feature_request.yml`, and `config.yml`) under both `.github/ISSUE_TEMPLATE/` and `.forgejo/ISSUE_TEMPLATE/`, disabling blank issues and linking directly to [SECURITY.md](../../SECURITY.md) for private vulnerability reports.

## 4. Push Changes to Both Remotes

When `origin` points to Forgejo and `github` points to GitHub, verify CI readiness locally before pushing to both remotes:

```sh
node --test
node bin/doc-guard.mjs check --strict-freshness
git push origin main
git push github main
```
