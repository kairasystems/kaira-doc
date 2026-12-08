# Stage 1 Reframe Gate & Scope Locks

- **Type:** `reframe` (HITL)
- **Status:** Decided (2026-12-09)

## Locked Product Shape & Boundaries

1. **Product Shape — Shape A: Hybrid Antigravity Plugin + Zero-Dependency Node.js (`>=20`) `doc-guard` CLI + Canonical Master Playbook**
   - Combines progressive-disclosure `SKILL.md` workflows and curated templates with a deterministic zero-dependency Node.js `>=20` ESM `doc-guard` CLI for CI and pre-merge verification.
   - Reference playbook: [2026-documentation-engineering-synthesis.md](../../research/2026-documentation-engineering-synthesis.md).
2. **Ecosystem Seam & ADR Lifecycle — Seamless Kaira Composition + Archiving ADR Model**
   - `kaira-doc` owns documentation, lifecycle-controlled engineering records, and repository governance hygiene (`Compose, don't compete`).
   - Superseded ADRs move intact to `docs/adr/superseded/` with bidirectional `Superseded by ADR-YYYY` / `Supersedes ADR-XXXX` headers—preventing active agent search pollution while preserving immutable SOC 2 / ISO 27001 / EU CRA audit trails.
   - Deep AST/SAST/SCA/Git-history forensics delegate to `kaira-audit`; interactive HTML/SVG/PR visual diagrams delegate to `archify` / `archify-pr` (with Git-tracked Mermaid as the lightweight baseline).
3. **Scope Matrix — Full Matrix via Progressive Disclosure**
   - Mode-aware across `oss`, `commercial`, and `open-core`.
   - Trigger-gated across `Tier 1` (Solo/MVP), `Tier 2` (Active Community/SaaS), and `Tier 3` (Foundation/Regulated Enterprise).
   - Language-aware across all 7 ecosystems (`typescript`, `python`, `rust`, `go`, `csharp`, `java`, `cpp`) offloaded to on-demand `references/lang-*.md` profiles, plus opt-in **EU CRA (2026–2027) & SOC 2 Type II** compliance packs.
4. **Language Strategy — 100% English Repository Artifacts**
   - All repository files (`README.md`, `GLOSSARY.md`, `SKILL.md`, `doc-guard`, templates, research synthesis, Horizon Map, ADRs) are authored in English for international publication alongside `kaira-kit` and `kaira-audit`.

## Verified Domain Vocabulary (Carryover vs. Analogies That Break)

1. **5-Layer Governance & Advisory-vs-Enforced Split:** Separates code/schemas, product docs, lifecycle records, platform enforcement, and compliance evidence alongside an advisory AI lane. *Breaks:* Treating prose instructions in `AGENTS.md` or `SKILL.md` as deterministic security or quality gates without CI/`doc-guard`/`CODEOWNERS` backing.
2. **Page-Level Diátaxis Purity vs. Lifecycle Records:** Enforces one quadrant (`Tutorial`, `How-to`, `Reference`, `Explanation`) per product doc page while routing runbooks, postmortems, ADRs, RFCs, and compliance logs to dedicated record lifecycles. *Breaks:* Forcing operational playbooks into Diátaxis how-tos, or scaffolding four empty top-level quadrant folders in a Tier-1 repo.
3. **Archiving ADR Lifecycle (`docs/adr/` + `docs/adr/superseded/`):** Preserves immutable historical decisions intact while isolating retired patterns from active agent discovery. *Breaks:* Deleting superseded ADRs destroys working-tree audit trails, while leaving obsolete ADRs mixed in `docs/adr/` poisons agent context.
4. **Non-Inferability Rule for Standing Context (`AGENTS.md`):** Restricts always-on instruction files to concise (≤100–150 lines) static facts an agent cannot infer from code or public docs (supported by early-2026 ETH Zurich findings). *Breaks:* Auto-generating sprawling codebase summaries that degrade task accuracy (~3%), raise token costs (~20%), and bust KV prompt-prefix caches.
5. **Information Plane Isolation & Leak Boundary:** Separates public/customer documentation from internal operational/security planes (`runbooks`, `threat-model`, `compliance`). *Breaks:* Relying on conditional Markdown blocks inside a public repo for sensitive commercial docs exposes confidential material to raw Git clones and AI context windows.
6. **Continuous Build-Context SBOM & Provenance:** Generates CycloneDX/SPDX SBOMs + Sigstore/Artifact Attestations per CI build alongside 40-char SHA-pinned least-privilege Actions. *Breaks:* Quarterly one-off SBOMs or `@v4` mutable tags fail same-day EUVD/CVE impact queries and expose supply-chain pipelines.
7. **Trigger-Gated Tier Escalation (`Tier 1 → 2 → 3`):** Escalates documentation and governance controls only when a concrete trigger fires (external contributor, paying customer, multi-team scale, audit/CRA scope). *Breaks:* Applying Tier-3 enterprise ceremony to a Tier-1 MVP creates abandoned zombie governance.
