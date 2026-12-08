# ADR-0003: Lifecycle Record Schemas, Archiving ADRs & Template Contracts

- **Status:** Accepted
- **Date:** 2026-12-09 · **Deciders:** Repository Owner (HITL Frontier Grill) · **Supersedes:** None

## Context & Decision Drivers

- `GLOSSARY.md` §4–6 separates Layer 2 product documentation (page-level Diátaxis purity) from Layer 3/5 lifecycle-controlled engineering records (`ADRs`, `RFCs`, `Runbooks`, `Postmortems`, `Deprecations`, `Compliance Evidence`) and defines the Archiving ADR Lifecycle (`docs/adr/` + `docs/adr/superseded/`).
- `ADR-0001` locks `doc-guard` to 4 subcommands (`check`, `init`, `adr`, `doctor`) and requires deterministic validation of frontmatter, staleness, ADR invariants, and `CODEOWNERS` without blocking unrelated PRs or leaking Tier-3 ceremony onto Tier-1 repositories.

## Considered Options

### 1. Frontmatter & Freshness Ratchet
- **Shape 1 (Selected): Tier-Gated Exclusive Discriminator + Diff-Scoped Freshness Ratchet** — Tier 1 requires only `diataxis` or `record_type`; Tier 2+ adds `owner`, `last_reviewed`, and `audience`; stale docs warn on full-repo PRs and block only when touched (`--base <ref>`) or under `--strict-freshness`.
- **Shape 2 (Rejected): Uniform Mandatory Frontmatter + Always-Blocking Freshness** — requires full metadata across all tiers and fails any PR whenever any document ages past cadence, creating high Tier-1 ceremony and unrelated-PR blocks.
- **Shape 3 (Rejected): Opt-In Frontmatter Only** — validates keys only when present, sacrificing deterministic Diátaxis purity and staleness enforcement.

### 2. Archiving ADR Metadata Format
- **Option A (Selected): MADR Header Bullets for ADRs + YAML Frontmatter for Other `docs/`** — matches `ADR-0001` and `ADR-0002` already in this repository; `doc-guard adr` parses header bullets, maintains `docs/adr/README.md`, and enforces `docs/adr/superseded/` moves and bidirectional links.
- **Option B (Rejected): Unified YAML Frontmatter on ADRs Too** — uses a single YAML parser across all Layer 2/3 docs, but requires migrating existing ADRs and adds YAML table noise to GitHub ADR rendering.

### 3. `.github/codeowners/areas.yaml` & `CODEOWNERS` Seam
- **Option A (Selected): Validate `CODEOWNERS` + Optional `areas.yaml` Drift in `doc-guard check` + Standalone Template Script** — preserves `ADR-0001`'s 4 subcommands; `doc-guard check` validates `CODEOWNERS` syntax/locks and flags drift when `.github/codeowners/areas.yaml` exists, paired with a standalone compiler script template.
- **Option B (Rejected): Drop `areas.yaml` Compiler; Validate Hand-Written `CODEOWNERS` Only** — avoids an extra template script, but loses single-source structured ownership generation for multi-team repositories.
- **Option C (Rejected): Amend `ADR-0001` to Add a 5th `doc-guard codeowners` Subcommand** — provides a first-class sync CLI, but expands the CLI surface locked in `ADR-0001`.

## Decision

1. **Frontmatter Schema & Freshness Ratchet (Shape 1):**
   - Governed Markdown pages under `docs/` (excluding `docs/adr/` and `docs/_includes/`) must declare YAML frontmatter with an **exclusive discriminator**: either `diataxis: tutorial | how-to | reference | explanation` (Layer 2) OR `record_type: rfc | runbook | postmortem | deprecation | compliance` (Layer 3/5) — never both.
   - **Tier 1:** requires only the discriminator (`diataxis` or `record_type`); `owner`, `last_reviewed`, `audience`, and `review_cadence_days` are optional (default cadence `180` days when `last_reviewed` is present).
   - **Tier 2+:** additionally requires `owner` (team or handle), `last_reviewed` (ISO `YYYY-MM-DD`), and `audience` (`public | internal | customer`), with optional `review_cadence_days` (default `90` days) and optional `tier_gate` (`1 | 2 | 3`).
   - **Freshness Ratchet:** When `today - last_reviewed > review_cadence_days`, `doc-guard check` emits a **warning** on full-repo PR runs (never blocking unrelated PRs), escalates to a blocking **error** under `--base <ref>` only when a touched/modified file is stale, and blocks across the whole repository only when `--strict-freshness` is explicitly passed (for example, in scheduled freshness audit crons).

2. **Archiving ADR Lifecycle Mechanics (Option A):**
   - ADRs in `docs/adr/NNNN-slug.md` and `docs/adr/superseded/NNNN-slug.md` use clean MADR 4.x header bullets (`- **Status:**`, `- **Date:** ... · **Deciders:** ... · **Supersedes:** ...`) rather than YAML frontmatter, matching `ADR-0001` and `ADR-0002`.
   - Valid statuses are `Proposed`, `Accepted`, `Rejected`, and ``Superseded by [ADR-YYYY](../YYYY-slug.md)``.
   - `doc-guard adr <new|supersede|index>` deterministically creates numbered ADRs, executes supersession (moves the prior ADR to `docs/adr/superseded/NNNN-slug.md`, updates only its `Status` header to ``Superseded by [ADR-YYYY](../YYYY-slug.md)``, writes ``Supersedes: [ADR-XXXX](superseded/XXXX-slug.md)`` in the new ADR), and regenerates `docs/adr/README.md` with separate **Active ADRs** and **Superseded Archive** tables.
   - `doc-guard check` verifies `docs/adr/README.md` index completeness, bidirectional `Supersedes` / `Superseded by` link integrity, zero `Superseded` files remaining in `docs/adr/`, and accepted-ADR body immutability on `--base <ref>` diffs.
   - **`kaira-kit` Alignment:** `kaira-doc` stays self-contained without coupling to `kaira-kit`, relying on `kaira-kit` Law 6 (*Compose, don't compete*) so `adr-architect` governs archiving ADRs cleanly.

3. **`CODEOWNERS` & Optional `areas.yaml` Seam (Option A):**
   - Preserves `ADR-0001`'s 4-subcommand CLI surface (`check`, `init`, `adr`, `doctor`).
   - `doc-guard check` validates `.github/CODEOWNERS` syntax, non-empty owners, and required last-match governance locks (`/.github/`, `/.github/workflows/`, `/AGENTS.md`, `/CLAUDE.md`, `/GEMINI.md`, `/skills/`).
   - When `.github/codeowners/areas.yaml` exists (minimal schema: `areas:` list of `{ path, owners, section }` ordered specific → broad, plus `locks:` list of `{ path, owners }` emitted last), `doc-guard check` deterministically compiles it in memory and flags drift if `.github/CODEOWNERS` diverges. Compilation is provided via a zero-dependency template script (`templates/scripts/compile-codeowners.mjs`) scaffolded by `repo-bootstrapper`.

4. **Tier Escalation & Template Contracts:**
   - **Diátaxis Directory Trigger:** Tier 1 keeps flat product-area pages under `docs/*.md` with `diataxis:` frontmatter. Tier 2+ introduces `docs/{tutorials,how-to,reference,explanation}/` **only for quadrants with ≥1 populated page** (never scaffolds empty quadrant folders).
   - **Alert-Bound Runbook Contract (`docs/runbooks/`):** Requires YAML frontmatter keys `record_type: runbook`, `owner`, `last_tested` (`YYYY-MM-DD`), `review_cadence_days` (default `90`), `alert_ids` (non-empty list), and `audience: internal` (rejected on public / open-core public planes). Body must include `Symptoms`, `Triage`, `Mitigation`, `Rollback`, and `Escalation` sections.
   - **Dual-Audience Changelog Contract:** `CHANGELOG.md` follows Keep a Changelog 1.1.0 + SemVer 2.0.0 (`open-core` tags entries `[OSS]` / `[Enterprise]`). For `commercial` and `open-core` external releases, customer-facing release notes are drafted onto a separate redacted surface stripping internal ticket IDs, hostnames, and customer names, verified by `doc-guard`'s `bannedTerms` leak gate.

## Consequences

- **Positive:** Tier 1 repositories adopt `doc-guard` with minimal ceremony while Tier 2+ gains deterministic freshness ratchets, alert-bound runbooks, and drift-checked ownership; existing ADRs remain intact with zero migration churn.
- **Negative:** `doc-guard` must maintain both a lightweight YAML frontmatter parser (for `docs/`) and an MADR header bullet parser (for `docs/adr/`), plus in-memory `areas.yaml` comparison logic.
- **Follow-up actions:** Lock the remaining frontier ticket (`Decide EU CRA / SOC 2 Packs, 7-Language Profiles & Sibling Seams`, `ADR-0004`) to specify compliance pack and 7-language profile schemas before Stage 4 slice handoff.

## Security, Privacy & Compliance Impact

- Enforcing `audience: internal` on `docs/runbooks/` and checking customer release notes against `bannedTerms` enforces Information Plane Isolation across `commercial` and `open-core` repositories.
- Validating `.github/CODEOWNERS` last-match locks and optional `areas.yaml` parity protects CI workflows, AI instruction files, and skill directories from unreviewed edits.
- Preserving immutable accepted ADRs and archived `docs/adr/superseded/` provenance alongside `last_reviewed` / `last_tested` timestamps supplies auditable change-management evidence for SOC 2 CC8 and EU CRA readiness.

## References

- [GLOSSARY.md](../../GLOSSARY.md)
- [Stage 1 Reframe Gate & Scope Locks](../maps/kaira-doc/reframe-gate.md)
- [Decision Ticket: Decide Lifecycle Record Schemas, Archiving ADRs & Template Contracts](../maps/kaira-doc/decide-lifecycle-records-and-template-contracts.md)
- [ADR-0001: Deterministic `doc-guard` CLI Architecture & Check Surface](0001-doc-guard-cli-architecture.md)
- [ADR-0002: Skill Set Topology, Invocation Budget & Multi-Client Packaging](0002-skill-topology-and-packaging.md)
