---
record_type: postmortem
owner: "@incident-commander"
last_reviewed: "2026-12-09"
audience: internal
review_cadence_days: 180
---

# Incident Postmortem: <Incident ID and Title>

> **Append-Only Policy:** This record is blameless and append-only. Never rewrite historical timeline facts; append corrections under `## Addenda`.

## Summary

Concise summary of the incident, duration, customer impact, and resolution.

## Impact

- **Severity:** `<SEV-1 | SEV-2 | SEV-3>`
- **Duration:** `<YYYY-MM-DD HH:MM UTC – HH:MM UTC>`
- **Affected Scope:** `<users, endpoints, or regions>`

## Timeline (UTC)

- `HH:MM` — Detection / alert fired.
- `HH:MM` — Triage started and mitigation applied.
- `HH:MM` — Service recovered and verified.

## Root Cause & Contributing Factors

Explain the technical trigger and systemic contributing factors without assigning personal blame.

## What Went Well & What to Improve

- **Went well:** Effective alerts, runbooks, or containment controls.
- **To improve:** Detection gaps, manual steps, or missing guardrails.

## Action Items

| Action | Owner | Tracking Ticket | Due Date |
|---|---|---|---|
| `<Preventive engineering control>` | `@owner` | `<TICKET-ID>` | `<YYYY-MM-DD>` |

## Addenda

- _No addenda recorded._
