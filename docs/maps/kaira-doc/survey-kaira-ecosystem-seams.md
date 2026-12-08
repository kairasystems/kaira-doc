# Survey: Sibling Ecosystem Seams (`kaira-kit`, `kaira-audit`, `archify`)

- **Type:** `research` (AFK)
- **Status:** Decided (2026-12-09)

## Verified Sibling Interfaces & Ownership Boundaries

1. **`kaira-kit` (Workflow Rigor, TDD & Pre-Merge Floor Guards):**
   - **Standing Rule Discipline (`rules/AGENTS.md`):** Keep `AGENTS.md`/`GEMINI.md` tiny and static (navigation pointers only; never dates or volatile state); put judgement-call rules in `CODING_STANDARDS.md`; delegate reviews and large-input/small-answer lookups to fresh subagents; yield to dedicated skills (`Compose, don't compete`).
   - **Context-Budget Pattern:** 8/12 user-invoked skills set `disable-model-invocation: true` (`0` background token cost until invoked).
   - **Quality Bar & Floor Gate (`constraints-guard` / `floor-guard.mjs`):** Uses `CONSTRAINTS.md` + `.constraintsignore` + `floor-guard.mjs` (exits `0` clean, `1` violation, `2` operational error). `kaira-doc`'s `doc-guard.mjs` should follow this identical zero-dependency Node `>=20` ESM pattern and exit-code contract.
   - **ADR Lifecycle Alignment Note:** `kaira-kit`'s `grill-domain` currently specifies deleting superseded ADRs (relying on Git history). `kaira-doc` resolves this cleanly via the **Archiving ADR Model** (`docs/adr/superseded/`), and we should track whether a minimal 1-line cross-reference update to `grill-domain` is needed when finalizing lifecycle contracts.

2. **`kaira-audit` (Security, AST/SAST, Git Forensics & SARIF Workbench):**
   - **Exact CLI Surface (`@kairasystems/kaira-audit`):** `scan [dir]` (`--profile fast|deep|forensics|llm`, `--format sarif,json,markdown,junit`, `--fail-on error|warning|note|none`, `--baseline`, `--require`), `view [bundle-dir]`, `baseline <status|update|prune>`, `ci init`, and `doctor`. Exit codes: `0` clean, `1` policy failure, `2` operational failure / pre-write leak guard trip.
   - **Owned Scanners (Do NOT Duplicate in `kaira-doc`):** AST/graph coupling (`graph-ast`), Unicode smuggling (`unicode-smuggle`), agent/MCP surface scanning (`agent-surface`), PII/SPDX hygiene (`hygiene-compliance`), streaming Git-history secret/bloat forensics (`git-forensics`), and external SAST/SCA adapters (`ast-grep`, `gitleaks`, `bandit`, `ruff`, `mypy`, `clippy`, `osv-scanner`, `semgrep`).
   - **Seam:** `kaira-doc`'s `repo-security-hardener` and `docs-drift-auditor` handle *documentation/governance hygiene* (artifact matrix, Actions SHA-pins/`permissions`, `CODEOWNERS`, `SECURITY.md`, SBOM/CRA checklists, doc drift) and explicitly invoke/delegate deep code, secret-history, and SAST/SCA scanning to `kaira-audit`.

3. **`archify` & `archify-pr` (Visual Interactive HTML/SVG Diagrams & Explainers):**
   - **Inline Git Baseline:** Plain-text Mermaid (C4 L1–L2, sequence, lifecycle) committed directly in `ARCHITECTURE.md` and `docs/` remains the zero-dependency version-controlled baseline.
   - **Visual Handoff Seam:** When a team or user needs standalone interactive HTML/SVG/WebM architecture diagrams, one-page Explainers (`explainer`), or Camo-safe dual-theme PR architecture walkthroughs (`archify-pr`), `kaira-doc` yields to `archify` / `archify-pr` rather than reimplementing diagram renderers.
