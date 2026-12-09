# Licensing Decision Framework (SPDX 3.29)

> **Disclaimer:** This guide provides engineering and governance reference frameworks only and does **not** constitute legal counsel. Every license selection, exception, or relicensing decision requires explicit human confirmation (and IP counsel review where material).

Canonical machine metadata lives in [catalog.json](./catalog.json). For non-code artifacts and repository layouts, see [multi-artifact-matrix.md](./multi-artifact-matrix.md); for copyright ownership, DCO/CLA, and relicensing rules, see [dco-cla-and-relicensing.md](./dco-cla-and-relicensing.md).

## Eight-Question Selection Sequence

1. **Artifact type:** Code, library, end-user app, SaaS service, documentation, dataset, font, hardware, or AI model weights?
2. **Business model:** Pure community OSS, support/services, `open-core` (OSI core + commercial `ee/`), dual-licensing, or source-available subscription?
3. **Cloud competition shield:** Must third parties be prevented from reselling hosted SaaS without contributing back (`AGPL-3.0-only`, `BUSL-1.1`, `FSL-1.1-*`, `Elastic-2.0`, `SSPL-1.0`)?
4. **Patents:** Do contributors hold patents or do enterprise adopters require an explicit patent grant and retaliation clause (`Apache-2.0`, `MPL-2.0`, `GPL-3.0-or-later`, `FSL-1.1-ALv2`)?
5. **Community vs. reciprocity:** Maximize frictionless adoption (permissive) or mandate upstream improvements (weak/strong/network copyleft)?
6. **Future relicensing flexibility:** Might the project relicense or dual-license commercially later? If yes, enforce a CLA/assignment before accepting external PRs ([dco-cla-and-relicensing.md](./dco-cla-and-relicensing.md)).
7. **Distribution form:** Direct source, static/dynamic library linking, hosted SaaS API, mobile App Store (GPL conflict), or embedded hardware?
8. **Regulatory & enterprise constraints:** EU public sector (`EUPL-1.2`), EU Cyber Resilience Act (CRA) SBOM readiness, or corporate AGPL bans?

## 30-Scenario Selection Matrix

| # | Scenario | Recommended SPDX | Curated Template | Notes & Traps |
|---|---|---|---|---|
| 1 | General OSS library or CLI | `MIT` | [MIT.txt](../../templates/licenses/MIT.txt) | Universal adoption; no explicit patent grant. |
| 2 | Enterprise / foundation OSS project | `Apache-2.0` | [Apache-2.0.txt](../../templates/licenses/Apache-2.0.txt) | Explicit patent grant + [NOTICE.txt](../../templates/licenses/NOTICE.txt). |
| 3 | Rust crate ecosystem standard | `MIT OR Apache-2.0` | [MIT.txt](../../templates/licenses/MIT.txt) | Use `OR` (never `AND`) for disjunctive choice. |
| 4 | Ultra-minimal code / snippets (no notice) | `0BSD` or `MIT-0` | [0BSD.txt](../../templates/licenses/0BSD.txt) | Prefer over `CC0-1.0` for code manifests. |
| 5 | Permissive C/C++ or BSD-heritage library | `BSD-3-Clause` | [BSD-3-Clause.txt](../../templates/licenses/BSD-3-Clause.txt) | Never use deprecated `BSD-4-Clause` advertising clause. |
| 6 | Simplified 2-clause BSD library | `BSD-2-Clause` | [BSD-2-Clause.txt](../../templates/licenses/BSD-2-Clause.txt) | GPL-compatible permissive baseline. |
| 7 | File-level weak copyleft SDK/component | `MPL-2.0` | [MPL-2.0.txt](../../templates/licenses/MPL-2.0.txt) | Permissive-friendly middle ground; avoid Exhibit B traps. |
| 8 | Library allowing proprietary linking | `LGPL-3.0-or-later` | [LGPL-3.0-or-later.txt](../../templates/licenses/LGPL-3.0-or-later.txt) | Requires relinkable dynamic linking or object files. |
| 9 | Standalone copyleft desktop/CLI app | `GPL-3.0-or-later` | [GPL-3.0-or-later.txt](../../templates/licenses/GPL-3.0-or-later.txt) | Never use bare `GPL-3.0` ID; incompatible with Apple App Store. |
| 10 | Copyleft SaaS / network server (AGPL) | `AGPL-3.0-only` | [AGPL-3.0-only.txt](../../templates/licenses/AGPL-3.0-only.txt) | Triggers source sharing over network interaction (§13). |
| 11 | EU public-sector / multilingual copyleft | `EUPL-1.2` | [EUPL-1.2.txt](../../templates/licenses/EUPL-1.2.txt) | Official EU translations; covers network SaaS communication. |
| 12 | Timed source-available (<=4y to OSS) | `BUSL-1.1` | [BUSL-1.1.txt](../../templates/licenses/BUSL-1.1.txt) | Non-OSI; fill all 5 header parameters; distinct from `BSL-1.0`. |
| 13 | Fair Source 2-year conversion (Apache) | `FSL-1.1-ALv2` | [FSL-1.1-ALv2.txt](../../templates/licenses/FSL-1.1-ALv2.txt) | Non-OSI until future license date; blocks competing SaaS. |
| 14 | Fair Source 2-year conversion (MIT) | `FSL-1.1-MIT` | [FSL-1.1-MIT.txt](../../templates/licenses/FSL-1.1-MIT.txt) | Non-OSI; never claim "open source" in `README.md`. |
| 15 | Permanent anti-managed-service license | `Elastic-2.0` | [Elastic-2.0.txt](../../templates/licenses/Elastic-2.0.txt) | Non-OSI; blocks offering the software as a managed service. |
| 16 | Open-core (OSI core + commercial `ee/`) | `Apache-2.0` + `ee/LICENSE` | [LICENSE-COMMERCIAL.txt](../../templates/licenses/LICENSE-COMMERCIAL.txt) | Requires CLA if external core PRs ship in `ee/`. |
| 17 | Dual-licensed AGPL + commercial | `AGPL-3.0-only` + Commercial | [AGPL-3.0-only.txt](../../templates/licenses/AGPL-3.0-only.txt) | Requires CLA/assignment from 100% of external contributors. |
| 18 | Proprietary closed-source product | Proprietary EULA | [LICENSE-COMMERCIAL.txt](../../templates/licenses/LICENSE-COMMERCIAL.txt) | Use `mode: "commercial"`; keep secrets/internal docs private. |
| 19 | Software documentation & guides | `CC-BY-4.0` | [CC-BY-4.0.txt](../../templates/licenses/CC-BY-4.0.txt) | Separate from code manifests (`docs/LICENSE` or `REUSE.toml`). |
| 20 | Wiki / share-alike documentation | `CC-BY-SA-4.0` | [CC-BY-SA-4.0.txt](../../templates/licenses/CC-BY-SA-4.0.txt) | One-way compatible with `GPL-3.0-or-later`. |
| 21 | Docs-as-code snippets & examples | `MIT` or `CC0-1.0` | [CC0-1.0.txt](../../templates/licenses/CC0-1.0.txt) | `MIT` avoids `CC0-1.0` code-manifest rejections. |
| 22 | Public domain dedication (content/data) | `CC0-1.0` | [CC0-1.0.txt](../../templates/licenses/CC0-1.0.txt) | Lacks patent grant; blocked on code manifests by `doc-guard`. |
| 23 | Databases requiring share-alike | `ODbL-1.0` | — | Addresses EU *sui generis* database rights; see [catalog.json](./catalog.json). |
| 24 | ML/analytics datasets (permissive/sharing) | `CDLA-Permissive-2.0` / `CDLA-Sharing-1.0` | — | Verify upstream training-data licenses independently. |
| 25 | Open-source typography & fonts | `OFL-1.1` | [OFL-1.1.txt](../../templates/licenses/OFL-1.1.txt) | Set Reserved Font Name (`OFL-1.1-RFN` vs `OFL-1.1-no-RFN`). |
| 26 | Open hardware (permissive/weak/strong) | `CERN-OHL-P-2.0` / `W-2.0` / `S-2.0` | — | License firmware code separately from schematics/gerbers. |
| 27 | Open AI weights + architecture + data | `OpenMDW-1.1` | [OpenMDW-1.1.txt](../../templates/licenses/OpenMDW-1.1.txt) | Covers weights, data, code, and docs together. |
| 28 | Open-source AI (code + weights + data) | `Apache-2.0` | [Apache-2.0.txt](../../templates/licenses/Apache-2.0.txt) | OSAID 1.0 requires sufficiently detailed data info. |
| 29 | Use-restricted / non-commercial AI weights | `OpenRAIL-M` / custom | — | Label "open weights, restricted use", never "open source". |
| 30 | Non-commercial or trial source-available | `PolyForm-Noncommercial-1.0.0` | — | Non-OSI; pair with `mode: "commercial"` or `allowNonOsiInOss`. |

## Critical Compatibility & Syntax Guardrails

- **Three-tier honesty:** Only OSI-approved licenses (`osi: true` in [catalog.json](./catalog.json)) may be marketed as "open source" or paired with `mode: "oss"`.
- **`BSL-1.0` vs. `BUSL-1.1`:** `BSL-1.0` is Boost Software License (OSI permissive); `BUSL-1.1` is Business Source License (non-OSI source-available). Never mix their identifiers or text.
- **Deprecated bare GNU IDs:** Always use `-only` or `-or-later` (`GPL-3.0-or-later`, `LGPL-3.0-or-later`, `AGPL-3.0-only`), never bare `GPL-2.0`, `GPL-3.0`, `LGPL-2.1`, `LGPL-3.0`, or `AGPL-3.0`.
- **SPDX `OR` vs. `AND`:** Dual-licensing uses `OR` (`MIT OR Apache-2.0`). `AND` requires satisfying every listed license simultaneously and flags `Apache-2.0 AND GPL-2.0-only` as incompatible.
- **High-risk licenses to avoid for new projects:** `BSD-4-Clause`, `JSON` ("Good, not Evil"), pre-3.0 `OpenSSL`, and `RPL-1.5`.
