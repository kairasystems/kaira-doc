---
name: docs-drift-auditor
description: "Run read-only pull-request and branch documentation-drift, freshness, link, ADR immutability, and governance audits via doc-guard. Use when reviewing PRs or auditing doc health; do NOT use to rewrite production code, edit accepted ADRs, or fabricate unrun checks."
license: MIT
compatibility: "Node.js >=20 for doc-guard CLI; portable across Antigravity, Claude Code, Gemini CLI, and GitHub Copilot."
metadata:
  version: "0.1.0"
  category: "documentation-audit"
  tags: "audit,drift,doc-guard,pr-review,freshness"
---

# Docs Drift Auditor

Perform deterministic, **read-only** verification of documentation drift, freshness ratchets, relative links, ADR immutability, advisory file budgets, and governance locks on branches or pull requests.

## When to Use (Positive Triggers)

- Reviewing a PR or feature branch for stale docs, broken links/anchors, Diátaxis violations, or missing Tier × Mode artifacts.
- Auditing whether code or API changes introduced documentation drift relative to `--base <ref>`.

## When NOT to Use & Guardrails

- **Strictly read-only:** Never auto-rewrite production code, weaken `CONSTRAINTS.md`, or silently silence checks.
- **Never fabricate verification:** Report only commands, exit codes, and findings actually observed in tool output.
- **Never duplicate SAST or code anti-cheat:** Hand deep code/history scanning to `kaira-audit` and shortcut scanning to `floor-guard.mjs`.

## Workflow

1. **Inspect environment & adapters:** Run `doc-guard doctor --format json` and review [Detection Rules](../../references/detection.md) to verify configured `mode`, `tier`, detected languages, and available adapters (`markdownlint-cli2`, `vale`, `lychee`, `zizmor`, `actionlint`, `oasdiff`).
2. **Run branch-scoped verification:** Execute:
   - `doc-guard check --base <base-ref> --no-doctests --format json` on untrusted PRs/third-party checkouts outside an isolated sandbox (since native doctests and `require: ["doctest"]` execute repository test/build commands), or omit `--no-doctests` inside a trusted/sandboxed checkout (escalates freshness warnings to errors only on touched files and enforces `Accepted` ADR body immutability).
   - For scheduled repo-wide freshness audits, run `doc-guard check --strict-freshness --no-doctests` on untrusted checkouts (or omit `--no-doctests` inside a trusted/sandboxed checkout).
3. **Report prioritized findings:** Group results by severity (`error`, `warning`, `skipped`), citing exact `ruleId`, `file`, `line`, and remediation (including `doc-guard` `license/*` findings; delegate transitive SCA and per-file SPDX crawling to `kaira-audit scan --profile deep`).

## Sibling Ecosystem Handoffs

- **Code Security & Git Forensics:** Hand off to `kaira-audit scan --profile fast` (PR baseline), `kaira-audit scan --profile deep` (SAST/SCA/PII/SPDX), or `kaira-audit scan --profile forensics` (Git-history secrets/bloat) whenever code vulnerabilities or history leaks are in scope.
- **Visual PR Walkthroughs:** Hand off to `archify` or `archify-pr` when a PR introduces material architectural, flow, or schema changes that benefit from visual diagrams.
- **Anti-Cheating Floor Gate:** Pair with `floor-guard.mjs` (`kaira-kit`) to verify zero new suppressions, stubs, or skipped tests alongside documentation checks.
