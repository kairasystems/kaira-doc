# ADR-0004: EU CRA / SOC 2 Compliance Packs, 7-Language Profiles & Sibling Seams

- **Status:** Accepted
- **Date:** 2026-12-09 · **Deciders:** Repository Owner (HITL Frontier Grill) · **Supersedes:** None

## Context & Decision Drivers

- `GLOSSARY.md` §2 (*Advisory Context vs. Enforced Controls*), §3 (*One Canonical Source Per Fact*), §8 (*Repository Mode*), §9 (*Maturity Tier*), and §10 (*Information Plane Isolation & Leak Boundary*) require deterministic compliance and language-profile enforcement without leaking Tier-3 bureaucracy onto Tier-1 repositories or duplicating normative profiles across files.
- `ADR-0001` locks `doc-guard` to 4 subcommands (`check`, `init`, `adr`, `doctor`) and isolates AST/SAST/SCA and Git-history forensics to `kaira-audit`.
- `ADR-0002` establishes plugin-root `references/` and `templates/` as the Single Source of Truth (SSoT) bundled into cross-client distributions via `scripts/export-skills.mjs`.
- `ADR-0003` enforces `audience: internal` on operational runbooks and `bannedTerms` plane-isolation scanning across `commercial` and `open-core` repositories.

## Considered Options

### 1. Opt-In Compliance Pack Structure (EU CRA + SOC 2 Type II)
- **Shape 1 (Selected): Manifest-Gated Opt-In Packs + Deterministic Checks** — compliance stays `[]` by default; when explicitly enabled (`compliance` in `.doc-guard.json` or `--compliance cra,soc2`), `doc-guard check` deterministically validates CRA Art. 2 scope documentation, Art. 14 ENISA SRP runbook fields, Annex VII release dossier manifests, July 2026 CISA SBOM Minimum Elements + EUVD/VEX metadata, SOC 2 CC6–CC8 PR/lock/drill evidence, and plane isolation.
- **Shape 2 (Rejected): Checklist-Only Advisory Templates** — scaffolds compliance Markdown templates and checks file presence only, leaving SBOM fields, Annex VII manifest structure, and PR change-control fields to manual or LLM review. Rejected because it violates `GLOSSARY.md` §2 (*Advisory Context vs. Enforced Controls*).

### 2. 7-Language Profile Format
- **Shape 1 (Selected): Hybrid YAML Frontmatter + Lean Markdown Guide (`references/lang-*.md`)** — one canonical file per language at plugin root whose structured YAML frontmatter is parsed directly by `doc-guard` (`init`, `doctor`, doctest runner discovery) while skills consume the concise prose body.
- **Shape 2 (Rejected): Split JSON Registry (`profiles.json`) + Prose Guides (`references/lang-*.md`)** — simplifies CLI parsing via `JSON.parse`, but splits normative language facts and verification commands across two files, violating `GLOSSARY.md` §3 (*One Canonical Source Per Fact*).

### 3. Runtime Sibling Tool Handoffs (`kaira-audit`, `archify`, `kaira-kit`)
- **Option A (Selected): Advisory Handoffs + `doc-guard doctor` Probing (Zero Hard Coupling)** — `doc-guard check` stays fast and self-contained without spawning sibling CLIs; `doc-guard doctor` probes availability; `docs-drift-auditor` and `repo-security-hardener` emit explicit handoff invocations when code/SAST/forensics or interactive diagramming triggers fire.
- **Option B (Rejected): Optional `--with-audit` Subprocess Chaining** — spawns `kaira-audit` from `doc-guard check` and merges SARIF streams, coupling `doc-guard` flags and schemas to `kaira-audit` release versions.

## Decision

1. **Opt-In Compliance Pack Architecture (Shape 1):**
   - **Zero Tier-1 Friction:** Compliance checks remain strictly opt-in (`compliance: []` default in `.doc-guard.json`, overridable via `--compliance cra,soc2`). `doc-guard init` never auto-enables compliance packs.
   - **`cra` Pack (EU Cyber Resilience Act 2026–2027):** When enabled, `doc-guard check` deterministically verifies:
     - `docs/compliance/cra-scope-and-conformity.md` documenting the Art. 2 remote-data-processing / distributed-software applicability gate and product classification.
     - `docs/runbooks/cra-reporting.md` covering the Art. 14 24h / 72h / 14d–1m ENISA Single Reporting Platform (SRP) escalation workflow, governed by `ADR-0003` runbook invariants (`audience: internal`, `owner`, `last_tested`, `alert_ids`).
     - `docs/security/threat-model.md` presence and freshness.
     - `docs/compliance/annex-vii-manifest.json` containing release Git commit SHA, SBOM URI, 10-year WORM retention linkage URI, and published support/security-update EOL date.
     - When an SBOM path is configured, structural validation of CycloneDX or SPDX JSON against the **July 2026 CISA Minimum Elements** (*SBOM Author*, *Generation Context*, *Format Name/Version*, *Component Producer*, *pURL/CPE*, *Cryptographic Hash + Algorithm*, and *SPDX License* allowing explicit `unknown`) plus EUVD/VEX tracking metadata.
   - **`soc2` Pack (SOC 2 Type II CC6–CC8):** When enabled, `doc-guard check` deterministically verifies:
     - `.github/PULL_REQUEST_TEMPLATE.md` contains required change-control fields (linked change ticket, risk/security impact assessment, rollback plan).
     - `.github/CODEOWNERS` enforces required last-match governance locks (`ADR-0003`).
     - `docs/runbooks/` operational and IR/DR runbooks satisfy `last_tested` drill cadence invariants.
     - `docs/compliance/soc2-control-map.md` maps CC6–CC8 controls to repository/CI evidence pointers.
   - **Information Plane Isolation & Non-Counsel Boundary:** `doc-guard check` rejects internal compliance surfaces (`docs/compliance/`, `docs/runbooks/cra-reporting.md`, `docs/security/threat-model.md`) inside `oss` repositories or `open-core` public planes. Every compliance template and reference carries an explicit engineering-only, non-legal-counsel disclaimer.

2. **7-Language Profile Contract (Shape 1):**
   - Plugin-root `references/detection.md` and `references/lang-{typescript,python,rust,go,csharp,java,cpp}.md` act as the single canonical source of truth for all 7 ecosystems.
   - Each `references/lang-<id>.md` file begins with a deterministic YAML frontmatter schema parsed by `doc-guard` (`init` detection, `doctor` diagnostics, and native doctest adapter discovery):
     - `language`: canonical identifier (`typescript` | `python` | `rust` | `go` | `csharp` | `java` | `cpp`)
     - `manifests`: list of repository manifest globs/filenames for detection
     - `doctest_cmd`: canonical executable doc-test command(s)
     - `api_diff_tool`: canonical API/ABI breaking-change gate
     - `sbom_tool`: ecosystem SBOM generator/command
     - `oidc_registry`: 2025–2026 OIDC trusted-publishing target
   - Each profile's Markdown body stays concise and covers: canonical layout, inline doc standard, API reference generator and hosting, native executable doctest workflow, linters and breaking-diff gate, OIDC publishing baseline, and internal-service delta.

3. **Runtime Sibling Handoff Contract (Option A):**
   - `doc-guard doctor` probes `PATH` / environment for `kaira-audit` and `floor-guard.mjs` and reports availability without failing standalone `kaira-doc` installations.
   - `doc-guard check` never spawns `kaira-audit` directly, keeping verification fast, deterministic, and dependency-free.
   - Skills emit explicit runtime handoff commands when triggers cross ecosystem seams:
     - **`kaira-audit`:** `docs-drift-auditor` and `repo-security-hardener` recommend `kaira-audit scan --profile fast|deep|forensics` whenever deep AST/SAST/SCA vulnerability scanning, Git-history secret/bloat forensics, or general code-level PII/SPDX auditing is needed.
     - **`archify` / `archify-pr`:** `diataxis-doc-writer`, `adr-architect`, and `docs-drift-auditor` hand off to `archify` or `archify-pr` when interactive HTML/SVG/WebM architecture diagrams, Explainers, or PR walkthroughs are requested beyond plain-text Git Mermaid.
     - **`kaira-kit`:** `kaira-doc` stays decoupled and makes zero edits to external `kaira-kit` files; `docs-drift-auditor` notes `floor-guard.mjs` for code-level anti-cheating verification alongside `doc-guard check`.

## Consequences

- **Positive:** Preserves zero Tier-1/OSS compliance friction while giving commercial and regulated teams deterministic CRA/SOC 2 gate coverage; eliminates dual-file profile drift across all 7 languages; keeps `doc-guard` standalone and loosely coupled to sibling tools.
- **Negative:** `doc-guard`'s YAML frontmatter parser (`ADR-0003`) must parse list and string fields cleanly for `references/lang-*.md`, and compliance SBOM validation requires targeted fixture tests for both CycloneDX and SPDX schemas.
- **Follow-up actions:** Graduate all cleared `## Fog` work into Stage 4 vertical implementation slices on `docs/maps/kaira-doc.md` and begin Slice 1 with `tdd-seams`.

## Security, Privacy & Compliance Impact

- Enforcing `audience: internal` and rejecting `docs/compliance/`, `docs/runbooks/cra-reporting.md`, and `docs/security/threat-model.md` on `oss` or `open-core` public planes prevents accidental leakage of threat models, incident contacts, and audit mappings.
- Deterministic validation of CRA Art. 14 reporting runbooks, Annex VII dossier manifests (10-year WORM linkage), July 2026 CISA SBOM Minimum Elements, and SOC 2 CC6–CC8 PR/lock/drill evidence closes the gap between prose checklists and verifiable CI gates without claiming legal counsel.

## References

- [GLOSSARY.md](../../GLOSSARY.md)
- [Master Synthesis Handbook §6–7, §10–11](../research/2026-documentation-engineering-synthesis.md)
- [Survey: Sibling Ecosystem Seams](../maps/kaira-doc/survey-kaira-ecosystem-seams.md)
- [Decision Ticket: Decide EU CRA / SOC 2 Packs, 7-Language Profiles & Sibling Seams](../maps/kaira-doc/decide-compliance-and-ecosystem-packs.md)
- [ADR-0001: Deterministic `doc-guard` CLI Architecture & Check Surface](0001-doc-guard-cli-architecture.md)
- [ADR-0002: Skill Set Topology, Invocation Budget & Multi-Client Packaging](0002-skill-topology-and-packaging.md)
- [ADR-0003: Lifecycle Record Schemas, Archiving ADRs & Template Contracts](0003-lifecycle-records-and-template-contracts.md)
