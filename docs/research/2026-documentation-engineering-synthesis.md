# Gold-Standard Software Documentation, Governance & Compliance Engineering (2025–2026 Synthesis)

- **Document Type:** Canonical Cross-Model Synthesis & Engineering Reference
- **Compiled:** 2026-12-09
- **Evidence Markers:** `[C]` = Established industry consensus · `[E]` = Emerging or contested practice
- **Legal Disclaimer:** Compliance and licensing mappings (EU CRA, SOC 2 Type II, ISO/IEC 27001:2022, GDPR, DCO/CLA) provide engineering structure, not legal advice; applicability requires counsel and product-specific assessment.

---

## Table of Contents

1. [Cross-Model Provenance, Evidence Grading, Fact Corrections & Conflict Resolutions](#1-cross-model-provenance-evidence-grading-fact-corrections--conflict-resolutions)
2. [The 5-Layer Governance Architecture & Docs-as-Code Pipeline](#2-the-5-layer-governance-architecture--docs-as-code-pipeline)
3. [Diátaxis Page-Level Purity, Stop Boundaries & Engineering Record Lifecycles](#3-diátaxis-page-level-purity-stop-boundaries--engineering-record-lifecycles)
4. [Business-Model Governance (`oss` vs. `commercial` vs. `open-core`) & 24-Artifact Matrix](#4-business-model-governance-oss-vs-commercial-vs-open-core--24-artifact-matrix)
5. [Gold-Standard GitHub Repository Anatomy & `.github/` Engineering](#5-gold-standard-github-repository-anatomy--github-engineering)
6. [Seven Language Ecosystem Profiles & Executable-Doc Verification Matrix (2025–2026)](#6-seven-language-ecosystem-profiles--executable-doc-verification-matrix-20252026)
7. [Repository Security, Supply Chain & Release Automation](#7-repository-security-supply-chain--release-automation)
8. [AI-Ready Documentation, `AGENTS.md` Empirical Rules & Agent Threat Defense](#8-ai-ready-documentation-agentsmd-empirical-rules--agent-threat-defense)
9. [Right-Sizing Scalability Matrix (`Tier 1–3` × `Model`), Benchmarks, Anti-Patterns & Zero-to-Gold Blueprint](#9-right-sizing-scalability-matrix-tier-13--model-benchmarks-anti-patterns--zero-to-gold-blueprint)
10. [EU CRA (2026–2027) & SOC 2 Type II Operational Audit Framework](#10-eu-cra-20262027--soc-2-type-ii-operational-audit-framework)
11. [`kaira-doc` Target Architecture Blueprint (6 Domain Workflows + `doc-guard` Engine + Evaluation Rubrics)](#11-kaira-doc-target-architecture-blueprint-6-domain-workflows--doc-guard-engine--evaluation-rubrics)

---

## 1. Cross-Model Provenance, Evidence Grading, Fact Corrections & Conflict Resolutions

### 1.1 Source Report Provenance Matrix

This handbook synthesizes four independent deep-research reports produced in December 2026, reconciled against Antigravity's strict plugin validator and Kaira's sibling tooling (`kaira-kit`, `kaira-audit`, `archify` / `archify-pr`):

| Source | Primary Strengths (Retained Signal) | Blind Spots / Corrections Applied |
|---|---|---|
| **Report A** *(English Markdown, v1.0)* | `[C]`/`[E]` rigor; 2025–2026 OIDC trusted-publishing wave (npm post-Shai-Hulud, PyPI PEP 740, NuGet, crates.io, Maven Central Portal); RFC 9745 (`Deprecation`) & RFC 8594 (`Sunset`); `zizmor` + `actionlint`; prompt-injection CVE corpus (*Rules File Backdoor*, *GitHub MCP exploit*, *CamoLeak*); runnable CLI verification commands across all 7 languages; compact `SKILL.md` templates with full evaluation harnesses. | Treats conditional Open-Core Markdown filtering inside a shared repo as standard without stressing raw Git read risks; puts top-level `version`/`tags` in `SKILL.md`. |
| **Report B** *(Finnish Guide)* | Operational 20-point **EU CRA (2026–2027) & SOC 2 Type II** audit checklist; Art. 2 remote-data-processing SaaS scope gate; Art. 14 24h/72h/14d–1m ENISA SRP clock; July 2026 CISA SBOM Minimum Elements + EUVD/VEX; page-level Diátaxis purity avoiding empty Tier-1 folders; strict separate-repo isolation for Open-Core internal ops/security docs. | Light on `arc42` + `C4` architectural layering and `.github/codeowners/areas.yaml` automation; mixes top-level `version`/`tags` into `SKILL.md`. |
| **Report C** *(58-page Principal Architect PDF)* | Spryker *Architecture as Code* binary-format failure mode; `arc42 + C4 + ADR` strict division of labor; `.github/codeowners/areas.yaml` → `CODEOWNERS` generator pattern; **ETH Zurich (early 2026)** empirical `AGENTS.md` findings (-3% success / +20% cost from LLM-generated bloat vs. +4pp from concise non-inferable human constraints); TypeScript `tsdocs.dev` 502 failure requiring self-hosted TypeDoc + `tsd`/Vitest; `pinact` SHA comments; OpenSSF GUAC + OSPS Baseline; thorough Mode Deltas & Rubrics. | **Factual error on p. 18:** claims Dependabot alerts/security updates require paid GHAS on private repos (corrected below). Uses top-level `version`/`tags` in `SKILL.md`. |
| **Report D** *(19-page Governance PDF)* | **5-layer repository governance architecture** + parallel AI governance lane separating *Advisory Context* from *Enforced Controls*; *One Canonical Source Per Fact (SSoT)* principle; explicit lifecycle state machines per engineering record; **strict `agentskills.io` frontmatter correction** (`version`/`tags` inside string-valued `metadata:` map, `allowed-tools` experimental, thin client adapters); SLSA Build L2 vs. isolated-workflow L3 precision on GitHub. | Extremely terse `SKILL.md` sketches without language-level CLI command specificity or detailed EU CRA Art. 14 / CISA July 2026 operational checklists. |

### 1.2 Verified Fact Corrections

- **GitHub Private-Repo Feature Availability (Correcting Report C p. 18):** On private repositories, **Dependabot alerts and security/version updates**, **Private Vulnerability Reporting (PVR)**, and **Artifact Attestations** are available **free of charge** (not restricted to paid GHAS). Following GitHub's April 2025 GHAS unbundling, paid standalone SKUs are required on private repos for **GitHub Secret Protection** (~$19/active committer/month) and **GitHub Code Security** (~$30/active committer/month, including CodeQL), while **Repository Rulesets** on private repos require paid Team/Enterprise plans.
- **UTF-8 BOM Sensitivity in Antigravity Plugins (Empirically Verified):** `agy plugin validate --strict` rejects `plugin.json` files saved with a UTF-8 Byte Order Mark (`error: starts with a UTF-8 byte order mark`). All JSON/YAML/Markdown plugin files must be written as BOM-free UTF-8 with LF line endings (`* text=auto eol=lf`).

### 1.3 Five Resolved Architectural Conflicts

1. **ADR Immutability vs. Active Agent Search Pollution → Archiving ADR Lifecycle:**
   - *Conflict:* Reports A–D enforce immutable ADRs (`Proposed → Accepted → Superseded`) for auditability, whereas `kaira-kit`'s `grill-domain` deletes superseded ADRs (relying on Git history) so AI agents never grep obsolete decisions.
   - *Resolution:* **`docs/adr/` + `docs/adr/superseded/` Archiving Model.** Active accepted ADRs stay in `docs/adr/NNNN-slug.md`. When superseded, the new ADR links `Supersedes ADR-XXXX`, and the old ADR is moved intact to `docs/adr/superseded/NNNN-slug.md` with **only** its status header updated to `Superseded by ADR-YYYY`. Active agent discovery excludes `docs/adr/superseded/`, while SOC 2 / ISO 27001 / EU CRA auditors retain an unbroken, link-verified working-tree trail.
2. **Prompt-Only `SKILL.md` vs. Deterministic Enforcement → Hybrid `Shape A` (`SKILL.md` + 0-dep `doc-guard` CLI):**
   - *Conflict:* Report D warns that AI instructions are *advisory context*, not deterministic controls, yet Reports A–C only output prose `SKILL.md` templates.
   - *Resolution:* Pair lean `SKILL.md` workflows with a zero-dependency Node `>=20` ESM `doc-guard` CLI (mirroring `kaira-kit`'s `floor-guard.mjs`) that deterministically verifies artifact matrices, frontmatter/freshness, relative links, ADR archive integrity, `AGENTS.md` token/bidi-Unicode safety, GitHub Actions SHA pins/permissions, and internal-to-external leak patterns.
3. **Open-Core Monorepo Conditional Rendering vs. AI Leak Risk → Public Core SSoT + Private Overlay:**
   - *Conflict:* Report A notes single-repo `/ee/` conditional blocks (`:::tier enterprise`), whereas Report B warns that AI context readers ignore build-time Markdown filters.
   - *Resolution:* Public core product facts and OSS docs live canonically in the public repo with honest tier badges; internal runbooks, threat models, customer contracts, and compliance evidence live in an **access-restricted private repository or private overlay**, reinforced by a blocking CI leak scanner on public build artifacts and PR diffs.
4. **Rigid 4-Folder Diátaxis vs. Empty Folder Bloat → Page-Level Quadrant Purity:**
   - *Conflict:* Report A recommends four top-level `docs/{tutorials,how-to,reference,explanation}/` folders; Report B warns against empty directories in smaller repos.
   - *Resolution:* Enforce **one page = one Diátaxis quadrant** (`diataxis:` frontmatter + structural checklists) at all tiers; organize navigation by product area at Tier 1 and adopt dedicated quadrant folders (`tutorials/`, `how-to/`, `reference/`, `explanation/`) only when document volume triggers Tier 2+.
5. **Non-Standard `SKILL.md` Top-Level Keys → Unified `agentskills.io` + `agy --strict` Schema:**
   - *Conflict:* Reports A–C use top-level `version:` and `tags:` keys; Report D restricts top-level fields per `agentskills.io`.
   - *Resolution:* Empirical validation via `agy plugin validate --strict --json` confirmed zero errors/warnings when placing `version` and `tags` inside string-valued `metadata:` alongside `name`, `description`, `license`, `compatibility`, `disable-model-invocation`, and optional `allowed-tools`, while storing `references/`, `templates/`, and `scripts/` inside each skill directory.

---

## 2. The 5-Layer Governance Architecture & Docs-as-Code Pipeline

### 2.1 Layered Authority & Kaira Ecosystem Seams

```mermaid
flowchart TB
    subgraph L1["Layer 1: Product & Code Surface"]
        C1["src/ · tests/ · api/ schemas · generated refs"]
    end

    subgraph L2["Layer 2: Human Product Documentation (Diátaxis Page-Level Purity)"]
        C2["README.md · Tutorials · How-to · Reference · Explanation · ARCHITECTURE.md"]
    end

    subgraph L3["Layer 3: Lifecycle-Controlled Engineering Records (Non-Diátaxis)"]
        C3["ADRs (docs/adr/ + superseded/) · RFCs · Runbooks · Postmortems · Deprecations · Changelog"]
    end

    subgraph L4["Layer 4: Platform Governance & Deterministic Enforcement"]
        C4["CODEOWNERS · Rulesets · PR/Issue Forms · doc-guard CLI · doctests · CI Gates"]
    end

    subgraph L5["Layer 5: Compliance Evidence & Legal Obligations"]
        C5["LICENSE / NOTICE / SPDX · SBOM + Provenance · EU CRA Annex VII · SOC 2 CC6–CC8 · GDPR"]
    end

    subgraph AI["Parallel AI Governance Lane (Advisory Only)"]
        A1["Standing Context: AGENTS.md (<=150 lines, Non-Inferable Facts) + thin client symlinks"]
        A2["On-Demand Skills: SKILL.md (3-stage progressive disclosure: ~100 tok -> body -> refs/scripts)"]
    end

    subgraph SEAMS["Kaira Ecosystem Seams (Compose, Don't Compete)"]
        S1["kaira-kit: TDD, grill-domain, floor-guard, two-axis-review"]
        S2["kaira-audit: Deep AST/SAST, Git forensics, SARIF, PII/Unicode smuggling"]
        S3["archify / archify-pr: Interactive HTML/SVG Explainers & PR walkthroughs"]
    end

    C1 -->|"Schema & docstrings generate ref"| C2
    C2 -->|"Decisions & ops link out"| C3
    C3 -->|"Rules & schemas map to"| C4
    C4 -->|"Immutable trails satisfy"| C5
    A1 -.->|"Guides work, zero enforcement"| L1
    A2 -.->|"Executes workflow via"| C4
    L4 --- SEAMS
```

### 2.2 Core Architectural Principles

1. **One Canonical Source Per Fact (`SSoT`):** Never duplicate normative specifications across pages. Tutorials link to How-tos; How-tos link to generated Reference; Explanations link to ADRs; `README.md` links to `docs/` and `LICENSE`. **[C]**
2. **Docs-as-Code Atomicity:** Documentation lives in plain-text formats (Markdown, MDX, AsciiDoc, Mermaid/D2) beside the source code, changes in the **same PR** as behavior changes, undergoes owner review, and deploys via CI. Google's internal `g3doc` practice proves freshness metadata (`owner`, `last_reviewed`) and staleness reviews are essential at scale. **[C]**
3. **Advisory vs. Enforced Trust Boundary:** `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md`, and `SKILL.md` are **advisory context**, never enforcement. Enforced controls (`doc-guard`, `floor-guard`, CI linters, `CODEOWNERS`, branch rulesets) apply identically to human and AI PRs. **[C]**

### 2.3 Canonical Blocking Docs-as-Code Pipeline

| Stage | Representative Tooling | Blocking Gate |
|---|---|---|
| **1. Author** | Markdown/MDX + frontmatter (`owner`, `last_reviewed`, `diataxis` / `record_type`, `audience`), `.editorconfig` | Format & schema lint |
| **2. Validate** | `doc-guard`, `markdownlint-cli2`, **Vale** (Google/Microsoft style + banned-internal-terms), `lychee` (links), `cspell` | Block PR on syntax, broken internal links, stale metadata, or IP leaks |
| **3. Verify** | Native doctests (§6), `oasdiff breaking`, `buf breaking`, `cargo-semver-checks`, `api-extractor` | Block PR on failing examples or undocumented breaking API changes |
| **4. Build** | `mkdocs build --strict`, Docusaurus, Astro Starlight, Antora, DocFX | Warnings-as-errors |
| **5. Publish** | GitHub Pages (`actions/deploy-pages`), Read the Docs, Cloudflare Pages, versioned portal + preview PRs | Immutable artifact + optional `llms.txt` export |
| **6. Measure** | Freshness cron (>90d Tier 2 / >180d Tier 1), link-rot rate (`0` target), % public API with verified examples | Quarterly ownership & runbook drill audit |

---

## 3. Diátaxis Page-Level Purity, Stop Boundaries & Engineering Record Lifecycles

### 3.1 Diátaxis Framework & Page-Level Purity

Diátaxis classifies **product documentation for users** along two axes (*action vs. cognition* and *acquisition vs. application*):

| | Practical (Action) | Theoretical (Cognition) |
|---|---|---|
| **Acquisition (Study)** | **Tutorials** — Learning-oriented, teacher-owned guaranteed first success; minimize choices | **Explanation** — Understanding-oriented; context, design trade-offs, *why* |
| **Application (Work)** | **How-to Guides** — Goal-oriented recipes for real-world problems by capable users | **Reference** — Information-oriented, neutral, complete, code-shaped; **generated, never hand-written** |

**Anti-fragmentation rules:**
- **One page = one quadrant:** Use the Diátaxis compass (imperative task → How-to; declarative lookup → Reference; conceptual *why* → Explanation; guided lesson → Tutorial). Never mix exhaustive parameter tables into tutorials. **[C]**
- **Scale directories by tier, enforce purity per page:** Tier 1 projects organize navigation by user journey without empty folders, enforcing single-quadrant purity via `diataxis:` frontmatter; Tier 2+ projects expose `docs/{tutorials,how-to,reference,explanation}/` when populated. **[C]**

### 3.2 Where Diátaxis Stops: Lifecycle-Controlled Engineering Records

Diátaxis is **explicitly unsuitable** for operational and accountability records. Route them to dedicated templates and state machines:

| Artifact | Why Diátaxis Does Not Apply | State Machine | Ownership & Review Cadence |
|---|---|---|---|
| **ADRs** | Immutable historical decision provenance, not current system reference | `Proposed → Accepted / Rejected → Superseded` (moved to `docs/adr/superseded/`) | Architecture / decision owner; architectural change; never edit Accepted substance in place |
| **RFCs / KEPs** | Pre-decision exploratory design seeking broad feedback | `Draft → Discussion → Accepted / Withdrawn → Implemented` (with alpha→beta→stable criteria) | Proposer + affected area owners; merges produce ADRs |
| **Operational Runbooks** | Deterministic execution under 3 AM outage stress; requires rollback & alert wiring (Google SRE notes ~3× MTTR improvement) | `Draft → Validated → Active → Retired` | On-call service owner (`last_tested`); alert trigger or quarterly drill |
| **Incident Postmortems** | Blameless organizational learning & action tracking; append-only | `Draft → Reviewed → Actions Tracked → Closed` | Incident commander; corrections added as addenda only |
| **API Specs & Deprecations** | Machine-readable contract & compatibility boundary | `Proposed → Compatible/Breaking Review → Released → Deprecated → EOL` | API council / service owner; schema diff + RFC 9745 (`Deprecation`) & RFC 8594 (`Sunset`) HTTP headers |
| **Compliance Evidence** | Tamper-evident legal/audit chain (SOC 2, ISO 27001, EU CRA 10-year archive) | `Collected → Approved → Retained → Disposed` | Control owner; audit period / release SHA |

### 3.3 Architecture-as-Code Stack (`arc42` + `C4` + `ADR` + `Mermaid` / `Archify`)

Binary architecture diagrams (Word, PowerPoint, Visio, unversioned Confluence pages) rot rapidly because they cannot be diffed in Git PRs and are opaque to AI tools. **[C]** Mature repositories enforce a clean division of labor:

1. **`arc42`** decides **which sections exist** (12-section standard; Tier 1–2 uses a concise `ARCHITECTURE.md` excerpt covering §1 Goals, §5 Building Blocks, §9 Decisions; Tier 3 regulated systems use full `architecture/01..12.md`).
2. **`C4 Model`** defines **diagram zoom levels**: Level 1 (System Context) and Level 2 (Containers) are baseline in `ARCHITECTURE.md`; Level 3 (Components) only where non-obvious; Level 4 (Code) generated from source rather than hand-drawn.
3. **`ADR`s** capture **decisions** (`arc42 §9` links directly to `docs/adr/`).
4. **Diagram Implementation:** Git-tracked plain-text **Mermaid** (native GitHub rendering) or PlantUML/D2 stored beside the prose, explicitly titled (e.g., *Sequence diagram*, *Container view*), and updated in the same PR. For complex interactive architecture exploration, standalone HTML/SVG Explainers, or Camo-safe dual-theme PR visual walkthroughs, delegate to **`archify`** / **`archify-pr`**.

---

## 4. Business-Model Governance (`oss` vs. `commercial` vs. `open-core`) & 24-Artifact Matrix

### 4.1 Audience, Incentives & Entry Surfaces

| Dimension | OSS | Commercial (Internal & External) | Open-Core / Dual-Licensed |
|---|---|---|---|
| **Primary Reader** | Prospective contributor/evaluator ("can I trust & extend this?"), end user | Internal on-call/adjacent engineers, paying customers, auditors | Community contributors + paying enterprise buyers |
| **Collaboration** | Fork → PR, public Issues/Discussions, DCO or CLA | Protected internal branches, RBAC, NDA, CAB/change control | Public forks for core; private branches/overlays for commercial |
| **Docs Authority** | Public repo / portal (`SSoT`) | Internal engineering `SSoT` + external versioned customer portal | Public core `SSoT` + strict **separate private repo** for internal ops/commercial secrets |
| **Primary Failure** | Abandoned zombie governance, broken quickstarts | Inaccessible tribal knowledge, stale 3 AM runbooks, missing audit trail | IP/internal-jargon leakage into public docs; license ambiguity |

**The 30-Second `README.md` Trust Test:**
- **Public OSS `README.md`:** Must fit on the first screen: (1) project name + 1-sentence jargon-free value proposition, (2) ≤6 relevant badges (CI, release, license, coverage — badge walls signal insecurity), (3) install + ≤5-line runnable quickstart, (4) link to full docs, (5) status + honest license. Never dump full API tables, changelogs, or contributor lists into `README.md`. **[C]**
- **Commercial Internal Service-Card `README.md`:** Owning team + chat channel, on-call rotation link, SLO & monitoring dashboards, runbook entry point, local-dev one-command startup (`.devcontainer`), dependency map, data classification, and escalation path. Zero customer PII, undisclosed financials, or live credentials. **[C]**

### 4.2 Complete 24-Artifact Applicability Matrix

Legend: **M** = Mandatory · **O** = Optional / Recommended · **I** = Internal-only (private repo/portal) · **—** = Omit

| Artifact | Path | OSS | Commercial-Internal | Commercial-External | Open-Core |
|---|---|---|---|---|---|
| `README.md` | `/README.md` | **M** (trust test) | **M** (service card) | — (portal) | **M** (core + tier links) |
| `LICENSE` | `/LICENSE` | **M** (OSI) | — (proprietary notice) | **M** (EULA/terms) | **M** (OSI core + commercial terms) |
| `NOTICE` / SPDX / `REUSE.toml` | `/NOTICE`, `REUSE.toml` | **M** (Apache-2.0) / **O** | **O** (3rd-party attr.) | — | **M** |
| `CONTRIBUTING.md` | `/CONTRIBUTING.md` | **M** (fork/DCO/CLA) | **M** (internal dev guide) | — | **M** (public + CLA) |
| `CODE_OF_CONDUCT.md` | `/CODE_OF_CONDUCT.md` | **M** | — (HR policy) | — | **M** (public community) |
| `SECURITY.md` | `/SECURITY.md` | **M** (PVR link) | **M** (internal PSIRT) | **M** (trust center + CVD) | **M** (PVR + internal escalation) |
| `SUPPORT.md` | `/SUPPORT.md` | **M** (community) | **M** (internal Slack/on-call) | **M** (SLA matrix) | **M** (community vs. paid SLA) |
| `GOVERNANCE.md` & `MAINTAINERS.md` | `/GOVERNANCE.md` | **M** (Tier 2+) | — (RBAC/RACI) | — | **M** (core only) |
| `FUNDING.yml` | `/.github/FUNDING.yml` | **O** | — | — | **O** (core) |
| `CHANGELOG.md` | `/CHANGELOG.md` | **M** (Keep a Changelog) | **O** (audit log) | **M** (customer release notes) | **M** (`[OSS]` / `[Enterprise]` tags) |
| `CODEOWNERS` | `/.github/CODEOWNERS` | **M** | **M** | — | **M** (+ restricted paths) |
| DCO / CLA | PR check / bot | **M** (one of) | — (employment IP) | — | **M** (CLA if relicensing) |
| `ARCHITECTURE.md` / `arc42` | `/ARCHITECTURE.md` | **O**→**M** (Tier 2+) | **M** | **O** (high-level only) | **M** (public core + private full) |
| ADRs / RFCs | `docs/adr/`, `docs/rfcs/` | **O**→**M** (Tier 2+) | **M** | — (sanitized extracts) | **M** (public core + private ops) |
| Operational Runbooks | `docs/runbooks/` | **O** (public infra) | **M, I** | — | **I** (separate private repo) |
| Incident Postmortems | `docs/postmortems/` | **O** (blameless) | **M, I** | **O** (status summary) | **I** + public status summary |
| Threat & Data Models | `docs/security/` | **O** | **M, I** | — (trust-center summary) | **I** (separate private repo) |
| API Specs (OpenAPI/AsyncAPI/Proto) | `api/` | **M** (if API) | **M** | **M** (versioned) | **M** (public vs. gated endpoints) |
| Migration Guides | `docs/migrations/` | **M** (breaking) | **O** | **M** | **M** |
| Deprecation & EOL Policy | `docs/reference/` | **O** | **O** | **M** (RFC 9745/8594) | **M** (paid SLA windows) |
| SLA / Support Matrix | Portal + `SUPPORT.md` | — | **I** (SLO targets) | **M** | **M** (paid tiers) |
| SOC 2 / ISO / CRA / DPA Evidence | `docs/compliance/` | — | **M, I** | **O** (trust center/NDA) | **I** + trust center |
| SBOM + SLSA Provenance | CI release assets | **O**→**M** (Scorecard/CRA) | **M** | **M** (on request / CRA) | **M** (scope-separated) |
| `CITATION.cff` | `/CITATION.cff` | **O** (research) | — | — | **O** |

### 4.3 Licensing, Attribution & DCO/CLA Rules

- **Permissive (`MIT`, `Apache-2.0`):** Maximize adoption; `Apache-2.0` adds an explicit patent grant and requires preserving `NOTICE` attribution.
- **Copyleft (`MPL-2.0`, `GPL-3.0`, `AGPL-3.0`):** `AGPL-3.0` closes the SaaS network loophole and underpins common dual-license Open-Core stacks alongside a commercial license removing AGPL §13 disclosure obligations.
- **Source-Available (`BSL 1.1`, `FSL`, `SSPL`):** **Not OSI-approved open source** — state this honestly in `README.md` to avoid community backlash and fork risk (e.g., HashiCorp BSL → OpenTofu; Redis/Elastic AGPL pivots). **[C]**
- **DCO vs. CLA:** **DCO** (`git commit -s`) is lighter and the CNCF default; **CLA** (Apache ICLA/CCLA) is needed when relicensing or commercial dual-licensing requires upstream copyright/patent grants.

---

## 5. Gold-Standard GitHub Repository Anatomy & `.github/` Engineering

### 5.1 Master Annotated Repository Layout

Legend: **[A]** All · **[O]** OSS · **[CI]** Commercial-Internal · **[CE]** Commercial-External · **[OC]** Open-Core

```text
repo-root/
├── README.md                        [A] 30-second trust test (OSS) or service card (CI)
├── LICENSE                          [A] OSI license (OSS) or proprietary notice (CI)
├── NOTICE                           [O] Apache-2.0 / third-party attribution (+ REUSE.toml)
├── CHANGELOG.md                     [A] Keep a Changelog 1.1.0 + SemVer 2.0.0
├── SECURITY.md                      [A] PVR link (OSS) or internal PSIRT/CRA escalation (CI)
├── SUPPORT.md                       [A] Community channels (OSS) or SLA matrix (CE)
├── CONTRIBUTING.md                  [A] Fork/DCO flow (OSS) or internal dev guide (CI)
├── CODE_OF_CONDUCT.md               [O] Contributor Covenant 2.1+
├── GOVERNANCE.md / MAINTAINERS.md   [O] Tier 2+ formal governance & succession
├── CITATION.cff                     [O] Academic/research citation metadata
├── ARCHITECTURE.md                  [A] arc42 excerpt + C4 L1-L2 Mermaid + ADR links
├── AGENTS.md                        [A] Standing non-inferable AI context (<=150 lines)
├── CLAUDE.md / GEMINI.md            [A] Thin symlinks or @AGENTS.md imports
├── .gitignore .gitattributes .editorconfig   [A] UTF-8 no-BOM, LF line endings
├── .env.example                     [A] Placeholder env contract; .env always gitignored
├── .devcontainer/devcontainer.json  [A] One-command reproducible dev environment
├── .github/
│   ├── CODEOWNERS                   [A] Generated from areas.yaml; last-match locks on CI/AI
│   ├── codeowners/areas.yaml        [A] Structured ownership source of truth
│   ├── FUNDING.yml                  [O] Sponsorship links
│   ├── PULL_REQUEST_TEMPLATE.md     [A] + Risk, rollback, ticket & security checklist [CI]
│   ├── ISSUE_TEMPLATE/
│   │   ├── bug.yml  feature.yml     [A] YAML Issue Forms (required fields + validation)
│   │   └── config.yml               [A] Disable blank issues; route security -> PVR, Q&A -> Discussions
│   ├── release.yml                  [A] Auto-release-note category mapping
│   ├── dependabot.yml               [A] Grouped ecosystem + weekly github-actions SHA updates
│   ├── copilot-instructions.md      [A] Thin pointer to AGENTS.md / surface rules
│   ├── instructions/*.instructions.md [A] Path-scoped rules (applyTo globs)
│   └── workflows/                   [A] ci.yml, docs.yml, release.yml, scorecard.yml [O]
├── api/                             [A] Canonical OpenAPI 3.1 / AsyncAPI 3.0 / Protobuf / GraphQL
├── docs/                            [A] Page-level Diátaxis (quadrant folders at Tier 2+)
│   ├── adr/                         [A] Active ADRs + README.md index
│   │   └── superseded/              [A] Intact archived ADRs with bidirectional links
│   ├── rfcs/                        [O] Pre-decision exploration (Tier 3 / platform)
│   ├── migrations/                  [A] Breaking-change upgrade guides
│   └── _includes/                   [A] Shared snippets (SSoT)
├── src/ · tests/ · examples/        [A] Language-canonical layout + CI-verified examples
├── scripts/                         [A] Deterministic validation & build helpers
└── skills/<name>/SKILL.md           [A] Portable Agent Skills library (symlinked as needed)
```

*(Note: Sensitive `[CI]` folders—such as `docs/runbooks/`, `docs/postmortems/`, `docs/security/threat-model.md`, and `docs/compliance/`—live in private repositories, never inside public or Open-Core public builds.)*

### 5.2 `.github/` Engineering Mechanics & GitHub Surfaces

- **Structured `CODEOWNERS` Generation:** Audits show ~1/8 of repo files often lack ownership while overlapping wildcards create noisy multi-team pings or single-approver deadlocks. Maintain `.github/codeowners/areas.yaml` as SSoT, generate `.github/CODEOWNERS` ordered specific → broad, and place **hard last-match locks** on `/.github/`, `/.github/workflows/`, `/AGENTS.md`, `/CLAUDE.md`, `/GEMINI.md`, and `/skills/`. **[C]**
- **Organization-Wide `.github` Repository:** Host default `SECURITY.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, Issue/PR templates, and reusable workflow templates in `<org>/.github` so every new repo inherits baseline hygiene automatically. **[C]**
- **Root Hygiene & Binary Discipline:** GitHub hard-blocks files >100 MB, and OpenSSF Scorecard's *Binary-Artifacts* check penalizes committed executables/archives. Use Git LFS solely for genuinely versioned large design/fixture assets—never for build artifacts or docs text. **[C]**
- **Monorepo vs. Polyrepo:** Monorepos place cross-cutting `ARCHITECTURE.md` / `AGENTS.md` / `docs/adr/` at root and package-local `README.md` / ADRs beside packages (using nearest-file-wins `AGENTS.md` in subtrees). Polyrepos aggregate component docs into a central portal (e.g., Antora for multi-repo versioning). **[C]**
- **GitHub Surfaces Decision Table:**
  - **Issues:** Actionable bugs and feature tasks enforced by YAML Issue Forms.
  - **Discussions:** Open-ended Q&A, design proposals, announcements.
  - **GitHub Wiki:** **Disable by default.** Wikis are unversioned, bypass PR review and `CODEOWNERS`, evade CI checks, and are invisible to standard repo clones. (VS Code is a rare, deliberately staffed exception.) **[C]**
  - **External Portal:** Versioned customer docs, search, and i18n (built from Git `docs/` sources).

---

## 6. Seven Language Ecosystem Profiles & Executable-Doc Verification Matrix (2025–2026)

### 6.1 Cross-Language Verification Matrix

| Language | Inline Doc Standard | API Ref Generator & Hosting | Canonical Layout & Manifest | Native Executable Doc-Test Command | Linters & Breaking-Diff Gates | 2025–2026 Publishing & Internal Delta |
|---|---|---|---|---|---|---|
| **TypeScript / JS** | TSDoc (`/** */`) / JSDoc | **TypeDoc** (self-hosted GitHub Pages/site; `tsdocs.dev` returned 502 in June 2026) + `api-extractor` | `package.json` (`exports`, `types`), `tsconfig.json` `strict`, pnpm workspaces | `tsc --noEmit` on extracted snippets + `vitest` / `tsd`; Storybook | ESLint 9 flat config (`eslint-plugin-tsdoc`) or **Biome 2**; `api-extractor` `.api.md` diff | **OSS:** `npm publish --provenance` + **npm OIDC trusted publishing** (post-Shai-Hulud 2025). **Internal:** Storybook + ADRs. |
| **Python** | PEP 257 (Google or NumPy style) | **MkDocs Material + `mkdocstrings`** (2025 default) or Sphinx (`autodoc`, `napoleon`) / Read the Docs v2 | `pyproject.toml` (PEP 621/639), **`src/` layout**, `uv.lock`, `py.typed` | `pytest --doctest-modules src/` + `--doctest-glob="*.md"` / `sphinx-build -b doctest` | `ruff` (`D` rules), `mypy` / `pyright` strict | **OSS:** PyPI OIDC trusted publishing + **PEP 740 attestations**. **Internal:** Committed FastAPI/Django OpenAPI + `uv` lockfile. |
| **Rust** | `rustdoc` Markdown (`///`, `//!`) | `cargo doc` / **docs.rs** (first-party auto-host; `all-features = true`) + mdBook | `Cargo.toml` (workspace, `rust-version` MSRV), `src/`, `examples/` | `cargo test --doc` (`no_run`, `compile_fail`, `should_panic`) + `mdbook test` | `#![deny(missing_docs)]`, `RUSTDOCFLAGS="-D warnings"`, `clippy`, `cargo-deny`, `cargo-semver-checks` | **OSS:** **crates.io trusted publishing (2025)**. **Internal:** `cargo-deny` license/advisory policy + Edition 2024 ADRs. |
| **Go** | Comment-as-spec (Go 1.19+ fmt, `doc.go`) | `go doc` / **pkgsite** (`pkg.go.dev` first-party auto-host) | `go.mod`/`go.sum`, `cmd/`, **`internal/`** (avoid cargo-cult `pkg/`) | `go test ./...` compiling `Example*` funcs with `// Output:` | `go vet`, `golangci-lint` v2 (`revive`, `staticcheck`), `govulncheck` | **OSS:** pkg.go.dev auto-index + GoReleaser w/ SBOM & signing. **Internal:** `internal/` isolation + OpenAPI/protobuf contracts. |
| **C# / .NET** | XML Docs (`<summary>`, `<inheritdoc/>`) | **DocFX**; NuGet `PackageReadmeFile` | `.sln`/`.slnx`, `src/`, `tests/`, `Directory.Build.props`, `Directory.Packages.props` | `dotnet build /warnaserror:CS1591` + xUnit/NUnit snippet tests | Roslyn Analyzers, `.editorconfig` severities, `dotnet format`, `Microsoft.AspNetCore.OpenApi` + Scalar (.NET 9+) | **OSS:** **NuGet OIDC trusted publishing (2025)** + SourceLink. **Internal:** .NET Aspire service defaults + contract XML docs. |
| **Java** | Javadoc + `doclint` | `javadoc` / `javadoc.io` + **AsciiDoc + Antora** (multi-repo enterprise) | Maven (`pom.xml`) or Gradle Kotlin DSL (`*.gradle.kts`), `src/main/java` | **JDK 18+ JEP 413 `{@snippet}`** compiled sources + JUnit 5 / Spring REST Docs | Checkstyle, SpotBugs, Error Prone, **Revapi**, SpringDoc OpenAPI diff | **OSS:** **Maven Central Portal** (OSSRH sunset June 2025) + GPG + full POM. **Internal:** Antora internal portals + SpringDoc diff. |
| **C / C++** | Doxygen (`@brief`, `@param`, `@pre`, `@post`) | Doxygen XML → **Breathe → Sphinx** or MrDocs (`WARN_AS_ERROR=YES`, `EXTRACT_ALL=NO`) | Target-based CMake + `CMakePresets.json`, `vcpkg.json` / `conanfile.py`, `include/`, `src/` | Compile `examples/*.cpp` via `ctest` + ASan/UBSan/TSan matrix | `clang-tidy`, `clang-format`, **`abidiff`** (libabigail ABI != API) | **OSS:** Explicit compiler/OS/ABI compatibility matrix. **Internal:** C++ Core Guidelines safety contracts + embedded build matrices. |

### 6.2 Strategic Toolchain Takeaways

- **Lowest friction:** **Go** (`pkg.go.dev` + `Example*` tests) and **Rust** (`docs.rs` + `cargo test --doc` + `#![deny(missing_docs)]` + `cargo-semver-checks`) provide first-party hosting and compiler-enforced executable documentation out of the box. **[C]**
- **Weakest native hosting:** **TypeScript** lacks central publish-time doc hosting (`tsdocs.dev` suffered 502 outages by June 2026). Self-hosted **TypeDoc** + `api-extractor` surface diffing + Vitest/`tsc` snippet checks must be wired explicitly as first-class CI gates. **[C]**

---

## 7. Repository Security, Supply Chain & Release Automation

### 7.1 GitHub Security Feature Boundaries (Post-April 2025 Unbundling)

| Control | Public OSS Repository | Private Commercial Repository |
|---|---|---|
| Dependabot alerts & security/version updates | **Free** | **Free** |
| Private Vulnerability Reporting (PVR) | **Free** | **Free** |
| Artifact Attestations (Sigstore-backed) | **Free** | **Free** |
| Secret scanning + **Push Protection** | **Free** | Requires **GitHub Secret Protection** (~$19/active committer/mo) |
| CodeQL code scanning (incl. Rust, 2025) | **Free** | Requires **GitHub Code Security** (~$30/active committer/mo) |
| Repository Rulesets / Branch Protection | **Free** | Requires paid Team / Enterprise plans |
| OpenSSF Scorecard | **Free** | Runnable (public-repo checks partial) |

### 7.2 Six Non-Negotiable GitHub Actions & Supply-Chain Hardening Rules

Following the 2025 `tj-actions/changed-files` and `reviewdog/action-setup` compromises and the 2024 `nx` postinstall worm, hard consensus requires: **[C]**

1. **Pin every third-party `uses:` to a full 40-character commit SHA** (never `@v4` or `@main`), annotated with a version comment (maintain automatically via **`pinact`** and weekly Dependabot `github-actions` updates).
2. **Default `GITHUB_TOKEN` to least privilege:** Set `permissions: contents: read` at the workflow top level; elevate (`contents: write`, `id-token: write`) strictly per job.
3. **Use OIDC federation** for cloud deployments and package registries (npm, PyPI, NuGet, crates.io) — eliminate long-lived static tokens.
4. **Never interpolate untrusted `github.event.*` fields directly in `run:` blocks** (pass via `env:` variables) and **never check out untrusted fork PR code under `pull_request_target` with write tokens**.
5. **Lint workflows statically** with **`zizmor`** and **`actionlint`**; add `step-security/harden-runner` for egress monitoring on sensitive release pipelines.
6. **Generate build-time SBOMs & Provenance:** Run Syft / `anchore/sbom-action` per build (not quarterly) + `actions/attest-sbom` + `actions/attest-build-provenance` (yielding **SLSA Build Level 2** directly, or **Level 3** via isolated reusable builder workflows; verify consumers with `gh attestation verify`). **[C]**

### 7.3 OpenSSF Stack & Automated Releases

- **OpenSSF Priorities:** **Scorecard** (automated repository hygiene score targeting ≥7/10 at Tier 2+—not a vulnerability scanner, pair with SCA/SAST), **OSPS Baseline**, **GUAC** (correlating SBOM/vuln/provenance graphs), **Sigstore**, and **OpenSSF Best Practices Badge** (Tier 3 roadmap). **[C]**
- **Rulesets over Legacy Branch Protection:** Support org-wide layering, *Evaluate* dry-run mode, required PR + `CODEOWNERS` reviews, stale-approval dismissal, required status checks, linear history, **SSH/Sigstore signed commits** (*vigilant mode*), and protected release tags. **[C]**
- **Automated Releases (`release-please` vs. `semantic-release`):** Conventional Commits (`fix:`→PATCH, `feat:`→MINOR, `feat!:`/`BREAKING CHANGE:`→MAJOR) drive deterministic SemVer + Keep-a-Changelog output. Prefer **`release-please`** (PR-based, human-reviewed customer impact before tagging, monorepo manifest mode) for commercial/open-core teams; reserve auto-publish `semantic-release` for high-coverage libraries. **[C]**

---

## 8. AI-Ready Documentation, `AGENTS.md` Empirical Rules & Agent Threat Defense

### 8.1 Two-Layer Context Architecture

| Layer | Files | Discovery & Context Budget | Purpose |
|---|---|---|---|
| **1. Always-On Standing Instructions** | `AGENTS.md` (Linux Foundation **Agentic AI Foundation**, Dec 2025), `CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md` | Loaded every session; `AGENTS.md` canonical at root (+ subtree overrides in monorepos); client files symlink or `@AGENTS.md` import. **Cap ≤100–150 static lines.** | Build/test/lint commands, non-obvious failure modes, protected zones, domain links (`GLOSSARY.md`). Never put volatile to-dos or dates (breaks KV prompt-prefix cache). |
| **2. Path-Scoped & On-Demand Skills** | `.github/instructions/*.instructions.md` (`applyTo:` globs), `.cursor/rules/*.mdc`, `skills/<name>/SKILL.md` (**`agentskills.io`** open spec, Dec 2025) | **3-Stage Progressive Disclosure:** (~100-token `name`+`description` metadata → `<500-line` `SKILL.md` body on trigger → `references/` / `templates/` / `scripts/` loaded only on demand). | Multi-step procedures, language/mode profiles, deterministic helper scripts. |

**Antigravity Strict Validation & Multi-Client Schema Findings:**
- Core `SKILL.md` frontmatter requires `name` (lowercase kebab-case matching folder name, ≤64 chars) and `description` (third-person *what + when + when NOT*, ≤1024 chars).
- To satisfy strict `agentskills.io` parsers **and** pass `agy plugin validate --strict --json` with zero warnings, place `version` and `tags` inside string-valued `metadata:` (`license`, `compatibility`, `disable-model-invocation`, `allowed-tools` are valid optional fields), keep all files UTF-8 **without BOM**, and include `"logo": "assets/logo.svg"` in `plugin.json`.
- Store portable skill bundles in a canonical directory and expose thin adapters/symlinks (`.agents/skills/`, `.claude/skills/`, `.gemini/skills/`, `.github/skills/`) without forking normative `SKILL.md` text.

### 8.2 The Non-Inferability Rule (ETH Zurich Empirical Finding)

Early-2026 ETH Zurich research demonstrated that **LLM-generated `AGENTS.md` files degrade agent task success by ~3% while increasing reasoning token costs by ~20%**, whereas concise human-written instruction files improve performance by **~4 percentage points**. **[E — strong empirical signal]**

- **The Discriminator:** *If an agent can infer a fact by reading the directory tree, manifests, or public docs, delete it from `AGENTS.md`.* Include **only non-inferable facts**: exact non-standard verification commands, deprecated endpoints/replacements, silent interaction bugs, protected no-touch files, and explicit ownership pointers.

### 8.3 Machine-Readable Interfaces & AI Threat Defense

- **Schema > MCP > `llms.txt`:** Committed OpenAPI / AsyncAPI / Protobuf / JSON Schema contracts deliver the highest agent accuracy **[C]**. Docs MCP servers (Context7, GitMCP) are emerging retrieval layers **[E]**. **`llms.txt` / `llms-full.txt`** ([llmstxt.org](https://llmstxt.org)) is a navigation index (not enforcement); auto-generate via Starlight/Mintlify/Docusaurus if free, never hand-maintain **[E]**.
- **Prompt Injection & IP Leakage Defense:** Real exploits (*Rules File Backdoor* invisible Unicode in rule files, Mar 2025; *GitHub MCP cross-repo leak* via malicious public issue, May 2025; *CamoLeak* CVSS 9.6, Oct 2025) prove instruction files are **security-sensitive code**. **[C]**
  - Lock `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md`, and `skills/**` via `CODEOWNERS` + Rulesets.
  - Scan instruction files and PR diffs for invisible/bidi Unicode controls (Trojan Source) and unauthorized shell/network commands.
  - Treat issue/PR descriptions as untrusted data; enforce dependency allowlists (`cargo-deny`) and automated banned-internal-term leak scanning in commercial repos.

---

## 9. Right-Sizing Scalability Matrix (`Tier 1–3` × `Model`), Benchmarks, Anti-Patterns & Zero-to-Gold Blueprint

### 9.1 Tier × Business-Model Scalability Matrix

| Dimension | T1 Solo OSS | T1 Commercial MVP | T2 Community OSS | T2 Growing SaaS | T3 Foundation OSS | T3 Regulated Enterprise |
|---|---|---|---|---|---|---|
| **Core Docs** | `README`, `LICENSE`, `SECURITY`, `CHANGELOG` | Internal service `README`, `.env.example`, 1-page `ARCHITECTURE`, ADR-lite | + Page-level Diátaxis site, `CONTRIBUTING`, `CoC`, `SUPPORT`, `GOVERNANCE` | + External portal, versioned API ref, deprecation/EOL policy, runbooks, ADRs | + `MAINTAINERS`, RFC/KEP graduation, full `arc42` + C4, i18n, versioned docs | + Full `arc42` dossier, STRIDE threat model, postmortems, 10-yr CRA / SOC 2 archive |
| **`.github/`** | PR template, 1 issue form | PR risk checklist, `CODEOWNERS` | YAML forms, `config.yml`, `release.yml`, `FUNDING` | + Org `.github` defaults, SOC 2 change-control PR fields | + Triage automation, bot policy | + Change-ticket linkage, CAB approval, evidence export |
| **CI & Quality** | Build/test, `markdownlint` | + Lint/types, secret scan | + Native doctests, Vale, `lychee`, API diff | + `oasdiff`/`buf breaking`, leak-scan, docs-required gate | + Multi-OS/compiler matrix, reproducible builds | + SAST/DAST, sanitizer matrix, immutable audit logs |
| **Security & Supply Chain** | Dependabot, PVR, ruleset (1 review) | + Push protection, OIDC | + Scorecard ≥7, 40-char SHA pins, signed commits | + Per-build SBOM, attestations, GHAS SKUs | + SLSA L3, OpenSSF Silver/Gold, fuzzing | + SOC 2 Type II evidence, EU CRA Art. 14 + SBOM/EUVD/VEX |
| **Releases** | Manual tags + curated changelog | `release-please` | `release-please` + migration guides | + Customer release notes, EOL table | + LTS lines, security backports | + Signed releases, CAB records, WORM dossier archive |
| **AI Layer** | Lean `AGENTS.md` (≤100 lines) | `AGENTS.md` + `repo-bootstrapper` / `adr-architect` | + `CODEOWNERS`-locked `AGENTS.md` + skills | + Full `kaira-doc` suite + leak-scan | + Skill governance + Unicode CI check | + Audited skill registry + strict prompt-injection CI |
| **Escalation Trigger** | Start here | Start here | *1st external contributor / public release* | *1st paying customer / multi-team / on-call* | *Foundation / multi-org critical infra* | *Enterprise audit (SOC 2/ISO) / EU CRA scope* |

**Golden Rule:** Never materialize Tier 3 paperwork at Tier 1; escalate only when a concrete trigger fires. **[C]**

### 9.2 Eight Production Benchmarks

- **OSS:** `django/django` (canonical Diátaxis + code-generated ref), `tokio-rs/tokio` (doctests + runnable `examples/` + isolated tutorial), `kubernetes/kubernetes` (KEP alpha→beta→stable graduation + `OWNERS`), `rust-lang/rust` (`#![deny(missing_docs)]` + `cargo test --doc` + dual-license REUSE).
- **Commercial / Open-Core:** **Stripe Docs** (`stripe/openapi` SSoT + date-versioned upgrade guides + `llms.txt`), **Cloudflare Docs** (open-source Astro Starlight + Vale + `llms-full.txt` + docs MCP), **GitLab Docs** (single-repo SSoT + tier badges + `/ee/` isolation + Vale/markdownlint CI), **Supabase** (monorepo spec-generated SDK docs + human review of agent-authored docs).

### 9.3 Top 10 Documentation & Governance Anti-Patterns

1. **Bloated 2,000-line `README.md` + badge wall** (fails 30-second trust test).
2. **GitHub Wiki as authoritative docs** (unversioned, bypasses PR review, `CODEOWNERS`, and CI).
3. **Hand-editing generated API docs** (overwritten on next build; edit source docstrings/OpenAPI).
4. **Mixed-quadrant Diátaxis pages** or **empty Tier-1 quadrant folders**.
5. **Docs in an unlinked separate repo** (breaks atomic PRs and guarantees drift).
6. **Stale 3 AM runbooks / tribal knowledge** (no owner, no `last_tested`, no quarterly drills).
7. **Internal URLs/codenames/ticket IDs leaking into customer docs** (no CI leak gate).
8. **Raw `git log` changelogs** or **append-only ADRs never superseded/archived**.
9. **Mutable `@v4`/`@main` Actions + `permissions: write-all` + unguarded `pull_request_target`**.
10. **Bloated LLM-generated `AGENTS.md` (-3% accuracy, +20% cost) & unprotected AI files**.

### 9.4 "Zero to Gold-Standard" 3-Phase Rollout & Skeletons

- **Phase 1 (Day 1):** `.gitignore`, `.gitattributes`, `.editorconfig`, `.env.example`, `LICENSE` (human decision), 30-sec `README.md`, `SECURITY.md` + PVR, baseline CI, Dependabot, `main` ruleset, lean `AGENTS.md` (≤100 lines).
- **Phase 2 (Weeks 1–2):** `CONTRIBUTING.md`, YAML Issue Forms, PR template, `areas.yaml` → `CODEOWNERS`, language doctests in CI, `markdownlint`/`Vale`/`lychee`/`doc-guard`, `CHANGELOG.md` + `release-please`, `ARCHITECTURE.md` (C4 Mermaid), `docs/adr/0001-*.md` + `superseded/`.
- **Phase 3 (Month 1+):** Versioned portal + PR previews, SHA-pinned workflows + `zizmor`, per-build SBOM + Artifact Attestations, Scorecard ≥7, API breaking-diff gates, protected `SKILL.md` library, EU CRA/SOC 2 compliance mapping (if triggered), quarterly doc/runbook review cadence.

```markdown
<!-- Canonical Skeleton 1: README.md (OSS vs. [CI] Service Card) -->
# <Project Name>
> One jargon-free sentence: what it does and who it serves.
<!-- [CI] Replace badges/quickstart below with: Team · Slack · On-Call · SLO Dashboard · Runbooks · Data Classification -->
[![CI](badge-url)](workflow-url) [![Release](badge-url)](releases-url) [![License](badge-url)](LICENSE)
## Quickstart
```bash
# <= 5 commands to guaranteed working output
```
## Documentation & Support
- Tutorials / How-to / Reference / Explanation (links) · [SUPPORT.md](SUPPORT.md) · [SECURITY.md](SECURITY.md)
## License
<OSI License or explicit Source-Available / Proprietary terms>
```

```markdown
<!-- Canonical Skeleton 2: ADR-NNNN (MADR 4.x + Archiving Lifecycle) -->
# ADR-NNNN: <Short Decision Title>
- **Status:** Proposed <!-- Accepted | Rejected | Superseded by ADR-YYYY (moved to docs/adr/superseded/) -->
- **Date:** YYYY-MM-DD · **Deciders:** @owners · **Supersedes:** <!-- ADR-XXXX if applicable -->
## Context & Decision Drivers
## Considered Options (>= 2 real alternatives with pros/cons/risks)
## Decision (active voice: "We will...")
## Consequences (Positive, Negative, Follow-up actions)
## Security, Privacy & Compliance Impact <!-- [CI/OC] Required: data classification, SOC 2/ISO/CRA control links -->
## References
```

---

## 10. EU CRA (2026–2027) & SOC 2 Type II Operational Audit Framework

> **Active Timeline (as of December 2026):** **EU CRA Article 14 vulnerability-reporting obligations have been legally enforceable since 11 September 2026.** Full essential cybersecurity requirements and Annex VII technical documentation apply on **11 December 2027**. SOC 2 Type II audits verify continuous operational effectiveness over a **3–12 month observation window**.

### 10.1 Step 0: EU CRA Article 2 Scope Gate

Pure browser-only SaaS without distributed software is primarily governed by NIS2/DORA rather than CRA. **However, under CRA Art. 2, a SaaS backend IS in CRA scope if it operates as a "remote data processing solution" for a distributed product with digital elements** (mobile app, desktop client, CLI, distributed SDK, browser extension, local agent, or self-hosted container). Art. 24 establishes a lighter regime for "open-source software stewards." Document the applicability determination explicitly in `docs/compliance/cra-scope-and-conformity.md`.

### 10.2 20-Point Commercial SaaS & Distributed-Product Audit Checklist

#### A. CRA Scope & Active Incident Reporting (In Force Since 11 Sept 2026)
- [ ] **CRA-1:** Document CRA applicability, product class (Default / Important Class I–II / Critical), and remote-data-processing boundaries in `docs/compliance/cra-scope-and-conformity.md`.
- [ ] **CRA-2:** Provision MFA-protected EU Login accounts on the **ENISA Single Reporting Platform (SRP)** for primary + backup contacts (no automated submission API) and identify the designated national CSIRT.
- [ ] **CRA-3:** Maintain pre-filled 24h / 72h / final report templates in `docs/runbooks/cra-reporting.md`.
- [ ] **CRA-4:** Publish coordinated vulnerability disclosure (`SECURITY.md`) supporting the 24-hour active-exploitation reporting clock.

#### B. CRA Annex VII Technical Documentation (Deadline 11 Dec 2027)
- [ ] **CRA-5:** Maintain version-controlled cybersecurity risk assessments and STRIDE threat models (`docs/security/threat-model.md`).
- [ ] **CRA-6:** Assemble an Annex VII technical dossier per major release (C4 architecture, risk assessment, vulnerability-handling proof, conformity evidence, EU Declaration of Conformity).
- [ ] **CRA-7:** Publish explicit support-period and security-update EOL dates in external customer documentation.
- [ ] **CRA-8:** Enforce immutable **10-year WORM retention** linking each release's technical dossier and SBOM to its release Git commit SHA.

#### C. July 2026 CISA-Aligned SBOM & Supply Chain
- [ ] **SBOM-1:** Generate build-context SBOMs automatically in CI (**CycloneDX ECMA-424** or **SPDX ISO/IEC 5962**) for every shippable artifact.
- [ ] **SBOM-2:** Populate all **July 2026 CISA Minimum Elements**: *SBOM Author*, *Generation Context*, *Format Name/Version*, *Component Producer*, *pURL/CPE*, *Cryptographic Hash + Algorithm*, and *SPDX License* (mark missing provenance explicitly as `unknown`).
- [ ] **SBOM-3:** Sign SBOMs and release artifacts via Sigstore / GitHub Artifact Attestations (`actions/attest-sbom`, `actions/attest-build-provenance`).
- [ ] **SBOM-4:** Monitor SBOM components continuously against NVD and **EUVD (EU Vulnerability Database)** and publish **VEX** advisories for non-exploitable findings.

#### D. SOC 2 Type II Access & Change Management (CC6 / CC8)
- [ ] **SOC-1:** Enforce Repository Rulesets on production branches (zero direct pushes, ≥1 independent peer review, dismiss stale approvals, required CI checks).
- [ ] **SOC-2:** Enforce SSO/SAML, MFA, and least-privilege RBAC across GitHub and CI/CD; log quarterly access reviews.
- [ ] **SOC-3:** Require linked change tickets (Jira/Linear), security/privacy impact, rollback plan, and `CODEOWNERS` approval on every production PR.
- [ ] **SOC-4:** Harden GitHub Actions (least-privilege `permissions`, 40-char SHA pins, OIDC) with Secret Scanning + Push Protection + SAST gating merge.

#### E. SOC 2 Type II Operations & Evidence Collection (CC7 / CC2)
- [ ] **OPS-1:** Document and drill Incident Response (IR) and DR/BCP runbooks annually; retain dated drill and blameless postmortem records.
- [ ] **OPS-2:** Track vulnerability remediation SLAs with immutable logs and executive sign-off for any documented risk acceptance.
- [ ] **OPS-3:** Version-control security policies (annual review stamp), vendor inventory, and personnel security training records.
- [ ] **OPS-4:** Verify automated continuous evidence collection (Vanta / Drata / audit scripts) prior to the Type II observation window.

### 10.3 CRA Article 14 Reporting Clock (Actively Exploited Vulnerability / Severe Incident)

1. **≤ 24 Hours (Early Warning):** Submit basic facts to ENISA SRP (product, nature, suspected malicious activity, affected Member States) — do not wait for full root cause.
2. **≤ 72 Hours (Vulnerability / Incident Notification):** Technical details, initial severity/impact assessment, mitigations taken, and user guidance.
3. **Final Report:** **≤ 14 days** after corrective measure availability (for vulnerabilities) or **≤ 1 month** after the 72h notification (for severe incidents).

---

## 11. `kaira-doc` Target Architecture Blueprint (6 Domain Workflows + `doc-guard` Engine + Evaluation Rubrics)

### 11.1 Hybrid Architecture (`Shape A`) & Ecosystem Boundaries

`kaira-doc` combines an Antigravity plugin (`skills/` + portable adapters) with a zero-dependency Node `>=20` ESM CLI (`doc-guard`) to turn advisory documentation discipline into deterministic verification:

- **Delegates to `kaira-kit`:** Core TDD (`tdd-seams`), anti-cheating `floor-guard.mjs`, comment stripping (`no-comments`), and two-axis code review (`two-axis-review`).
- **Delegates to `kaira-audit`:** Deep AST/SAST/SCA scanning, Git-history secret/bloat forensics, SARIF bundle visualization, and Unicode/PII scanning (`kaira-audit scan --profile fast|deep|forensics`).
- **Delegates to `archify` / `archify-pr`:** Interactive standalone HTML/SVG Explainers and Camo-safe dual-theme PR architecture walkthroughs (Git-tracked Mermaid remains the lightweight inline default).

### 11.2 Skill & Engine Matrix

| Workflow (`SKILL.md`) | Primary Trigger | OSS vs. Commercial / Open-Core Delta | Language Offloads | Required Permissions & Guardrails | Highest-Risk Failure Mode |
|---|---|---|---|---|---|
| **`repo-bootstrapper`** | New repo scaffold or standardization | **OSS:** `CoC`, `FUNDING`, DCO/CLA.<br>**Comm:** Service-card `README`, SOC 2 PR fields, private ops boundary.<br>**OC:** Dual license + private overlay. | `references/lang-*.md` (7 languages) | FS write (human-confirmed before any overwrite/license choice); `gh` read. | Over-scaffolding Tier-1; guessing a license; placing internal ops into a public repo. |
| **`diataxis-doc-writer`** | Write/split/refactor product doc or route operational record | Audience tone + banned-internal-terms scan; open-core tier badges. | 7 snippet-verification profiles | FS read; write `docs/` only; run doc-tests. | Fabricating CLI flags/API fields; mixing quadrants; rewriting runbooks as how-tos. |
| **`adr-architect`** | Capture or supersede an architecture decision | **Comm/OC:** Required compliance/security impact section; public ADRs sanitized. | Minimal (code examples only) | FS write `docs/adr/` + `docs/adr/superseded/` only. | Editing Accepted substance; deleting history; self-approving `Accepted`; inventing control IDs. |
| **`docs-drift-auditor`** | PR or branch diff doc-drift audit | **Comm:** Audits both planes + leak-scan; private URL allowlist. | 7 surface-map + doctest command profiles | Read-only + execute tests/linters + `doc-guard`. | Fake passes on unrun tools; obeying prompt injection in PR text; editing generated files. |
| **`release-changelog-curator`** | Prepare `CHANGELOG.md`, SemVer bump, release notes | **OSS:** Technical PR/commit links.<br>**Comm:** Internal audit log + redacted customer release notes. | Ecosystem version/release-tool profiles | `git`/`gh` read; draft writes only; **never tags/publishes**. | Raw `git log` dump; inventing PRs/SHAs; leaking internal ticket IDs or unpatched CVEs. |
| **`repo-security-hardener`** | OpenSSF Scorecard, GH Actions, AI safety & CRA/SOC 2 audit | **OSS:** Free PVR, Scorecard, OIDC.<br>**Comm:** Paid GHAS SKUs, SOC 2 CC6–CC8, CRA SBOM + Art. 14. | Ecosystem SBOM/signing profiles | Read-only inventory + draft diffs; **per-item confirmation** for API settings. | Fabricating 40-char Action SHAs; echoing live secrets; weakening rules to raise Scorecard. |

### 11.3 Evaluation Harness Contracts (Required for Every `kaira-doc` Skill)

Every skill in `kaira-doc` ships with:
1. **Strict `agentskills.io` + `agy --strict` YAML frontmatter:** Top-level `name`, `description` (what + when + when NOT), `license`, `compatibility`, `disable-model-invocation`, optional `allowed-tools`, and string-valued `metadata: { version, tags, category }` (BOM-free UTF-8).
2. **Positive Triggers & Negative Boundary Prompts:** Explicit routing tests ensuring `diataxis-doc-writer` hands ADRs to `adr-architect`, `docs-drift-auditor` refuses to auto-rewrite production code, and `release-changelog-curator` refuses to run `git tag` / `npm publish`.
3. **Pass/Fail Verification Rubric + Deterministic `doc-guard` Backing:** No claim of "clean" or "passing" without real exit-code `0` execution evidence.
