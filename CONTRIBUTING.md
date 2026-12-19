# Contributing to Kaira Doc

Organization-wide Stadium OSS rules (scoped intake, pre-PR alignment for new features, DCO `Signed-off-by` certification, and AI-assistance disclosure) are inherited from [`kairasystems/.github/CONTRIBUTING.md`](https://github.com/kairasystems/.github/blob/main/CONTRIBUTING.md) and [`AI_POLICY.md`](https://github.com/kairasystems/.github/blob/main/AI_POLICY.md).

This file lists only `kaira-doc`-specific verification and repository rules.

## Local Setup & Verification

Requires Node.js `>=20.0.0` with zero runtime npm dependencies.

```sh
node --test
node bin/doc-guard.mjs check --strict-freshness
agy plugin validate --strict --json .
```

## Repository-Specific Rules

- Use BOM-free UTF-8 encoding and LF (`\n`) line endings across all files.
- Update relevant Diátaxis documentation under `docs/` (`tutorials/`, `how-to/`, `reference/`, `explanation/`) when user-facing behavior changes.
- Record significant architectural decisions as Archiving ADRs via `node bin/doc-guard.mjs adr new "<title>"` (never edit `Accepted` ADR bodies in place; use `adr supersede`).
- Keep `.github/CODEOWNERS` governance locks and GitHub/Forgejo workflow SHA pins intact.
