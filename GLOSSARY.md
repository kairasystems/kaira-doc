# Domain Glossary

Canonical domain vocabulary for **Kaira Doc** (`kaira-doc`). Terms here define stable conceptual boundaries and accountability rules across all documentation workflows, governance baselines, and compliance profiles. Keep this glossary free of file paths, CLI flags, or code-level implementation details.

---

## 1. 5-Layer Repository Governance

A layered accountability model separating software repository artifacts by authority and lifecycle rather than treating all Markdown files identically:

1. **Product and Code Surface** — Source artifacts, schemas, tests, and generated references.
2. **Human Product Documentation** — User-facing entrypoints, tutorials, how-to guides, reference material, explanations, and architectural overviews.
3. **Lifecycle-Controlled Engineering Records** — State-machine-governed operational, architectural, and release records that sit outside product learning prose.
4. **Platform Governance and Deterministic Enforcement** — Ownership routing, merge rulesets, branch protections, and automated CI/pre-merge gates.
5. **Compliance Evidence and Legal Obligations** — Retained, auditable proof linking software changes and releases to regulatory or contractual controls.

- **Boundary:** Moving a prose page from Layer 2 to Layer 4 never creates enforcement; only Layer 4 controls gate merges or releases.
- **Counter-example:** Treating a prose checklist in a README as equivalent to a required CI status check and branch ruleset.

---

## 2. Advisory Context vs. Enforced Controls

The hard trust boundary in AI-assisted engineering:

- **Advisory Context:** Standing repository instructions, skill playbooks, and site navigation indexes that guide AI agents and human contributors. They consume context budget and shape behavior, but carry zero security or compliance authority.
- **Enforced Controls:** Deterministic local/CI checks, ownership approvals, protected rulesets, cryptographic attestations, and human sign-off gates that apply identically to human-authored and AI-authored changes.

- **Boundary:** Advisory files themselves are security-sensitive configuration and must be governed by Enforced Controls against tampering or prompt injection.
- **Counter-example:** Writing "never commit secrets or break public APIs" in an agent instruction file without a deterministic secret scanner, schema-diff check, or ownership gate.

---

## 3. One Canonical Source Per Fact (SSoT)

The rule that every normative fact (API signature, configuration default, ownership rule, release change, architectural decision) has exactly one authoritative origin. Downstream surfaces must link to, include, or mechanically generate from that source rather than duplicating prose.

- **Boundary:** Curated narrative summaries (such as customer-facing release notes derived from commit/PR history) are transformations of the canonical source, not independent competing truths.
- **Counter-example:** Hand-editing generated API reference documentation or maintaining parallel parameter tables in both a tutorial and a reference page.

---

## 4. Page-Level Diátaxis Quadrant Purity

The discipline of structuring every product-documentation page to serve exactly one user need from the Diátaxis 2×2 matrix:

| | Practical (Action) | Theoretical (Cognition) |
|---|---|---|
| **Acquisition (Study)** | **Tutorial** — teacher-led first success | **Explanation** — context, trade-offs, why |
| **Application (Work)** | **How-to Guide** — goal-oriented recipe | **Reference** — neutral, complete facts |

Purity is enforced **at the page level** with explicit cross-links between quadrants; directory layout scales by repository maturity rather than mandating four empty top-level folders in small repositories.

- **Boundary:** Diátaxis governs product learning and usage documentation only; operational and decision records follow separate lifecycles.
- **Counter-example:** Embedding a 40-row CLI flag table and an architecture debate inside a getting-started tutorial.

---

## 5. Lifecycle-Controlled Engineering Record

An engineering artifact whose primary purpose is deterministic operational execution, organizational accountability, decision provenance, or regulatory evidence rather than user capability building. These records follow explicit state machines, retention rules, and review cadences outside Diátaxis:

- **Operational Runbooks** — Stepwise, verified, rollback-capable procedures tied to live alerts and periodic drills.
- **Incident Postmortems** — Blameless, append-only event timelines with tracked remediation actions.
- **Architecture Decision Records (ADRs)** and **Requests for Comments (RFCs)** — Decision provenance and pre-decision design exploration.
- **API Contracts & Deprecations** — Compatibility-checked interface specifications with announced sunset windows.
- **Compliance Evidence Logs** — Timestamped, tamper-evident audit trails and attestations.

- **Boundary:** Rewriting an incident postmortem or a historical decision to match current taste destroys auditability; corrections use addenda or supersession.
- **Counter-example:** Filing an on-call database failover runbook as a Diátaxis "How-to Guide" without an owner, rollback verification, or drill cadence.

---

## 6. Archiving ADR Lifecycle

The dual-requirement governance model for Architecture Decision Records that preserves immutable compliance history without polluting active developer or AI agent context:

- New decisions enter as `Proposed` and transition to `Accepted` only after explicit human decision-owner approval (and security/compliance impact assessment when required by repository mode).
- Accepted decision substance is never edited in place. When architecture evolves, a new ADR is authored linking back (`Supersedes`), and the older ADR is moved to a dedicated superseded archive with only its status header updated (`Superseded by`) to maintain bidirectional traceability.

- **Boundary:** Active architectural discovery scans current accepted ADRs while excluding the superseded archive by default; auditors and archaeologists traverse the intact archive on demand.
- **Counter-example:** Either deleting superseded ADRs from the working tree (breaking SOC 2 / ISO / CRA audit trails) or leaving dozens of obsolete ADRs mixed among active ones (causing AI agents to implement retired patterns).

---

## 7. Non-Inferability Rule (Standing Context Budget)

The empirical constraint governing always-on AI instruction files: standing repository instructions must remain concise and contain **only** facts an engineer or agent cannot reliably infer from inspecting the codebase, manifests, and public docs (such as build/verify quirks, silent failure interactions, deprecated paths, protected no-touch boundaries, and static navigation pointers).

- **Boundary:** Volatile status trackers, dated to-do lists, and auto-generated codebase summaries violate both the non-inferability rule and prompt-prefix stability.
- **Counter-example:** Generating a 400-line AI summary describing directory names and obvious framework conventions into an always-loaded instruction file.

---

## 8. Repository Mode (`oss` | `commercial` | `open-core`)

The business-model classification that governs audience boundaries, legal artifacts, security posture, and release workflows:

- **`oss`** — Public source under an OSI-approved license; optimizes for 30-second contributor trust, transparent community governance, DCO/CLA rights, and free public-tier security tooling.
- **`commercial`** — Proprietary internal and/or external SaaS/licensed software; optimizes for internal service cards, alert-bound runbooks, change-management audit evidence, customer-safe release notes, and contractual/regulatory compliance.
- **`open-core`** — Publicly developed core combined with proprietary commercial extensions or hosted services; requires strict authority separation between public core documentation (with honest edition/license labeling) and private commercial/operational documentation.

- **Boundary:** Source-available licenses that fail OSI open-source criteria (such as BSL or FSL) must never be mislabeled as open source.
- **Counter-example:** Publishing internal hostnames, unreleased roadmap commitments, or customer-specific incident details inside a shared open-core public build.

---

## 9. Maturity Tier (`Tier 1` | `Tier 2` | `Tier 3`) & Escalation Trigger

A right-sizing scale preventing premature bureaucratic overhead:

- **Tier 1 (Solo OSS / Commercial MVP)** — Minimal trust, ownership, security-contact, secret-hygiene, and build-verification essentials.
- **Tier 2 (Active Community Library / Growing SaaS)** — Structured Diátaxis product docs, ownership routing, automated doc-tests, API breaking-change checks, ADR tracking, runbooks, and automated release/SBOM pipelines.
- **Tier 3 (Foundation OSS / Regulated Enterprise)** — Formal multi-maintainer governance or CAB segregation of duties, RFC graduation processes, full architecture dossiers, threat models, periodic DR drills, SLSA provenance, and 10-year compliance evidence retention.

- **Boundary:** Teams escalate to Tier N+1 **only when a concrete trigger fires** (first external contributor, first paying customer, multi-team ownership, first security report, or regulatory scope entry).
- **Counter-example:** Scaffolding foundation governance charters, multi-team ownership matrices, and RFC boards for a two-week solo prototype.

---

## 10. Information Plane Isolation & Leak Boundary

The hard separation between **Internal Engineering Planes** (incident runbooks, threat models, private vulnerability tickets, audit mappings, internal infrastructure topology) and **External / Public Planes** (public OSS docs, customer portals, trust centers, public API references, customer release notes).

- **Boundary:** In AI-assisted and open-core workflows, conditional formatting inside a public repository file is **not** a security boundary because raw repository trees and AI context windows can still read excluded blocks. Sensitive internal artifacts belong in access-restricted private repositories or isolated portals, reinforced by automated leak-scanning gates.
- **Counter-example:** Keeping production incident playbooks or unredacted security-ticket IDs inside hidden comment blocks of a public documentation repository.

---

## 11. Three-Tier Openness Taxonomy

The legal and governance classification separating **OSI Open Source** (licenses compliant with the Open Source Definition, permitting unrestricted commercial use, modification, and redistribution), **Source-Available / Fair Source** (licenses exposing readable source code while restricting hosting, commercial scale, fields of use, or conversion dates), and **Proprietary** (all-rights-reserved or custom commercial terms).

- **Boundary:** Only OSI-approved licenses qualify as open source; source-available and ethical-source terms must never be marketed or configured as open source, and permissive Boost (`BSL-1.0`) is distinct from source-available Business Source (`BUSL-1.1`).
- **Counter-example:** Labeling a repository as open source in its landing page or repository configuration while distributing its code under a Business Source or Fair Source license.

---

## 12. Obligation Trigger Boundary

The exact legal threshold at which a license's reciprocity, patent, or attribution duties activate: **internal use**, **binary or source distribution**, **library linking**, or **network service interaction** (such as network copyleft triggered by SaaS execution).

- **Boundary:** Standard distribution-triggered copyleft does not activate on unmodified network-only SaaS use, whereas network-copyleft licenses activate reciprocity across remote network interaction—including internal tools exposed to users over a network.
- **Counter-example:** Assuming standard copyleft licenses apply to hosted SaaS APIs, or treating network-copyleft code as obligation-free simply because binaries are never shipped to customers.

---

## 13. Copyright Ownership & Relicensing Authority (DCO vs. CLA)

The distinction between **Developer Certificate of Origin (DCO)**—a contributor's attestation that they have the right to submit code under the project's existing inbound license—and a **Contributor License Agreement (CLA)** or **IP Assignment**, which grants the maintainer broad rights required for future relicensing or commercial dual-licensing.

- **Boundary:** Relicensing or dual-licensing a codebase requires authorization from 100% of copyright holders (or CLA/assignment coverage); previously released open-source versions remain permanently forkable under their original license regardless of future license changes.
- **Counter-example:** Adopting a DCO sign-off workflow with the expectation that the project owner can later convert the codebase to a proprietary or source-available license without re-obtaining contributor consent.

---

## 14. SPDX Expression Algebra

The formal grammar for composing standardized license identifiers using **disjunctive dual-licensing (`OR`)**, **conjunctive multi-part licensing (`AND`)**, **exception pairing (`WITH`)**, and explicit version qualifiers (`-only` vs. `-or-later`) rather than deprecated bare family identifiers.

- **Boundary:** Dual-licensed artifacts giving downstream recipients a choice must use `OR`, whereas `AND` obligates every recipient to satisfy all listed licenses simultaneously; content-only dedications lacking patent grants do not belong on software code manifests.
- **Counter-example:** Writing `Apache-2.0 AND MIT` in a package manifest when intending to offer users a choice between `Apache-2.0 OR MIT`, or specifying a deprecated bare GNU identifier without `-only` or `-or-later`.
