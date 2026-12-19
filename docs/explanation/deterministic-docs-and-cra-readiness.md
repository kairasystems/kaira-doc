---
diataxis: explanation
owner: "@mikaodell"
last_reviewed: "2026-12-19"
audience: public
review_cadence_days: 90
---

# Deterministic Docs, Immutable ADRs & Commercial EU CRA Readiness

Documentation and compliance checks fail in two opposite ways: either they rely on manual review checklists that drift silently, or they drop heavy enterprise compliance templates onto small public MIT repositories where internal threat models and runbooks do not belong.

`kaira-doc` (`v0.2.2`, MIT, Node.js `>=20.0.0` ESM, zero runtime dependencies) separates authoring workflows from deterministic verification (`doc-guard`) and isolates public OSS planes from private commercial compliance planes.

## Why `--compliance cra` Requires `mode: "commercial"`

EU Cyber Resilience Act (CRA) and SOC 2 evidence artifacts — scope and conformity assessments (`docs/compliance/cra-scope-and-conformity.md`), vulnerability reporting runbooks (`docs/runbooks/cra-reporting.md`), threat models (`docs/security/threat-model.md`), and Annex VII manifests (`docs/compliance/annex-vii-manifest.json`) — frequently reference internal operational processes, escalation paths, or unpublished security details.

In `src/checks/compliance.mjs`, `doc-guard` enforces strict **plane isolation**:

- Passing `--compliance cra` (or enabling `compliance: ["cra"]` / `["soc2"]` in `.doc-guard.json`) on an `oss` or `open-core` repository emits **`compliance/plane-isolation` (`error`)**.
- Placing files under `docs/compliance/`, `docs/runbooks/`, `docs/security/`, `docs/postmortems/`, or marking a document `audience: internal` on a public `oss` or `open-core` plane fails with the same rule.
- Compliance packs run strictly in private **`mode: "commercial"`** repositories.

> **Disclaimer:** Opt-in EU CRA and SOC 2 compliance checks and templates support engineering governance only and do **not** constitute formal legal counsel.

## Immutable MADR 4.x ADRs & Brand Contracts

Beyond plane isolation, `doc-guard check` verifies:

- **Tier x Mode Matrix:** Scales required root artifacts from lean Tier 1 (`README.md`, `LICENSE`, `SECURITY.md`, `CHANGELOG.md`) to Tier 2 Diátaxis quadrants, `CONTRIBUTING.md`, `CODEOWNERS`, and `docs/adr/`.
- **Immutable Archiving ADRs:** `Accepted` ADR bodies cannot be rewritten in place on diff-scoped runs (`--base <ref>`); changes require `doc-guard adr supersede <id> "<title>"`, moving the superseded record to `docs/adr/superseded/` and regenerating `docs/adr/README.md`.
- **Brand & Encoding Contracts:** BOM-free UTF-8 checks (`core/no-utf8-bom`), relative link checks, GitHub/Forgejo workflow SHA pinning, and opt-in `rules.brand` (`forbiddenHex`, `forbidRoundedRx`).

## Reproduce Locally (`"private": true` — Clone + Node)

```sh
git clone https://github.com/kairasystems/kaira-doc.git
cd kaira-doc
node bin/doc-guard.mjs doctor
node bin/doc-guard.mjs check --strict-freshness
node --test test/dogfood.test.mjs
```

Note: `doc-guard` does not accept a `--cwd` flag — run it from the target repository root directory.
