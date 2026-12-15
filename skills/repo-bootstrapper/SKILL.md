---
name: repo-bootstrapper
description: "Bootstrap mode- and tier-gated documentation, Diataxis starters, CODEOWNERS locks, and doc-guard config for oss, commercial, or open-core repos. Use only on explicit user request; do NOT auto-invoke, overwrite files without confirmation, or leak Tier-3 ceremony onto Tier-1 repos."
license: MIT
compatibility: "Node.js >=20 for doc-guard CLI; portable across Antigravity, Claude Code, Gemini CLI, and GitHub Copilot."
disable-model-invocation: true
metadata:
  version: "0.1.0"
  category: "repository-scaffolding"
  tags: "bootstrap,init,scaffolding,codeowners,governance"
---

# Repo Bootstrapper

> **User-Invoked Only (`disable-model-invocation: true`):** Run this skill only on an explicit user request; if activated autonomously in a client that does not enforce `disable-model-invocation`, stop and ask for explicit user confirmation before running `doc-guard init` or scaffolding files.

Scaffold right-sized documentation and repository governance baselines tailored to **Mode** (`oss | commercial | open-core`) and **Maturity Tier** (`1 | 2 | 3`).

## When to Use (Positive Triggers)

- Initializing `doc-guard` (`.doc-guard.json`) and baseline governance files in a new or unconfigured repository.
- Escalating an existing repository from Tier 1 to Tier 2 or Tier 3 after an explicit escalation trigger fires.

## When NOT to Use & Guardrails

- **Human confirmation required:** Always confirm target `mode`, `tier`, license selection (for `oss`/`open-core`), and any existing-file overwrites before writing.
- **Zero Tier-3 leakage on Tier 1:** Never scaffold `docs/rfcs/`, `MAINTAINERS.md`, or empty `docs/{tutorials,how-to,reference,explanation}/` folders on Tier-1 repositories.
- **Opt-in compliance only:** Keep `compliance: []` by default unless the user explicitly requests `cra` or `soc2`.
- **Windows-safe `areas.yaml`:** Always place structured ownership config at `.github/areas.yaml` (never `.github/codeowners/areas.yaml` alongside `.github/CODEOWNERS`).

## Workflow

1. **Detect languages & baseline:** Review [Detection Rules](../../references/detection.md) and run `doc-guard doctor --format json`.
2. **Initialize config:** Run `doc-guard init --mode <oss|commercial|open-core> --tier <1|2|3>` (pass `--scaffold` for minimal missing starters, `--force` only after explicit human approval, or `doc-guard template add <id>` for individual curated templates such as `root/AI_POLICY.md`).
3. **Scaffold only required Tier × Mode artifacts** from `templates/`:
   - Tier 1 root files: [README](../../templates/root/README.md), [SECURITY](../../templates/root/SECURITY.md), [CHANGELOG](../../templates/root/CHANGELOG.md) (for `LICENSE` + DCO/CLA selection, delegate to `license-advisor` instead of ad-hoc prompts).
   - Tier 2+ additions: [CONTRIBUTING](../../templates/root/CONTRIBUTING.md), [SUPPORT](../../templates/root/SUPPORT.md), [CODEOWNERS](../../templates/governance/CODEOWNERS) (or [areas.yaml](../../templates/governance/areas.yaml) + [compile-codeowners.mjs](../../templates/scripts/compile-codeowners.mjs)), starter [Tutorial](../../templates/diataxis/tutorial.md), and [ADR Template](../../templates/records/adr.md) via `doc-guard adr new`.
4. **Keep `AGENTS.md` tiny & static:** Include only non-inferable build/verify commands, protected boundaries, and static navigation pointers.
5. **Verify:** Run `doc-guard check` and confirm `0` errors.

## Sibling Ecosystem Handoffs

- **Quality Floor & Constraints:** Recommend `floor-guard.mjs` (`kaira-kit`) with `CONSTRAINTS.md` for code-level anti-cheating enforcement.
- **Code & Secret Baseline:** Recommend `kaira-audit scan --profile fast` to establish initial SAST/secret hygiene alongside documentation scaffolding.
