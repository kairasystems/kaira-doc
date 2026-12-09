---
record_type: runbook
owner: "@security-oncall"
last_tested: "2026-12-09"
audience: internal
alert_ids:
  - CRA_ACTIVELY_EXPLOITED_VULN
  - CRA_SEVERE_INCIDENT
---

# EU CRA Article 14 ENISA SRP Incident & Vulnerability Reporting Runbook

> **Disclaimer:** Engineering operational runbook template only — not formal legal counsel. Coordinate all external regulatory submissions through designated security and legal contacts.

## Symptoms

- Confirmed or suspected **actively exploited vulnerability** affecting a distributed product with digital elements or its remote data processing service.
- Confirmed **severe incident** having an impact on the security of the product with digital elements.
- Triggered alerts: `CRA_ACTIVELY_EXPLOITED_VULN` or `CRA_SEVERE_INCIDENT`.

## Triage

1. Open a private incident channel and assign an Incident Commander within 15 minutes.
2. Confirm affected product versions, distributed artifacts, and EU Member States impacted.
3. Verify MFA-protected EU Login access to the **ENISA Single Reporting Platform (SRP)** (no automated submission API; manual portal submission required):
   - **Primary ENISA SRP Reporter:** `<primary-contact-name>` (`<primary-email>`)
   - **Backup ENISA SRP Reporter:** `<backup-contact-name>` (`<backup-email>`)
   - **Designated National CSIRT:** `<csirt-name-and-member-state>`
4. Start the Article 14 statutory reporting clock:
   - **<= 24 hours (Early Warning):** Product name, nature of suspected malicious activity, and affected Member States — do not delay for root cause.
   - **<= 72 hours (Notification):** Technical details, initial severity/impact assessment, active mitigations, and user guidance.
   - **Final Report:** **<= 14 days** after corrective measure availability (vulnerabilities) or **<= 1 month** after the 72-hour notification (severe incidents).

## Mitigation

1. Deploy containment controls, feature flags, WAF rules, or emergency patches to stop active exploitation.
2. Generate updated CycloneDX/SPDX SBOM and VEX/EUVD advisory status (`doc-guard check --compliance cra`).
3. Publish coordinated customer guidance and security-update instructions once mitigation is verified.

## Rollback

1. If an emergency mitigation causes service regression, revert the mitigation commit and restore previous known-good release artifacts.
2. Document any rollback in the ENISA SRP 72-hour or final update and notify affected customers.

## Escalation

- **0–30 min:** Page `@security-oncall` and Legal Incident Lead.
- **<= 24 hours:** Submit **24h Early Warning** on ENISA SRP (Primary or Backup EU Login holder).
- **<= 72 hours:** Submit **72h Notification** on ENISA SRP with technical assessment.
- **<= 14 days / <= 1 month:** Submit **Final Report** on ENISA SRP and archive evidence in immutable WORM storage.
