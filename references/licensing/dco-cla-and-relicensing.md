# Copyright Ownership, DCO vs. CLA & Relicensing Governance

Code does not become open source or relicensable by intention—copyright belongs to its authors (or their employers under work-for-hire/IP clauses) from the moment it is written.

See [decision-framework.md](./decision-framework.md) for license selection and [CONTRIBUTING.md](../../templates/root/CONTRIBUTING.md) for ready-to-adopt contributor sign-off blocks.

## DCO vs. CLA Decision Table

| Criterion | DCO (`Signed-off-by`) | CLA (Contributor License Agreement) |
|---|---|---|
| **Mechanism** | `git commit -s` line attesting right to submit under the **existing** inbound license. | Signed legal agreement granting maintainer broad re-licensing / dual-licensing rights. |
| **Contributor friction** | Very low; zero paperwork, familiar Git workflow. | Medium–high; legal review barrier for corporate contributors. |
| **Future relicensing power** | **None.** Requires consent from 100% of past contributors. | **Yes**, if the CLA explicitly grants broad outbound licensing rights. |
| **Open-core `ee/` suitability** | Unsafe if external core PRs flow into proprietary `ee/`. | **Required** when core contributions ship in proprietary `ee/` or dual licenses. |
| **Corporate / employer check** | Contributor affirms employer clearance. | Often requires separate Corporate CLA (CCLA). |

## `open-core` Boundary Rules

1. Keep the OSI core `LICENSE` at repository root (`Apache-2.0` or `MIT` most commonly).
2. Place proprietary enterprise terms in a distinct `ee/LICENSE` (starting from [LICENSE-COMMERCIAL.txt](../../templates/licenses/LICENSE-COMMERCIAL.txt)).
3. Document either DCO or CLA explicitly in `CONTRIBUTING.md` before accepting external pull requests (`doc-guard check` enforces `license/open-core-boundary` as `warning` at Tier 1 and `error` at Tier 2+).
4. Never copy-paste proprietary terms or internal operational details into public core docs (`README.md`, `docs/`), and never market `ee/` features as open source.

## `Apache-2.0` `NOTICE` Hygiene

- When distributing `Apache-2.0` software, include a root `NOTICE` file ([NOTICE.txt](../../templates/licenses/NOTICE.txt)) carrying upstream copyright and attribution notices.
- `NOTICE` is **informational only** (Apache-2.0 §4(d)) and must never add extra license restrictions or terms.

## Pre-Relicensing Checklist (Mandatory Human & Counsel Gate)

Never attempt automated or unilateral relicensing. Before changing a repository's license:

1. **Audit full contributor authorship** (`git log` / `kaira-audit` provenance) to identify every copyright holder—including former employees, contractors, and external PR authors.
2. **Verify legal authority:** Confirm either an executed CLA covering outbound relicensing **or** written consent from 100% of copyright holders (or cleanly rewrite/remove unconsented code).
3. **Acknowledge irrevocability of prior releases:** Previously published OSI-licensed versions remain permanently forkable under their original license.
4. **Update downstream artifacts atomically:** Update `LICENSE`, `NOTICE` ([NOTICE.txt](../../templates/licenses/NOTICE.txt)), `README.md`, package manifests, and record an immutable ADR (`doc-guard adr new`) explaining the scope and version cutover.
