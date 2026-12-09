# Survey: SPDX 3.29 Taxonomy, 7-Language Manifests & Deterministic Traps

- **Type:** `research` (AFK)
- **Status:** Decided (2026-12-09)

## 1. Deterministic vs. `kaira-audit` vs. Human-Judgement Boundaries

| Verification Domain | Deterministic Repo-Boundary (`doc-guard`) | Deep Scan / External SCA (`kaira-audit` & CI Tools) | Human / IP-Counsel Judgement |
|---|---|---|---|
| **Root `LICENSE*` presence & completeness** | Presence of `LICENSE` / `LICENSE.md` / `LICENSE.txt` (`COPYING`); non-empty full text (not bare ID); unpopulated copyright/year/`BUSL`/`FSL` template placeholders. | `git-forensics` / `licensee` / `scancode` deep text matching & historical license changes. | Business-model fit & initial license selection (mandatory human confirmation). |
| **`Apache-2.0` attribution (`NOTICE`)** | Presence/non-emptiness of `NOTICE` when `Apache-2.0` applies (or configured policy requires it). | `scancode` / `ORT` upstream attribution extraction & propagation. | Verifying `NOTICE` adds no extra restrictions and tracks all modified-file change marks. |
| **Manifest ↔ Root `LICENSE` consistency** | Parsing ecosystem manifest license field(s) against root `LICENSE` SPDX ID/expression; catching deprecated bare IDs and `CC-*`/`CC0-1.0` on code manifests. | Transitive dependency license policy & CVE/SCA (`kaira-audit` `osv-scanner`; `cargo-deny`, `license-checker`, `pip-licenses`, `go-licenses`, `dependency-review-action`, `syft`). | Legal compatibility of combining dependencies (`Apache-2.0` + `GPL-2.0-only`, `CDDL`/`EPL` without secondary, `MPL-2.0` Exhibit B) & aggregation vs. derivative boundary. |
| **Mode & marketing honesty (`README.md` & `.doc-guard.json`)** | `.doc-guard.json` `mode: "oss"` paired with non-OSI license; `README.md` claiming `"open source"` while `LICENSE` is non-OSI source-available / ethical-source / open-weights. | — | Trademark/brand clause risk near OSD edge (e.g., Open WebUI >50-user branding clause). |
| **Open-core & contribution authority (`ee/LICENSE`, `CONTRIBUTING.md`)** | In `mode: "open-core"`: presence of `ee/LICENSE` distinct from OSI core `LICENSE`; presence of DCO (`Signed-off-by` / `git commit -s`) or CLA signal in `CONTRIBUTING.md`. | — | Contractor IP assignment; whether CLA/assignment terms legally cover relicensing or dual-licensing; `ee/` vs. core IP-leak boundary. |
| **Per-file SPDX headers & `REUSE.toml`** | Optional read-only validation of `REUSE.toml` metadata if present (no per-source-file SPDX crawling inside `doc-guard`). | `kaira-audit` `hygiene-compliance` (PII/SPDX hygiene) & `reuse lint` in CI. | Custom copyright-holder attribution & legacy file provenance. |
| **Copyleft triggers, AI & regulatory scope** | CRA SBOM structural validation (`src/checks/compliance.mjs`) when `--compliance cra` is enabled. | `syft` / CycloneDX / SPDX SBOM generation. | SaaS/network triggers (`AGPL-3.0` §13, `EUPL-1.2`, `RPL-1.5`), App Store GPL conflicts, embedded Installation Info, `BUSL-1.1` parameters, CRA OSS-steward status, AI training-data provenance & OSAID 1.0. |

## 2. SPDX 3.29 Expression & Taxonomy Rules

- **Standard Version:** SPDX License List **3.29.0** (2026-09-16).
- **Expression Operators:**
  - `OR` — disjunctive dual-licensing; user chooses (`MIT OR Apache-2.0`; npm often parenthesizes: `"(MIT OR Apache-2.0)"`).
  - `AND` — conjunctive multi-part licensing; both apply to different parts (`Apache-2.0 AND MIT`).
  - `WITH` — license + exception (`GPL-2.0-or-later WITH Classpath-exception-2.0`, `Apache-2.0 WITH LLVM-exception`, `GPL-3.0-or-later WITH GCC-exception-3.1`).
- **Deprecated Bare IDs:** `GPL-2.0`, `GPL-3.0` (and GNU family bare IDs without `-only` / `-or-later` qualifier such as `LGPL-2.1`, `LGPL-3.0`, `AGPL-3.0`).
- **Critical Name Collision:** `BSL-1.0` = **Boost Software License 1.0** (OSI permissive) vs. `BUSL-1.1` = **Business Source License 1.1** (non-OSI source-available, ≤4y Change Date).

| Bucket | Canonical SPDX IDs / Identifiers ([2026-software-licensing-synthesis.md](../../research/2026-software-licensing-synthesis.md)) |
|---|---|
| **OSI Permissive** | `MIT`, `MIT-0`, `BSD-2-Clause`, `BSD-3-Clause`, `0BSD`, `ISC`, `Zlib`, `BSL-1.0`, `Apache-2.0`, `BlueOak-1.0.0`, `UPL-1.0`, `PostgreSQL`, `PSF-2.0`, `Python-2.0.1`, `NCSA`, `curl`, `MulanPSL-2.0`, `Unlicense`, `MS-PL`, `LiLiQ-P-1.1`, `Unicode-3.0`, `ZPL-2.1`, `PHP-3.01`, `W3C-20150513`, `Community-Spec-1.0`, `Ruby` *(non-OSI permissive/PD-like traps: `BSD-4-Clause`, `CC0-1.0`, `WTFPL`, `blessing`, pre-3.0 `OpenSSL`)* |
| **OSI Weak Copyleft** | File: `MPL-2.0`, `CDDL-1.0`, `CDDL-1.1`, `MS-RL` · Library: `LGPL-2.1-only`, `LGPL-2.1-or-later`, `LGPL-3.0-only`, `LGPL-3.0-or-later` · Module/Other: `EPL-2.0`, `Artistic-2.0`, `LiLiQ-R-1.1`, `LiLiQ-R+-1.1`, `LPPL-1.3c` |
| **OSI Strong Copyleft** | `GPL-2.0-only`, `GPL-2.0-or-later`, `GPL-3.0-only`, `GPL-3.0-or-later`, `CECILL-2.1`, `Sleepycat`, `APSL-2.0`, `CPAL-1.0`, `RPL-1.5` |
| **OSI Network Copyleft** | `AGPL-3.0-only`, `AGPL-3.0-or-later`, `EUPL-1.2`, `OSL-3.0`, `CAL-1.0` |
| **Source-Available / Fair Source / Commercial (Non-OSI)** | Timed Fair Source: `BUSL-1.1`, `FSL-1.1-ALv2`, `FSL-1.1-MIT` · Permanent Source-Available/Fair-Code: `Elastic-2.0`, `SSPL-1.0`, `SUL-1.0`, `RSALv2`, `TSL`, Confluent Community License, CockroachDB Software License, Commons Clause rider · PolyForm/LicenseZero: `PolyForm-Noncommercial-1.0.0`, `PolyForm-Free-Trial-1.0.0`, `PolyForm-Internal-Use-1.0.0`, `PolyForm-Small-Business-1.0.0`, `PolyForm-Perimeter-1.0.0`, `PolyForm-Shield-1.0.0`, `Parity-7.0.0`, Prosperity · Ethical/Use-Restricted: Hippocratic 3.0, `JSON`, `BSD-3-Clause-No-Military-License` · Proprietary EULA (no SPDX ID) |
| **Content / Data / Fonts / Hardware / AI** | Content: `CC0-1.0`, `CC-BY-4.0`, `CC-BY-SA-4.0`, `CC-BY-NC-4.0`, `CC-BY-ND-4.0`, `CC-BY-NC-SA/ND`, `GFDL-1.3-or-later` · Data/DB: `ODbL-1.0`, `ODC-By-1.0`, `PDDL-1.0`, `CDLA-Permissive-2.0`, `CDLA-Sharing-1.0`, `OGL-UK-3.0`, `NLOD-2.0`, `DL-DE-BY-2.0`, `etalab-2.0` · Fonts: `OFL-1.1` (`OFL-1.1-RFN`, `OFL-1.1-no-RFN`), `IPA`, `Ubuntu-font-1.0`, `Apache-2.0` · Hardware: `CERN-OHL-S-2.0`, `CERN-OHL-W-2.0`, `CERN-OHL-P-2.0`, `Solderpad`, `TAPR-OHL-1.0` · AI Models: `Apache-2.0`, `MIT`, `OpenMDW-1.0`, `OpenMDW-1.1` (OSAID-aligned) vs. Llama Community License, Gemma Terms of Use, `OpenRAIL-M`, MRL (non-open) |

## 3. 7-Language Manifest License Fields (`references/lang-*.md` × §17.3)

| Language | Manifest Files (`references/lang-*.md`) | License Field(s) | Format & Notes |
|---|---|---|---|
| `typescript` | `package.json`, `tsconfig.json`, `pnpm-workspace.yaml`, `deno.json` | `package.json` → `"license"` | SPDX string or parenthesized expression (`"MIT"`, `"(MIT OR Apache-2.0)"`). `deno.json` license field is optional/not standardized in §17.3. |
| `python` | `pyproject.toml`, `setup.py`, `setup.cfg`, `uv.lock`, `requirements.txt` | `pyproject.toml` → `[project]` `license-expression` + `license-files` (PEP 639; or legacy `license`) | SPDX expression string in `license-expression` (`"Apache-2.0"`) + glob list in `license-files`. |
| `rust` | `Cargo.toml`, `Cargo.lock` | `Cargo.toml` → `[package]` `license` / `license-file` | Unparenthesized SPDX expression (`"MIT OR Apache-2.0"`); `license-file` for custom non-SPDX. |
| `go` | `go.mod`, `go.work` | None in manifest → root `LICENSE` | `pkg.go.dev` inspects root `LICENSE` directly (`BSD-3-Clause`, etc.). |
| `csharp` | `*.csproj`, `*.sln`, `*.slnx`, `Directory.Build.props`, `Directory.Packages.props` | `*.csproj` / `Directory.Build.props` → `<PackageLicenseExpression>` / `<PackageLicenseFile>` | SPDX expression string (`"Apache-2.0"`). |
| `java` | `pom.xml`, `build.gradle`, `build.gradle.kts`, `settings.gradle*` | `pom.xml` → `<licenses><license><name>` (+ `<url>`) | SPDX name + license URL; Gradle manifests lack a single standardized license field in §17.3. |
| `cpp` | `CMakeLists.txt`, `CMakePresets.json`, `meson.build`, `vcpkg.json`, `conanfile.py`, `conanfile.txt` | Ecosystem-dependent (`vcpkg.json` `"license"`, `conanfile.py` `license`, `meson.build` `license:`) | Not tabulated in §17.3; when parsing `vcpkg.json` (`"license"`), verify SPDX parity with root `LICENSE`. |

## 4. Deterministic Text Fingerprints & Traps to Enforce

1. **Missing `LICENSE`** (`LICENSE`, `LICENSE.md`, `LICENSE.txt`, `COPYING`) → all rights reserved by default.
2. **Bare license name without full text** (e.g. `"MIT"` alone in `LICENSE` or `README.md` without full license text + copyright line).
3. **Unpopulated template placeholders** (unfilled `[yyyy]`/`[fullname]`/`<COPYRIGHT HOLDER>` in `MIT`/`Apache-2.0`; unfilled `Licensor`/`Licensed Work`/`Additional Use Grant`/`Change Date`/`Change License` in `BUSL-1.1`; unfilled `Permitted Purpose` in `FSL-1.1-*`).
4. **Missing `Apache-2.0` `NOTICE`** (warning/error boundary when upstream or multi-notice attributions apply; `NOTICE` must remain informational).
5. **`CC-BY-*` or `CC0-1.0` on software code manifests** (Creative Commons licenses lack patent grants or source-code definitions; use `0BSD`/`MIT-0` for code).
6. **`mode: "oss"` / `"open source"` honesty mismatch** (non-OSI license in `mode: "oss"`, or `README.md` claiming `"open source"` for source-available/fair-source/ethical-source/open-weights artifacts).
7. **`BSL-1.0` vs. `BUSL-1.1` identifier collision** (Boost OSI-permissive vs. Business Source non-OSI).
8. **Deprecated bare SPDX IDs & `AND`/`OR` operator misuse** (bare `GPL-2.0`/`GPL-3.0`/`AGPL-3.0` without `-only`/`-or-later`; `AND` used where `OR` dual-licensing was intended).
9. **`open-core` `ee/LICENSE` & CLA/DCO governance in `CONTRIBUTING.md`** (distinct `ee/LICENSE` for proprietary tier; DCO vs. CLA signal documented before external PRs).
10. **High-risk incompatibility / hidden-trigger licenses** (`BSD-4-Clause`, `JSON`, old `OpenSSL`, `RPL-1.5`, `MPL-2.0` Exhibit B, `Apache-2.0` + `GPL-2.0-only`).

## References
- [Software Licensing Deep Research & Selection Framework (2025–2026 Synthesis)](../../research/2026-software-licensing-synthesis.md)
- [Stage 1 Reframe Gate & Scope Locks](reframe-gate.md)
- [Repository Detection & Adapter Discovery Rules](../../../references/detection.md)
