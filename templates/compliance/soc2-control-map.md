---
record_type: compliance
owner: "@compliance-team"
last_reviewed: "2026-12-09"
audience: internal
---

# SOC 2 Type II Control Evidence Map (CC6–CC8)

> **Disclaimer:** Engineering control-mapping template only — not formal legal, regulatory, or CPA audit counsel. Validate final evidence sufficiency with your accredited SOC 2 auditor.

## 1. Observation Window & Scope

- **Type II Observation Window:** `<YYYY-MM-DD to YYYY-MM-DD (3–12 months)>`
- **Repository Mode:** `commercial` (private engineering plane)

## 2. Trust Services Criteria Mapping

| Control | Objective Summary | Repository / CI Evidence Pointer | Verification Cadence | Owner |
|---|---|---|---|---|
| **CC6** (Logical & Physical Access) | Enforce least-privilege access, MFA, SSO/SAML, and protected ownership boundaries | `.github/CODEOWNERS`, repository branch rulesets, quarterly RBAC review logs | Continuous + quarterly review | `@security-team` |
| **CC7** (System Operations) | Monitor security events, maintain IR/DR runbooks, and execute periodic drills | `docs/runbooks/`, `.github/workflows/`, `docs/security/threat-model.md` | Per alert + `<= 90d` drill cadence | `@sre-oncall` |
| **CC8** (Change Management) | Require linked tickets, risk/security impact review, rollback plans, peer approval, and CI gates | `.github/PULL_REQUEST_TEMPLATE.md`, `.github/CODEOWNERS`, `.github/workflows/` | Every production PR | `@engineering-leads` |

## 3. Continuous Evidence Collection

- Retain PR approvals, workflow logs, and runbook drill records across the full Type II observation period.
