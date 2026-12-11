---
name: diataxis-doc-writer
description: "Write or refactor product documentation in docs/ with strict page-level Diataxis quadrant purity, tier-gated frontmatter, and executable doctest verification. Use when authoring tutorials, how-to guides, reference pages, or explanations; do NOT use for ADRs, incident runbooks, postmortems, or production code edits."
license: MIT
compatibility: "Node.js >=20 for doc-guard CLI; portable across Antigravity, Claude Code, Gemini CLI, and GitHub Copilot."
metadata:
  version: "0.1.0"
  category: "documentation-authoring"
  tags: "diataxis,documentation,doctest,frontmatter,markdown"
---

# Diataxis Doc Writer

Author and refactor product learning and usage documentation (`docs/`) with strict **page-level Diátaxis quadrant purity**.

## When to Use (Positive Triggers)

- Creating or refactoring tutorials, how-to guides, API/CLI reference pages, or architectural explanation docs under `docs/`.
- Splitting mixed-quadrant pages (for example, separating a 40-row flag table out of a getting-started tutorial) and validating executable doctests.

## When NOT to Use & Guardrails

- **Do NOT author or supersede ADRs:** Hand off to `adr-architect` (`docs/adr/`).
- **Do NOT file operational runbooks as how-to guides:** Runbooks belong in `docs/runbooks/` with `record_type: runbook`, `audience: internal`, `alert_ids`, and drill timestamps.
- **Do NOT edit production application code** outside verified documentation examples or doc-test fixtures.
- **Never scaffold empty quadrant folders:** At Tier 1, keep flat `docs/*.md`; at Tier 2+, create `docs/{tutorials,how-to,reference,explanation}/` only when populated with at least one page.
- **Honor license honesty & boundaries:** Follow [Multi-Artifact Matrix](../../references/licensing/multi-artifact-matrix.md) for code-vs-docs boundaries (`CC-BY-4.0` vs. docs-as-code) and never label source-available or open-weights docs as `"open source"`.

## Workflow

1. **Detect stack & baseline:** Load [Detection Rules](../../references/detection.md) and inspect the active language profile (`lang-typescript`, `lang-python`, `lang-rust`, `lang-go`, `lang-csharp`, `lang-java`, or `lang-cpp` under `references/`).
2. **Pick one Diátaxis quadrant & skeleton:** Use the matching template:
   - [Tutorial](../../templates/diataxis/tutorial.md) (`diataxis: tutorial`) — teacher-led first success
   - [How-to Guide](../../templates/diataxis/how-to.md) (`diataxis: how-to`) — goal-oriented recipe
   - [Reference](../../templates/diataxis/reference.md) (`diataxis: reference`) — neutral, complete facts
   - [Explanation](../../templates/diataxis/explanation.md) (`diataxis: explanation`) — context, mental model, trade-offs
3. **Apply tier-gated frontmatter:** Declare exclusive `diataxis:` (never both `diataxis` and `record_type`). At Tier 2+, include `owner`, `last_reviewed` (`YYYY-MM-DD`), and `audience` (`public | internal | customer`).
4. **Verify deterministically:** Pass `--no-doctests` when auditing untrusted repositories/PRs outside an OS-enforced sandbox (ask before executing native doctests); on trusted checkouts run native doc-tests from the active language profile and `doc-guard check` (`--base <ref>` on branches) to confirm frontmatter, relative links, anchors, and freshness pass.

## Sibling Ecosystem Handoffs

- **Interactive Visual Diagrams & Explainers:** When a user requests interactive HTML/SVG/WebM architecture diagrams or multi-panel visual explainers beyond plain-text Git Mermaid, hand off to `archify` or `archify-pr`.
