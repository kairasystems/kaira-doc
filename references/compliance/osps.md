# OpenSSF OSPS Baseline Reference (`--compliance osps`)

> **Engineering-Only Disclaimer:** This pack verifies deterministic repository controls aligned with the OpenSSF Open Source Project Security (OSPS) Baseline (Level 1–2) and does not constitute formal certification or legal counsel.

## Overview

The **OpenSSF OSPS Baseline** defines maturity-tiered (`Level 1–3`) security, documentation, legal, and build-release controls for open-source repositories, mapped to EU CRA and NIST SSDF. Unlike `cra` and `soc2` (which are restricted to private `commercial` planes), the `osps` pack is designed for public `oss` and `open-core` repositories.

## Deterministic Controls Verified by `doc-guard --compliance osps`

| Rule ID | OSPS Control Family | Verification |
|---|---|---|
| `compliance/osps-security-policy` | Vulnerability Management | Non-empty `SECURITY.md` (or org-inherited via `rules.orgHealth.inherited`). |
| `compliance/osps-license` | Legal | Valid OSI-approved root `LICENSE` file. |
| `compliance/osps-governance-docs` | Documentation & Governance | Non-empty `README.md`, `CONTRIBUTING.md` (or org-inherited), and `CHANGELOG.md`. |
| `compliance/osps-ci-hygiene` | Build & Release | Automated CI workflow under `.github/workflows/` or `.forgejo/workflows/` (paired with `workflows/*` SHA pinning & least-privilege `permissions`). |
| `compliance/osps-dependency-updates` | Quality & Supply Chain | `.github/dependabot.yml` or `renovate.json` (`warning` at Tier 1, `error` at Tier 2+). |
