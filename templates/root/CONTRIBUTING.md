# Contributing

Thank you for contributing. This guide defines the local verification workflow and pull-request standards.

<!-- For OSS repositories: specify DCO (`git commit -s`) or CLA sign-off requirements. -->
<!-- For commercial repositories: link internal onboarding and PR change-control policies. -->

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
