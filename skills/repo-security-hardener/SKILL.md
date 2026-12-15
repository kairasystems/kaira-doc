---
name: repo-security-hardener
description: "Audit and draft remediation diffs for GitHub Actions SHA pinning, CODEOWNERS locks, advisory file Trojan-Source hygiene, and opt-in EU CRA / SOC 2 readiness. Use only on explicit user request; drafts diffs only, never mutates repo settings without per-item human approval, and provides no legal counsel."
license: MIT
compatibility: "Node.js >=20 for doc-guard CLI; portable across Antigravity, Claude Code, Gemini CLI, and GitHub Copilot."
disable-model-invocation: true
metadata:
  version: "0.1.0"
  category: "security-and-compliance"
  tags: "security,actions,codeowners,cra,soc2"
---

# Repo Security Hardener

> **User-Invoked Only (`disable-model-invocation: true`):** Run this skill only on an explicit user request; if activated autonomously in a client that does not enforce `disable-model-invocation`, stop and ask for explicit user confirmation before auditing or drafting security/compliance diffs.

> **Engineering-Only Disclaimer:** Templates and checks in this workflow support engineering governance and audit readiness only and do **not** constitute formal legal, regulatory, or compliance counsel.

Audit repository supply-chain controls, governance locks, advisory instruction safety, and opt-in EU CRA / SOC 2 Type II readiness, producing **reviewable diffs only**.

## When to Use (Positive Triggers)

- Hardening `.github/workflows/*.yml` (40-char SHA pins, least-privilege `permissions:`, `pull_request_target` safety, expression injection).
- Establishing or repairing `.github/CODEOWNERS` last-match locks (`.github/areas.yaml`), `SECURITY.md`, or Trojan-Source/budget hygiene on `AGENTS.md`/`SKILL.md`.
- Preparing opt-in `cra` or `soc2` compliance artifacts in `commercial` or `open-core` private repositories.

## When NOT to Use & Guardrails

- **No unconfirmed remote mutations:** NEVER mutate GitHub branch protections, rulesets, secrets, or org settings without explicit per-item human approval.
- **Respect plane isolation:** Never place `docs/compliance/`, `docs/runbooks/cra-reporting.md`, or `docs/security/threat-model.md` in `oss` or `open-core` public planes.
- **Do not reimplement SAST/forensics:** Hand AST vulnerability and Git-history secret scanning to `kaira-audit`.

## Workflow

1. **Run deterministic audit:** Execute `doc-guard check` (and `doc-guard check --compliance cra,soc2` only when opt-in packs are requested) plus `doc-guard doctor --format json` to probe `zizmor` and `actionlint`. Include SBOM/CRA license metadata (`license/*`) and CI dependency-license gates (`dependency-review-action` / `cargo-deny`) while delegating deep SCA to `kaira-audit`.
2. **Draft minimal hardening diffs** using canonical references & templates:
   - Governance & supply-chain locks: [CODEOWNERS](../../templates/governance/CODEOWNERS), [areas.yaml](../../templates/governance/areas.yaml), [SECURITY.md](../../templates/root/SECURITY.md), [dependency-review.yml](../../templates/governance/dependency-review.yml), and [cargo-deny.toml](../../templates/governance/cargo-deny.toml).
   - Opt-in OpenSSF OSPS Baseline: [OSPS Reference](../../references/compliance/osps.md) (`--compliance osps`, allowed on `oss`/`open-core` public planes).
   - Opt-in EU CRA pack: [CRA Reference](../../references/compliance/cra.md), [CRA Scope & Conformity](../../templates/compliance/cra-scope-and-conformity.md), [CRA Reporting Runbook](../../templates/compliance/cra-reporting.md), [Annex VII Manifest](../../templates/compliance/annex-vii-manifest.json), and [Threat Model](../../templates/compliance/threat-model.md).
   - Opt-in SOC 2 pack: [SOC 2 Reference](../../references/compliance/soc2.md), [SOC 2 Control Map](../../templates/compliance/soc2-control-map.md), and [PR Change-Control Template](../../templates/compliance/PULL_REQUEST_TEMPLATE.md).
3. **Verify:** Re-run `doc-guard check` (and `--compliance ...` if enabled) and confirm `0` errors.

## Sibling Ecosystem Handoffs

- **SAST, SCA, CVE & PII Scanning:** Recommend `kaira-audit scan --profile deep` for source/dependency vulnerability and license scanning, and `kaira-audit scan --profile forensics` for Git-history secret or bloat forensics.
- **Code Anti-Cheating Floor:** Pair with `floor-guard.mjs` (`kaira-kit`) to verify zero suppression comments, stubs, or skipped checks were introduced.
