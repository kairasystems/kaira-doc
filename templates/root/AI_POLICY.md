# AI-Assisted Contribution Policy

## Core Principle: Human Accountability

AI coding assistants may be used to draft code, tests, or documentation, **provided a human contributor reviews every line, executes the verification suite locally, and takes full technical and legal responsibility** for the submitted pull request.

## Mandatory Disclosure & Verification

Every AI-assisted pull request must:

1. Disclose the AI tool(s) used in the pull request description.
2. Confirm that the contributor personally read, understood, and tested every modified line.
3. Pass all deterministic repository gates (`doc-guard`, `floor-guard`, and automated tests) with zero silenced checkers, skipped tests, or unverified claims.
4. Certify DCO (`git commit -s` / `Signed-off-by`) compliance.

Unreviewed or bulk AI-generated pull requests may be closed without review to protect maintainer bandwidth.
