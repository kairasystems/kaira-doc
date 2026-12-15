# Architecture Overview

Concise `arc42` + `C4` architecture summary for `<project-name>`.

## 1. System Context & Goals

Describe the primary problem solved, target users, and non-negotiable quality attributes (reliability, security, latency, zero-dependency portability).

## 2. Container / Subsystem Map

```mermaid
flowchart LR
  User["User / CI"] --> Core["Core Engine"]
  Core --> Store["Storage / Artifacts"]
```

## 3. Architectural Decisions

All material design choices are recorded as immutable Architecture Decision Records in `docs/adr/README.md`.
