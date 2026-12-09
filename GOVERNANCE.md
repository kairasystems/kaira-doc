# Governance

## Project Model

`kaira-doc` is an open-source MIT-licensed project (`mode: "oss"`, `tier: 2`) maintained under `kairasystems` by `@mikaodell`.

## Decision Making & ADRs

- Significant architectural, schema, CLI contract, and skill-topology decisions are recorded as MADR 4.x Architecture Decision Records in `docs/adr/` via `node bin/doc-guard.mjs adr new "<title>"`.
- Active records marked `Accepted` are immutable; changes to accepted decisions require creating a superseding record with `node bin/doc-guard.mjs adr supersede <id> "<title>"`, which moves the previous record into `docs/adr/superseded/`.
- All active and superseded decisions are indexed in [docs/adr/README.md](docs/adr/README.md).

## Protected Governance Locks

Changes to repository governance boundaries require maintainer review enforced by [`.github/CODEOWNERS`](.github/CODEOWNERS):

- `/.github/` and `/.github/workflows/`
- `/.forgejo/` and `/.forgejo/workflows/`
- `/AGENTS.md`, `/CLAUDE.md`, `/GEMINI.md`
- `/skills/`

## Quality Floor & Release Policy

- Pull requests must pass `node --test`, `node bin/doc-guard.mjs check`, and `agy plugin validate --strict --json .` with zero runtime npm dependencies.
- Releases follow [Semantic Versioning 2.0.0](https://semver.org/) and are documented in [CHANGELOG.md](CHANGELOG.md) following [Keep a Changelog 1.1.0](https://keepachangelog.com/).
