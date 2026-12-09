# Contributing

Thank you for contributing. This guide defines the contributor sign-off policy, local verification workflow, and pull-request standards.

## Contributor Rights & Sign-Off Policy

Select **one** option below and delete the unused block (for commercial internal repositories, replace with your internal change-control policy):

### Option A: Developer Certificate of Origin (DCO)

Contributions are accepted under the repository's inbound license. Certify every commit with `git commit -s` to append a `Signed-off-by` line attesting you have the right to submit the work under the project's license:

```text
Signed-off-by: Your Name <you@example.com>
```

### Option B: Contributor License Agreement (CLA)

Required for `open-core` or dual-licensed projects where contributions may ship in commercial editions (`ee/LICENSE`). Contributors must execute the Individual CLA (and Corporate CLA where employer IP rules apply) before pull requests can be merged.

## Local Setup & Verification

1. Install dependencies and run the project test suite.
2. Run deterministic documentation and governance checks:

```sh
doc-guard check
```

## Pull Request Expectations

- Keep changes scoped to one concern and update relevant Diátaxis docs under `docs/`.
- Record significant architectural decisions as ADRs via `doc-guard adr new "<title>"` (never edit `Accepted` ADR bodies in place).
- Ensure `.github/CODEOWNERS` locks and workflow SHA pins pass CI before requesting review.
