---
diataxis: explanation
owner: "@mikaodell"
last_reviewed: "2026-12-09"
audience: public
review_cadence_days: 90
---

# Architecture & Governance Rationale

This document explains why `kaira-doc` separates deterministic CLI enforcement from AI authoring workflows, enforces Tier × Mode ceremony boundaries, and keeps ADR history immutable.

## Deterministic Verification vs. Agent Authoring

LLMs excel at drafting prose, structuring tutorials, and refactoring explanations, but probabilistic models should not be the final judge of whether a link resolves, a workflow action is pinned to a 40-character SHA, or a license matches an SPDX expression.

`kaira-doc` splits these responsibilities cleanly:

- **Deterministic Engine (`doc-guard`):** Zero-dependency Node.js checks validate structural invariants with repeatable exit codes (`0`, `1`, `2`) and CI-native `text`, `json`, and `sarif` outputs.
- **Progressive-Disclosure Skills (`skills/`):** Seven `agentskills.io` workflows guide human-directed or model-invoked authoring (`diataxis-doc-writer`, `docs-drift-auditor`, `repo-bootstrapper`, `adr-architect`, `release-changelog-curator`, `repo-security-hardener`, `license-advisor`) while loading deep references from `references/` and `templates/` only when needed.

## Tier × Mode Anti-Ceremony Gating

Applying enterprise governance to a small utility repository causes documentation fatigue and stale boilerplate. Conversely, shipping an open-core or commercial product without runbooks, license boundaries, or `CODEOWNERS` locks creates operational and legal risk.

`kaira-doc` models repository ceremony along two axes:

- **Mode (`oss`, `open-core`, `commercial`):** Separates public-community artifacts (`LICENSE`, `CODE_OF_CONDUCT.md`, `GOVERNANCE.md`) from internal operational records (`docs/runbooks/`, `docs/postmortems/`) and prevents internal hostnames or `ee/` licensing boundaries from leaking onto public planes.
- **Tier (`1`, `2`, `3`):** Scales obligations progressively. Tier 1 requires only core root files and flat `docs/`, Tier 2 introduces Diátaxis quadrants, `CONTRIBUTING.md`, `CODEOWNERS`, and ADRs, and Tier 3 adds RFCs or postmortem/security baselines. Empty Diátaxis directories are rejected so structure grows strictly with real content.

## Immutable Archiving ADRs

Architecture Decision Records lose historical value if teams edit `Accepted` decisions in place to reflect newer preferences. `doc-guard` treats `Accepted` ADR bodies as append-only historical facts:

- Changes to an accepted decision require `doc-guard adr supersede <id> "<title>"`, which archives the superseded file into `docs/adr/superseded/`, updates bidirectional links, and regenerates `docs/adr/README.md`.
- Diff-scoped checks (`--base <ref>`) fail if an existing `Accepted` ADR body is modified in place without a proper supersession move.

## Single Source of Truth & Sibling Seams

All language profiles (`references/lang-*.md`), licensing data (`references/licensing/catalog.json`), compliance guidance (`references/compliance/`), and starter templates (`templates/`) live once at the plugin root. `scripts/export-skills.mjs` copies self-contained, symlink-free bundles into `.agents/`, `.claude/`, `.gemini/`, and `.github/` skill folders on demand so Windows and POSIX hosts behave identically.

Rather than duplicating adjacent tools, `kaira-doc` preserves strict boundaries with sibling plugins:

- **`kaira-kit` (`floor-guard.mjs`):** Owns code anti-cheating gates (suppressions, stubs, skipped tests) via [CONSTRAINTS.md](../../CONSTRAINTS.md).
- **`kaira-audit`:** Owns AST/SAST/SCA scanning and Git-history secret forensics.
- **`archify` / `archify-pr`:** Own interactive HTML/SVG/WebM architecture and pull-request walkthrough diagrams.
