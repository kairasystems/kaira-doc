# Decision Ticket: Decide Lifecycle Record Schemas, Archiving ADRs & Template Contracts

- **Type:** `grill` (HITL)
- **Status:** Decided (2026-12-09)
- **Output Target:** `docs/adr/0003-lifecycle-records-and-template-contracts.md`

## Context

The synthesis locks page-level Diátaxis purity (`diataxis:` frontmatter) and separates non-Diátaxis lifecycle records (`ADRs`, `RFCs`, `Runbooks`, `Postmortems`, `Deprecations`, `Compliance Evidence`). It also introduces the `docs/adr/` + `docs/adr/superseded/` archiving model and `.github/codeowners/areas.yaml` → `CODEOWNERS` generation.

## Key Questions & Contrasting Shapes to Resolve

1. **Frontmatter & Freshness Ratchet Contract:**
   - Exact required YAML frontmatter keys per artifact class (`owner`, `last_reviewed`, `review_cadence_days`, `diataxis` vs. `record_type`, `audience`, `tier_gate`) and how `doc-guard` validates staleness without blocking unrelated PRs.
2. **Archiving ADR Lifecycle Mechanics:**
   - Exact header format for `docs/adr/NNNN-slug.md`, `docs/adr/README.md` index structure, and `docs/adr/superseded/NNNN-slug.md` move/link validation rules (including whether to propose a tiny alignment update to `kaira-kit`'s `grill-domain` ADR note).
3. **Tier 1 → 2 → 3 Escalation & Template Contracts:**
   - Exact directory triggers for splitting `docs/` into Diátaxis quadrant folders vs. keeping flat product-area pages at Tier 1.
   - Schema for `.github/codeowners/areas.yaml` compiler, alert-bound runbook `last_tested` fields, and dual-audience `CHANGELOG.md` + redacted customer release notes.

## Prerequisites

- `Decide Deterministic doc-guard CLI Architecture & Check Surface`
- [Master Synthesis Handbook §3–5](../../research/2026-documentation-engineering-synthesis.md)

## Resolution

Locked in [ADR-0003: Lifecycle Record Schemas, Archiving ADRs & Template Contracts](../../adr/0003-lifecycle-records-and-template-contracts.md):

- **Frontmatter & Freshness Ratchet (Shape 1):** Governed `docs/` pages require an exclusive discriminator (`diataxis` OR `record_type`). Tier 1 requires only the discriminator (180-day default cadence if `last_reviewed` is present); Tier 2+ adds `owner`, `last_reviewed`, and `audience` (90-day default). Stale pages warn on full-repo PRs, block under `--base <ref>` only when touched, and block repo-wide only under `--strict-freshness`.
- **Archiving ADR Mechanics (Option A):** ADRs keep clean MADR 4.x header bullets (`Status`, `Date`, `Deciders`, `Supersedes`); `doc-guard adr <new|supersede|index>` maintains `docs/adr/README.md` (`Active ADRs` and `Superseded Archive` tables), moves superseded ADRs to `docs/adr/superseded/`, and enforces bidirectional links and accepted-body immutability. `kaira-doc` stays self-contained without coupling to `kaira-kit`.
- **`CODEOWNERS` & Optional `areas.yaml` Seam (Option A):** Preserves `ADR-0001`'s 4 subcommands; `doc-guard check` validates `.github/CODEOWNERS` syntax, non-empty owners, and last-match locks, flagging drift if `.github/codeowners/areas.yaml` exists (compiled via `templates/scripts/compile-codeowners.mjs`).
- **Tier Escalation & Template Contracts:** Tier 2+ exposes `docs/{tutorials,how-to,reference,explanation}/` only when populated (never empty folders); `docs/runbooks/` requires `record_type: runbook`, `owner`, `last_tested`, `alert_ids`, `audience: internal`, and `Symptoms`/`Triage`/`Mitigation`/`Rollback`/`Escalation` sections; dual-audience changelogs pair Keep a Changelog 1.1.0 `CHANGELOG.md` with redacted customer release notes verified by `bannedTerms`.
