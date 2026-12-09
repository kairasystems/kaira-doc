---
record_type: compliance
owner: "@security-team"
last_reviewed: "2026-12-09"
review_cadence_days: 90
audience: internal
---

# Product Cybersecurity Risk Assessment & Threat Model

> **Disclaimer:** Engineering threat-modeling template only — not formal legal, regulatory, or audit counsel.

## 1. Scope & Trust Boundaries

- **System / Product:** `<product-name>`
- **Architecture Reference:** `<link-to-internal-c4-architecture>`
- **Trust Boundaries:** Client/edge ingress, remote data processing APIs, CI/CD release pipeline, third-party dependencies.

## 2. Assets & Data Classification

| Asset | Classification | Confidentiality / Integrity / Availability Impact |
|---|---|---|
| Signing keys & OIDC tokens | Restricted | High / High / Medium |
| Customer tenant data | Confidential | High / High / High |
| Release SBOM & Annex VII dossier | Internal / Audit | Medium / High / Medium |

## 3. STRIDE Threat Analysis

| Threat Category | Scenario | Existing Controls | Residual Risk | Mitigation Owner |
|---|---|---|---|---|
| **Spoofing** | Forged release artifact or unsigned SBOM | OIDC trusted publishing, Sigstore attestations, 40-char GitHub Action SHA pins | Low | `@release-engineering` |
| **Tampering** | Compromised dependency or unauthorized workflow edit | `CODEOWNERS` locks, branch rulesets, CycloneDX/SPDX SBOM + EUVD monitoring | Low | `@security-team` |
| **Repudiation** | Missing audit trail for production changes | Linked change ticket, PR risk/rollback fields, immutable WORM logs | Low | `@platform-team` |
| **Information Disclosure** | Internal runbooks or hostnames leaked to public docs | Private plane isolation, `doc-guard check` leak scanner, secret scanning | Low | `@security-team` |
| **Denial of Service** | Unbounded ingress or dependency exhaustion | Rate limits, automated failover, IR/DR runbooks | Medium | `@sre-oncall` |
| **Elevation of Privilege** | Over-scoped CI `GITHUB_TOKEN` or admin bypass | Least-privilege workflow `permissions`, MFA + RBAC reviews | Low | `@security-team` |

## 4. Mitigations & Residual Risk Acceptance

- Track open risk items with SLA targets and executive sign-off for any documented risk acceptance.

## 5. Review Cadence

- Re-evaluate quarterly (`review_cadence_days: 90`) and on every major architecture or trust-boundary change.
