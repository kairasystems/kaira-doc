---
name: license-advisor
description: "Guide purpose-driven software and multi-artifact license selection (SPDX 3.29, DCO vs. CLA, open-core ee/LICENSE, and REUSE.toml) via an 8-question wizard, curated templates, and doc-guard verification. Use only on explicit user request; NEVER select licenses or relicense autonomously without explicit human confirmation and legal disclaimer."
license: MIT
compatibility: "Node.js >=20 for doc-guard CLI; portable across Antigravity, Claude Code, Gemini CLI, and GitHub Copilot."
disable-model-invocation: true
metadata:
  version: "0.1.0"
  category: "licensing-governance"
  tags: "licensing,spdx,oss,open-core,dco,cla,reuse"
---

# License Advisor

> **User-Invoked Only (`disable-model-invocation: true`):** Run this skill only on an explicit user request; if activated autonomously in a client that does not enforce `disable-model-invocation`, stop and ask for explicit user confirmation before selecting licenses or editing files.

> **Engineering-Only / Non-Legal-Counsel Disclaimer:** This workflow provides deterministic engineering governance and licensing frameworks only and does **not** constitute formal legal counsel. Every license selection, exception, or relicensing change requires explicit human confirmation (and IP counsel review where material).

Guide purpose-matched license selection across code, documentation, datasets, fonts, hardware, and AI model weights using canonical SPDX 3.29 metadata and curated templates.

## When to Use (Positive Triggers)

- Selecting a license for a new or existing software, documentation, dataset, font, hardware, or AI-weight repository.
- Evaluating DCO (`git commit -s`) vs. CLA contributor rights, `open-core` `ee/LICENSE` separation, or `REUSE.toml` / `multiArtifactPaths` layouts.
- Resolving `doc-guard` `license/*` findings (`non-osi-in-oss`, `manifest-mismatch`, `bsl-busl-collision`, `cc-on-code-manifest`, `missing-notice`).

## When NOT to Use & Guardrails

- **Never act autonomously:** Never write `LICENSE`, `NOTICE`, `ee/LICENSE`, `CONTRIBUTING.md`, or manifest license fields without explicit human confirmation.
- **No unverified relicensing:** Never recommend or execute relicensing without verifying 100% copyright-holder or CLA assignment coverage; warn that prior OSI releases remain permanently forkable.
- **No SCA or per-file header crawling:** Do not duplicate transitive lockfile SCA or per-source-file SPDX crawling (`kaira-audit` / `reuse lint` ownership).
- **Scoped handoffs:** Hand off generic tier/mode scaffolding to `repo-bootstrapper`, standalone ADR authoring to `adr-architect`, and security/CRA hardening to `repo-security-hardener`.

## Workflow

1. **Inspect baseline & load SSoT:** Run `doc-guard check --format json` and `doc-guard doctor --format json`; inspect root `LICENSE*`, manifests, `CONTRIBUTING.md`, and `REUSE.toml`. Load [Decision Framework](../../references/licensing/decision-framework.md), [Multi-Artifact Matrix](../../references/licensing/multi-artifact-matrix.md), [DCO/CLA & Relicensing](../../references/licensing/dco-cla-and-relicensing.md), and [SPDX 3.29 Catalog](../../references/licensing/catalog.json).
2. **Walk all 8 decision questions:** (1) artifact type, (2) business model, (3) cloud-competition shield, (4) patent grant stance, (5) community vs. reciprocity, (6) relicensing/CLA authority, (7) distribution form, (8) EU/CRA regulatory posture.
3. **Present 2–3 ranked options:** Map answers against the 30-scenario matrix, detailing obligation triggers, compatibility traps (`BSL-1.0` vs. `BUSL-1.1`, `AND` vs. `OR`, `CC-*` on code), and DCO vs. CLA implications.
4. **Confirm & emit curated artifacts:** After explicit human confirmation, copy curated texts from [License Templates](../../templates/licenses/) (and [CONTRIBUTING](../../templates/root/CONTRIBUTING.md) / [README](../../templates/root/README.md)), populate all placeholders, update root manifests, and configure `rules.license.multiArtifactPaths` / `REUSE.toml` if multi-artifact.
5. **Offer ADR capture:** Always offer an `adr-architect` handoff to record the license and DCO/CLA rationale durably in `docs/adr/`.
6. **Verify:** Run `doc-guard check` and confirm `0` `license/*` errors.

## Sibling Ecosystem Handoffs

- **Deep Dependency SCA & Per-File SPDX:** Recommend `kaira-audit scan --profile deep` (and `reuse lint` in CI) for transitive lockfile license crawling and per-file header/PII hygiene.
- **Decision Provenance:** Hand off to `adr-architect` when the user accepts recording the licensing decision as an immutable ADR.
