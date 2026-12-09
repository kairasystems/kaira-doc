# ADR-0002: Skill Set Topology, Invocation Budget & Multi-Client Packaging

- **Status:** Superseded by [ADR-0007](../0007-seven-skill-topology-and-licensing.md)
- **Date:** 2026-12-09 · **Deciders:** Repository Owner (HITL Frontier Grill) · **Supersedes:** None

## Context & Decision Drivers

- Survey 1 (`agy plugin validate --strict --json`) verified that Antigravity accepts plugin-root `references/` and `templates/` alongside `skills/<name>/{SKILL.md,references/,templates/,scripts/}`, rejects UTF-8 BOMs, requires `"logo"` for zero validation notes, and accepts `agentskills.io`-compliant frontmatter placing `version` and `tags` inside a string-valued `metadata:` map.
- `kaira-kit` minimizes background KV prompt-prefix cache overhead by keeping high-impact workflows user-invoked (`disable-model-invocation: true`) and keeping standing rule footprints minimal.
- `GLOSSARY.md` §3 (*One Canonical Source Per Fact*) prohibits duplicating normative profiles across files, while §7 (*Non-Inferability Rule*) constrains always-on standing context budgets.
- `kaira-doc` must remain portable across Antigravity plugins and cross-client discovery paths (`.agents/skills/`, `.claude/skills/`, `.gemini/skills/`, `.github/skills/`) on Windows and POSIX checkouts without symlink breakage.

## Considered Options

### 1. Skill Topology
- **Shape 1 (Selected): 6 Specialized Mode- & Language-Aware Skills** — `repo-bootstrapper`, `diataxis-doc-writer`, `adr-architect`, `docs-drift-auditor`, `release-changelog-curator`, and `repo-security-hardener` (1:1 with the Master Synthesis). Maintains crisp read-only vs. write guardrails and unambiguous routing triggers.
- **Shape 2 (Rejected): 4 Consolidated Skills** — merges `docs-drift-auditor` + `repo-security-hardener` and folds release notes into docs/audit. Rejected because it mixes read-only audit posture with write/draft guardrails and overloads routing triggers.

### 2. Invocation Budget
- **Hybrid Split (Selected): 2 Model-Invoked + 4 User-Invoked** — `diataxis-doc-writer` and `docs-drift-auditor` auto-activate on demand (~200 tokens total catalog metadata), while `repo-bootstrapper`, `adr-architect`, `release-changelog-curator`, and `repo-security-hardener` set `disable-model-invocation: true` (`0` background tokens).
- **All User-Invoked (Rejected):** `0` background tokens across all 6 skills, but sacrifices ambient day-to-day Diátaxis authoring and PR drift auditing.
- **All Model-Invoked (Rejected):** maximizes discoverability, but adds ~600 background tokens and introduces accidental-trigger risk on high-impact scaffolding, ADR, release, and security-hardening flows.

### 3. Always-On Rule Footprint (`rules/AGENTS.md`)
- **Zero Always-On Rules (Selected):** `kaira-doc` ships no `rules/*.md` files (`0` standing tokens in non-documentation sessions); `kaira-kit` owns global operating laws and `kaira-doc` loads strictly on demand.
- **Tiny Static Pointer (Rejected):** an always-loaded `rules/AGENTS.md` (<=25 lines) pointing to slash commands and `doc-guard` adds ~250 standing tokens per session across unrelated coding tasks.

### 4. Shared References & Multi-Client Packaging
- **Shape A (Selected): Plugin-Root SSoT + Zero-Dependency Export Script** — single canonical `references/` and `templates/` at plugin root, plus `scripts/export-skills.mjs` (Node.js `>=20` ESM) to emit self-contained, Windows-safe bundles for `.agents/skills/`, `.claude/skills/`, `.gemini/skills/`, and `.github/skills/`.
- **Shape B (Rejected): Per-Skill Vendored Copies in Git** — copies shared 7-language and mode profiles into every `skills/<name>/` folder in Git, violating SSoT and creating maintenance drift.
- **Shape C (Rejected): Git-Tracked Symlinks** — avoids duplication, but breaks on default Windows checkouts lacking Developer Mode or `core.symlinks=true`.

## Decision

1. **6 Specialized Skills & Hybrid Invocation Budget:** We will ship 6 specialized skills with explicit invocation and guardrail boundaries:

| Skill (`SKILL.md`) | Invocation Mode | Background Cost | Primary Scope & Guardrail Boundary |
|---|---|---|---|
| `diataxis-doc-writer` | Model-invoked | ~100 tok | Write/refactor product docs (`docs/` only) with page-level Diátaxis purity; hands ADRs to `adr-architect` and runs doctests. |
| `docs-drift-auditor` | Model-invoked | ~100 tok | Read-only PR/branch doc-drift audit via `doc-guard`; never auto-rewrites production code or fabricates unrun test passes. |
| `repo-bootstrapper` | User-invoked (`disable-model-invocation: true`) | 0 tok | Mode- & tier-gated repo scaffolding (`oss` \| `commercial` \| `open-core`); requires human confirmation before overwrites or license choices. |
| `adr-architect` | User-invoked (`disable-model-invocation: true`) | 0 tok | Author or supersede ADRs in `docs/adr/` + `docs/adr/superseded/` via `doc-guard adr`; never edits `Accepted` substance or deletes history. |
| `release-changelog-curator` | User-invoked (`disable-model-invocation: true`) | 0 tok | Draft `CHANGELOG.md` and mode-aware release notes; read-only `git`/`gh` inspection, never executes `git tag` or package publish. |
| `repo-security-hardener` | User-invoked (`disable-model-invocation: true`) | 0 tok | Audit Actions SHAs, OpenSSF Scorecard, AI safety, and CRA/SOC 2 readiness; drafts diffs only, never mutates repo settings without per-item approval. |

2. **Zero Always-On Rules:** `kaira-doc` will ship zero `rules/*.md` files, preserving `0` background token overhead in non-documentation sessions while delegating global operating laws to `kaira-kit`.
3. **Plugin-Root SSoT + Zero-Dep Export Script (Shape A):**
   - Canonical shared profiles (`detection.md`, 7 `lang-*.md` profiles, mode deltas, and opt-in compliance packs) and curated templates live once at plugin root (`references/`, `templates/`).
   - A zero-dependency Node.js `>=20` ESM script (`scripts/export-skills.mjs`) generates self-contained skill bundles (resolving shared references cleanly without Git-tracked symlinks) targeting `.agents/skills/`, `.claude/skills/`, `.gemini/skills/`, and `.github/skills/`.
4. **Strict Plugin & Frontmatter Contract:**
   - All repository and plugin files use BOM-free UTF-8 encoding with LF line endings (`* text=auto eol=lf`).
   - `plugin.json` includes `"logo": "assets/logo.svg"` so `agy plugin validate --strict --json` reports `0` errors, `0` warnings, and `0` notes.
   - `SKILL.md` frontmatter adheres to `agentskills.io` + `agy --strict`: top-level `name`, `description` (what + when + when NOT), `license`, `compatibility`, `disable-model-invocation` (on the 4 user-invoked skills), optional `allowed-tools`, and string-valued `metadata: { version, tags, category }`.
   - Every skill includes positive triggers, negative boundary prompts, and deterministic `doc-guard` verification backing.

## Consequences

- **Positive:** Preserves ~200-token minimal background footprint while keeping high-impact workflows strictly user-gated; enforces single-source profiles across all 7 languages; ensures clean `agy plugin validate --strict` passes and Windows-safe multi-client distribution.
- **Negative:** Users invoking `repo-bootstrapper`, `adr-architect`, `release-changelog-curator`, or `repo-security-hardener` must explicitly trigger them via slash commands or skill names; `scripts/export-skills.mjs` requires integration testing when bundling cross-client targets.
- **Follow-up actions:** Unblock `Decide EU CRA / SOC 2 Packs, 7-Language Profiles & Sibling Seams` (`ADR-0004`) to lock the schema of plugin-root `references/lang-*.md` and opt-in compliance packs.

## Security, Privacy & Compliance Impact

- Keeping high-impact scaffolding, release, ADR, and security-hardening skills `disable-model-invocation: true` prevents unintended prompt-driven invocation of sensitive workflows.
- Excluding always-on `rules/*.md` files keeps standing prompt surfaces empty when `kaira-doc` is inactive, reducing indirect prompt-injection exposure.
- Generating cross-client exports from a single plugin-root SSoT prevents stale security/compliance instructions from lingering in forked client copies.

## References

- [GLOSSARY.md](../../GLOSSARY.md)
- [Stage 1 Reframe Gate & Scope Locks](../maps/kaira-doc/reframe-gate.md)
- [Survey: Antigravity Strict Plugin Validator & Multi-Client Schema](../maps/kaira-doc/survey-plugin-and-skill-spec.md)
- [Decision Ticket: Decide Skill Set Topology, Invocation Budget & Multi-Client Packaging](../maps/kaira-doc/decide-skill-topology-and-portability-adapters.md)
- [ADR-0001: Deterministic `doc-guard` CLI Architecture & Check Surface](0001-doc-guard-cli-architecture.md)
