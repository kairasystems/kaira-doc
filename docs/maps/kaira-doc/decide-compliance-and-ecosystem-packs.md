# Decision Ticket: Decide EU CRA / SOC 2 Packs, 7-Language Profiles & Sibling Seams

- **Type:** `grill` (HITL)
- **Status:** Decided (2026-12-09)
- **Output Target:** `docs/adr/0004-compliance-packs-and-language-seams.md`

## Context

The user locked the full progressive-disclosure matrix: 3 modes (`oss`, `commercial`, `open-core`), Tiers 1–3, all 7 language ecosystems (`typescript`, `python`, `rust`, `go`, `csharp`, `java`, `cpp`), opt-in EU CRA (2026–2027) & SOC 2 Type II packs, and clean seams to `kaira-audit` and `archify` / `archify-pr`.

## Key Questions & Contrasting Shapes to Resolve

1. **Opt-In Compliance Pack Structure (EU CRA + SOC 2 Type II):**
   - Exact file layout and `doc-guard` verification rules for the CRA Art. 2 Scope Gate, Art. 14 24h/72h/14d–1m ENISA SRP runbook, Annex VII release dossier manifest (10-year WORM retention linkage), July 2026 CISA SBOM Minimum Elements + EUVD/VEX checks, and SOC 2 CC6–CC8 PR/evidence checklists.
   - Ensuring compliance checks stay strictly opt-in (`--compliance cra,soc2` or manifest flag) so Tier-1/OSS projects experience zero friction.
2. **7-Language Profile Contract (`references/lang-*.md`):**
   - Canonical metadata schema per language profile: layout rules, inline doc standard, API generator, executable doctest command, breaking-diff tool, OIDC publishing baseline, and internal-service delta.
3. **Runtime Handoff Contracts to Sibling Tools:**
   - Exact CLI/skill handoff patterns when `docs-drift-auditor` or `repo-security-hardener` detects code/SAST/Git-history gaps (`kaira-audit scan --profile ...`) or complex architecture visualization needs (`archify` / `archify-pr`).

## Prerequisites

- `Decide Deterministic doc-guard CLI Architecture & Check Surface`
- `Decide Skill Set Topology, Invocation Budget & Multi-Client Packaging`
- [Master Synthesis Handbook §6–7, §10–11](../../research/2026-documentation-engineering-synthesis.md)

## Resolution

Locked in [ADR-0004: EU CRA / SOC 2 Compliance Packs, 7-Language Profiles & Sibling Seams](../../adr/0004-compliance-packs-and-language-seams.md):

- **Opt-In Compliance Packs (Shape 1):** `compliance: []` by default (`doc-guard init` never auto-enables compliance packs; explicit `.doc-guard.json` or `--compliance cra,soc2` opt-in). When enabled, `doc-guard check` deterministically validates `cra` (Art. 2 scope gate, Art. 14 24h/72h/14d–1m ENISA SRP `internal` runbook, `threat-model.md`, Annex VII manifest with 10-year WORM URI + EOL date, and July 2026 CISA SBOM Minimum Elements + EUVD/VEX metadata when configured) and `soc2` (PR template change-control fields, `CODEOWNERS` locks, `docs/runbooks/` `last_tested` cadence, and `soc2-control-map.md`), rejects internal compliance artifacts on `oss` / `open-core` public planes, and marks all templates as non-legal-counsel engineering resources.
- **7-Language Profile Contract (Shape 1):** Plugin-root `references/lang-{typescript,python,rust,go,csharp,java,cpp}.md` (+ `references/detection.md`) serve as the single canonical source of truth with YAML frontmatter (`language`, `manifests`, `doctest_cmd`, `api_diff_tool`, `sbom_tool`, `oidc_registry`) parsed by `doc-guard` and concise Markdown guidance read by skills.
- **Runtime Sibling Seams (Option A):** `doc-guard doctor` probes `kaira-audit` and `floor-guard.mjs` without failing standalone installs; `doc-guard check` never shells out to `kaira-audit`; `docs-drift-auditor` and `repo-security-hardener` emit explicit `kaira-audit scan`, `archify` / `archify-pr`, and `floor-guard.mjs` handoffs on trigger with zero mutations to external `kaira-kit` files.
