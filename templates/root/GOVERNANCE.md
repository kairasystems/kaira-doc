# Project Governance

## Governance Model

This project operates under a maintainer-led **Stadium** governance model: bug fixes and documentation improvements are welcome via pull request; architectural changes and new features require pre-PR alignment via an Issue, Discussion, or Architecture Decision Record (`docs/adr/`).

## Decision Making

- Routine maintenance and bug fixes require review from at least one code owner (`.github/CODEOWNERS`).
- Breaking API, governance, or security changes require an `Accepted` ADR under `docs/adr/`.

## Protected Paths

Governance files, CI workflows, and AI instruction files are protected by last-match locks in `.github/CODEOWNERS`.
