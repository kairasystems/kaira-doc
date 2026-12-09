# Decision Ticket: Decide Skill Set Topology, Invocation Budget & Multi-Client Packaging

- **Type:** `grill` (HITL)
- **Status:** Decided (2026-12-09)
- **Output Target:** `docs/adr/superseded/0002-skill-topology-and-packaging.md`

## Context

Survey 1 confirmed `agy plugin validate --strict --json` accepts `skills/<name>/{SKILL.md,references/,templates/,scripts/}`, rejects UTF-8 BOMs, and expects `"logo"` in `plugin.json`. `kaira-kit` keeps 8/12 skills user-invoked (`disable-model-invocation: true`) with a tiny static `rules/AGENTS.md` (~2 KB) so KV prompt-prefix caches stay warm.

## Key Questions & Contrasting Shapes to Resolve

1. **Skill Count & Invocation Budget:**
   - **Shape 1 (6 Specialized Mode- & Language-Aware Skills):** `repo-bootstrapper`, `diataxis-doc-writer`, `adr-architect`, `docs-drift-auditor`, `release-changelog-curator`, `repo-security-hardener` (matching the 4-report synthesis), with explicit decision on which skills set `disable-model-invocation: true` vs. model-invoked on demand.
   - **Shape 2 (Leaner 4-Skill Consolidation):** Merging overlapping audit/hardening or release/drift surfaces to minimize ~100-token metadata footprint.
2. **Always-On Rule Footprint (`rules/AGENTS.md`):**
   - Should `kaira-doc` ship a minimal static `rules/AGENTS.md` pointer or ship **zero always-on rules** (0 background tokens until a skill is invoked)?
3. **Single-Source vs. Vendored References & Multi-Client Portability:**
   - How shared profiles (`detection.md`, `lang-*.md`, `model-*.md`) are stored (plugin-root shared `references/` + build/sync script vs. self-contained per-skill copies) and exposed via thin adapters/symlinks (`.agents/skills/`, `.claude/skills/`, `.github/skills/`) without failing `agy plugin validate --strict`.

## Prerequisites

- [Stage 1 Reframe Gate & Scope Locks](reframe-gate.md)
- [Survey: Antigravity Strict Plugin Validator & Multi-Client Schema](survey-plugin-and-skill-spec.md)

## Resolution

Locked in [ADR-0002: Skill Set Topology, Invocation Budget & Multi-Client Packaging](../../adr/superseded/0002-skill-topology-and-packaging.md):

- **Skill Topology & Invocation Budget (Shape 1 + Hybrid Split):** 6 specialized skills — 2 model-invoked (`diataxis-doc-writer`, `docs-drift-auditor`, ~200 tokens total) and 4 user-invoked with `disable-model-invocation: true` (`repo-bootstrapper`, `adr-architect`, `release-changelog-curator`, `repo-security-hardener`, `0` background tokens).
- **Always-On Rule Footprint:** Zero always-on `rules/*.md` files shipped (`0` standing tokens in non-doc sessions; `kaira-kit` owns global operating laws).
- **Shared References & Multi-Client Packaging (Shape A):** Plugin-root SSoT (`references/`, `templates/`) plus a zero-dependency Node `>=20` ESM `scripts/export-skills.mjs` packager targeting `.agents/skills/`, `.claude/skills/`, `.gemini/skills/`, and `.github/skills/` without Git-tracked symlinks.
- **Validation & Frontmatter Contract:** BOM-free UTF-8 + LF line endings, `"logo": "assets/logo.svg"` in `plugin.json`, and `agentskills.io` + `agy --strict` frontmatter (`version`, `tags`, `category` inside string-valued `metadata:`).
