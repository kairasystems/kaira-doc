---
record_type: runbook
owner: "@oncall-team"
last_tested: "2026-12-09"
review_cadence_days: 90
audience: internal
alert_ids:
  - SERVICE_HIGH_ERROR_RATE
---

# Service Runbook: <Alert or Failure Mode>

## Symptoms

- Triggered alert IDs: `SERVICE_HIGH_ERROR_RATE`
- User-facing or telemetry symptoms observed in logs, metrics, or traces.

## Triage

1. Verify blast radius and recent deployments (`git log -n 5`).
2. Inspect error budget, saturation metrics, and downstream dependency health.

## Mitigation

1. Apply immediate containment (rate limit, feature flag disable, or traffic shift).
2. Confirm error rate returns below alert threshold before closing mitigation.

## Rollback

1. Revert the offending deployment or configuration change to the last known-good revision.
2. Verify readiness probes and smoke checks pass after rollback.

## Escalation

- **Primary On-Call:** `@oncall-team`
- **Secondary / Incident Commander:** Escalate if mitigation or rollback does not stabilize within 15 minutes.
