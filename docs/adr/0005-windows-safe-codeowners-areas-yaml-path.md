# ADR-0005: Windows-Safe CODEOWNERS areas.yaml Path

- **Status:** Accepted
- **Date:** 2026-12-09 · **Deciders:** Repository Owner (Empirical Windows Verification) · **Supersedes:** None

## Context & Decision Drivers

- [ADR-0003](0003-lifecycle-records-and-template-contracts.md) §3 specified compiling `.github/codeowners/areas.yaml` into `.github/CODEOWNERS`.
- Empirical testing on Windows NTFS (and default case-insensitive macOS APFS) showed that `.github/codeowners/` (directory) and `.github/CODEOWNERS` (file) share the same case-folded path inside `.github/` and cannot coexist (`EISDIR` on write).
- `kaira-doc` requires cross-platform Windows/macOS/Linux parity without git symlink or case-sensitivity prerequisites ([ADR-0002](0002-skill-topology-and-packaging.md)).

## Considered Options

- **Option A (Selected): Canonical `.github/areas.yaml` with 3-Path Resolution** — place the canonical ownership source at `.github/areas.yaml` (and check `.github/areas.yaml`, `.github/ownership/areas.yaml`, then `.github/codeowners/areas.yaml` on case-sensitive POSIX systems), emitting an actionable collision error if `.github/CODEOWNERS` resolves to a directory.
- **Option B (Rejected): Move `CODEOWNERS` to `docs/CODEOWNERS` or Root** — keeps `.github/codeowners/areas.yaml`, but breaks the `.github/CODEOWNERS` convention locked across [ADR-0003](0003-lifecycle-records-and-template-contracts.md) and the Tier 2+ artifact matrix.

## Decision

1. **Canonical Path:** `.github/areas.yaml` replaces `.github/codeowners/areas.yaml` from [ADR-0003](0003-lifecycle-records-and-template-contracts.md) §3 as the canonical cross-platform `areas.yaml` source when targeting `.github/CODEOWNERS`.
2. **Resolution Order:** `doc-guard check` and `templates/scripts/compile-codeowners.mjs` resolve the first existing file in order:
   1. `.github/areas.yaml`
   2. `.github/ownership/areas.yaml`
   3. `.github/codeowners/areas.yaml` (case-sensitive POSIX fallback; on case-insensitive filesystems where `.github/CODEOWNERS` is a directory, `doc-guard check` emits `codeowners/areas-yaml-invalid` recommending `.github/areas.yaml`).

## Consequences

- **Positive:** `areas.yaml` compilation and drift validation work identically on Windows, macOS, and Linux without touching accepted `ADR-0003` substance.
- **Negative:** Implementations and templates check three candidate paths instead of one fixed path.

## Security, Privacy & Compliance Impact

- Preserves deterministic `.github/CODEOWNERS` last-match governance lock verification (`/.github/`, `/.github/workflows/`, `/AGENTS.md`, `/CLAUDE.md`, `/GEMINI.md`, `/skills/`) across all developer and CI operating systems.

## References

- [ADR-0002: Skill Set Topology, Invocation Budget & Multi-Client Packaging](0002-skill-topology-and-packaging.md)
- [ADR-0003: Lifecycle Record Schemas, Archiving ADRs & Template Contracts](0003-lifecycle-records-and-template-contracts.md)
