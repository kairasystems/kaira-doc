# Kaira Doc (`kaira-doc`)

Deterministic documentation, archiving ADR, repository governance, and opt-in compliance suite pairing a zero-dependency `doc-guard` CLI (Node.js `>=20`) with progressive-disclosure `agentskills.io` workflows.

## 30-Second Quickstart

```sh
node bin/doc-guard.mjs doctor
node bin/doc-guard.mjs check
node --test
```

## CLI Commands (`doc-guard`)

- `doc-guard init [--mode oss|commercial|open-core] [--tier 1|2|3]` — detect languages from `references/lang-*.md` and write `.doc-guard.json`.
- `doc-guard check [--format text|json|sarif] [--base <ref>] [--changed-only] [--strict-freshness] [--compliance cra,soc2]` — run deterministic Tier × Mode, Diátaxis, freshness, link, ADR, advisory, `CODEOWNERS`, workflow, leak, and opt-in compliance checks.
- `doc-guard adr <new|supersede|index>` — maintain MADR 4.x records in `docs/adr/`, immutable archives in `docs/adr/superseded/`, and `docs/adr/README.md`.
- `doc-guard doctor` — inspect Node runtime, config, language profiles, optional adapters (`markdownlint-cli2`, `vale`, `lychee`, `zizmor`, `actionlint`, `oasdiff`), and sibling tools (`kaira-audit`, `floor-guard.mjs`).

## Specialized Skills (`skills/`)

| Skill | Invocation | Scope |
|---|---|---|
| [`diataxis-doc-writer`](skills/diataxis-doc-writer/SKILL.md) | Model-invoked | Page-level Diátaxis authoring & doctest verification in `docs/` |
| [`docs-drift-auditor`](skills/docs-drift-auditor/SKILL.md) | Model-invoked | Read-only branch/PR drift, link, freshness, and governance audits |
| [`repo-bootstrapper`](skills/repo-bootstrapper/SKILL.md) | User-invoked | Mode- and tier-gated repo scaffolding & `.doc-guard.json` setup |
| [`adr-architect`](skills/adr-architect/SKILL.md) | User-invoked | Immutable Archiving ADR creation, supersession, and indexing |
| [`release-changelog-curator`](skills/release-changelog-curator/SKILL.md) | User-invoked | Keep a Changelog drafts, `[OSS]`/`[Enterprise]` tags, redacted notes |
| [`repo-security-hardener`](skills/repo-security-hardener/SKILL.md) | User-invoked | Actions SHA pinning, `CODEOWNERS` locks, Trojan-Source & CRA/SOC 2 diffs |
| [`license-advisor`](skills/license-advisor/SKILL.md) | User-invoked | 8-question SPDX 3.29 license selection, DCO/CLA, and multi-artifact guidance |

Export self-contained, symlink-free client bundles to `.agents/skills/`, `.claude/skills/`, `.gemini/skills/`, and `.github/skills/`:

```sh
node scripts/export-skills.mjs --target <repo-dir>
```

## Documentation Map

- [ARCHITECTURE.md](ARCHITECTURE.md) — System layers, `doc-guard` pipeline, SSoT packaging, and sibling seams.
- [GLOSSARY.md](GLOSSARY.md) — Canonical domain vocabulary and accountability boundaries.
- [CONSTRAINTS.md](CONSTRAINTS.md) — Enforced quality floor and runtime dependency invariants.
- [docs/adr/README.md](docs/adr/README.md) — Active and superseded Architecture Decision Records.
- [SECURITY.md](SECURITY.md) — Vulnerability reporting policy.
- [CHANGELOG.md](CHANGELOG.md) — Release history.
- [LICENSE](LICENSE) — MIT License.
