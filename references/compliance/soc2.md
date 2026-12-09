# SOC 2 Type II (CC6–CC8) Engineering Compliance Pack

> **Disclaimer:** Engineering reference and checklist only — not formal legal, regulatory, or audit counsel. Consult qualified legal counsel and accredited CPA/audit firms for formal SOC 2 Type II readiness and attestation opinions.

This reference defines the deterministic `doc-guard` compliance baseline (`--compliance soc2`) for Trust Services Criteria **CC6** (Logical & Physical Access Controls), **CC7** (System Operations), and **CC8** (Change Management) across a 3–12 month Type II observation window.

## 1. Change Management PR Template (CC8)

`.github/PULL_REQUEST_TEMPLATE.md` (or `.github/pull_request_template.md`) must require three change-control fields on every production pull request:

1. **Linked Change Ticket:** Tracking issue, Jira, or Linear ticket identifier/link.
2. **Risk & Security Impact Assessment:** Explicit security, privacy, or operational risk evaluation.
3. **Rollback Plan:** Concrete back-out procedure verified before merge.

## 2. Ownership Locks & Access Governance (CC6 / CC8)

- `.github/CODEOWNERS` must exist and enforce all `ADR-0003` last-match governance locks (`/.github/`, `/.github/workflows/`, `/AGENTS.md`, `/CLAUDE.md`, `/GEMINI.md`, `/skills/`) with valid `@user`, `@org/team`, or email owners and zero later overrides.
- Pair repository `CODEOWNERS` enforcement with branch rulesets (zero direct pushes, `>= 1` independent peer approval, dismiss stale approvals, required CI status checks).

## 3. Operational & IR/DR Runbook Drill Cadence (CC7)

- `docs/runbooks/` must contain at least one operational/IR/DR Markdown runbook.
- Every runbook under `docs/runbooks/` must satisfy `ADR-0003` invariants (`record_type: runbook`, `audience: internal`, non-empty `owner`, `alert_ids`, 5 required sections, and a valid calendar `last_tested` date).
- Drill freshness is enforced deterministically: `last_tested` must remain within `review_cadence_days` (default `90` days, overridable per runbook via `review_cadence_days` or globally via `.doc-guard.json` `rules.runbookDrillCadenceDays`).

## 4. Control Evidence Mapping (`docs/compliance/soc2-control-map.md`)

`docs/compliance/soc2-control-map.md` must exist with:

- YAML frontmatter declaring `record_type: compliance`, non-empty `owner`, `last_reviewed`, and `audience: internal`.
- Explicit control mappings for **CC6**, **CC7**, and **CC8**.
- Concrete repository or CI evidence pointers (for example `.github/CODEOWNERS`, `.github/PULL_REQUEST_TEMPLATE.md`, `.github/workflows/`, `docs/runbooks/`, or `docs/security/`).

## 5. Information Plane Isolation (`GLOSSARY.md` §10)

- The `soc2` pack is strictly restricted to private `commercial` repositories (`mode: "commercial"`).
- `doc-guard check` rejects `--compliance soc2` and rejects internal compliance artifacts (`docs/compliance/`, `docs/runbooks/cra-reporting.md`, `docs/security/threat-model.md`) on `oss` and `open-core` public planes.
