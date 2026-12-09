# Contributing to Kaira Doc

Thank you for contributing to `kaira-doc`. This guide defines the contributor sign-off policy, local verification workflow, and pull-request expectations.

## Developer Certificate of Origin (DCO)

Contributions are accepted under the repository's [MIT License](LICENSE). Certify every commit with `git commit -s` to append a `Signed-off-by` line attesting you have the right to submit the work under the project's license:

```text
Signed-off-by: Your Name <you@example.com>
```

## Local Setup & Verification

Requires Node.js `>=20.0.0` with zero runtime npm dependencies.

```sh
node --test
node bin/doc-guard.mjs check --strict-freshness
agy plugin validate --strict --json .
```

## Pull Request Expectations

- Keep changes scoped to one concern and maintain zero runtime dependencies in `package.json`.
- Use BOM-free UTF-8 encoding and LF (`\n`) line endings across all files.
- Update relevant Diátaxis documentation under `docs/` (`tutorials/`, `how-to/`, `reference/`, `explanation/`) when user-facing behavior changes.
- Record significant architectural decisions as Archiving ADRs via `node bin/doc-guard.mjs adr new "<title>"` (never edit `Accepted` ADR bodies in place; use `adr supersede`).
- Never weaken `CONSTRAINTS.md`, add suppression comments, or skip tests to pass checks.
- Ensure `.github/CODEOWNERS` governance locks and GitHub/Forgejo workflow SHA pins remain intact.
