---
name: adr-architect
description: "Author, index, and supersede Architecture Decision Records using the immutable Archiving ADR Lifecycle in docs/adr/ and docs/adr/superseded/. Use only on explicit user request; do NOT edit Accepted ADR substance in place or delete superseded ADR files."
license: MIT
compatibility: "Node.js >=20 for doc-guard CLI; portable across Antigravity, Claude Code, Gemini CLI, and GitHub Copilot."
disable-model-invocation: true
metadata:
  version: "0.1.0"
  category: "architecture-governance"
  tags: "adr,madr,architecture,supersede,decision-record"
---

# ADR Architect

> **User-Invoked Only (`disable-model-invocation: true`):** Run this skill only on an explicit user request; if activated autonomously in a client that does not enforce `disable-model-invocation`, stop and ask for explicit user confirmation before reading or modifying files.

Manage the **Archiving ADR Lifecycle** deterministically via `doc-guard adr`, preserving immutable compliance provenance while keeping active developer and AI context clean.

## When to Use (Positive Triggers)

- Recording a new architectural decision (`Proposed` or human-approved `Accepted`) in `docs/adr/NNNN-slug.md`.
- Superseding a retired `Accepted` decision by archiving it into `docs/adr/superseded/` with bidirectional traceability links.
- Rebuilding `docs/adr/README.md` (`Active ADRs` and `Superseded Archive` tables).

## When NOT to Use & Guardrails

- **Never edit `Accepted` ADR body text in place:** `doc-guard check --base <ref>` blocks mutations to `Accepted` ADR bodies (`adr/accepted-body-mutated`). Evolve decisions only by supersession.
- **Never delete superseded ADRs:** Move retired ADRs to `docs/adr/superseded/` with only the `- **Status:**` header updated.
- **Human decision-owner gate:** New decisions start as `Proposed`; transition to `Accepted` only after explicit human decision-owner confirmation.
- **Licensing & relicensing awareness:** When recording distribution, ecosystem, or governance changes, verify DCO/CLA and relicensing impacts in [DCO/CLA & Relicensing](../../references/licensing/dco-cla-and-relicensing.md).

## Workflow

1. **Review existing decisions:** Inspect `docs/adr/README.md` and use [ADR Template](../../templates/records/adr.md) for MADR 4.x header conventions.
2. **Create or supersede deterministically:**
   - New ADR: `doc-guard adr new "<Decision Title>"`
   - Supersede existing ADR: `doc-guard adr supersede <NNNN> "<Replacement Title>"`
   - Rebuild index after manual header edits: `doc-guard adr index`
3. **Author concise content:** Populate `Context & Decision Drivers`, `Considered Options` (with explicit rejected alternatives), `Decision`, `Consequences`, `Security, Privacy & Compliance Impact`, and `References`.
4. **Verify:** Run `doc-guard check` (`--base <ref>` when comparing against main) to confirm header validity, bidirectional links, archive placement, and `docs/adr/README.md` sync.

## Sibling Ecosystem Handoffs

- **Interactive Architecture Diagrams:** Hand off to `archify` when a decision benefits from an interactive HTML/SVG/WebM architecture diagram or Explainers beyond plain-text Git Mermaid.
