# Software Licensing Deep Research & Selection Framework (2025–2026 Synthesis)

- **Document Type:** Canonical Licensing Research & Decision Synthesis
- **Compiled:** 2026-12-09
- **Evidence Markers:** `[C]` = Established industry consensus · `[E]` = Emerging or contested practice
- **Legal Disclaimer:** Engineering structure and technical licensing research, not legal advice; engage IP counsel for material commercial decisions (§20.3).
- **Companion Handbook:** [2026-documentation-engineering-synthesis.md](./2026-documentation-engineering-synthesis.md) (Part I — Repository & Documentation Engineering)

**Timely context (Dec 2026):** SPDX License List at 3.29.0 (16 Sept 2026); EU CRA vulnerability-reporting obligations in force since 11 Sept 2026; Elastic (Aug 2024) and Redis (May 2025) returned to OSI AGPL; OpenMDW-1.1 (May 2026) emerging as a dedicated ML/AI license layer; CockroachDB moved to private source development (Sept 2026).

---

## Table of Contents

- [Quick Selection (60 Seconds)](#quick-selection-60-seconds)
- [11. Legal Foundations](#11-legal-foundations)
- [12. License Decision Framework](#12-license-decision-framework)
- [13. Permissive Licenses](#13-permissive-licenses)
- [14. Copyleft Licenses](#14-copyleft-licenses)
- [15. Source-Available / Fair-Code / Commercial Licenses](#15-source-available--fair-code--commercial-licenses)
- [16. Content, Data, Fonts, Hardware & AI Licenses](#16-content-data-fonts-hardware--ai-licenses)
- [17. Practical License Implementation in Repositories](#17-practical-license-implementation-in-repositories)
- [18. Scenario Selection Matrix (30 Scenarios)](#18-scenario-selection-matrix-30-scenarios)
- [19. Common Mistakes, Case Studies & Trends](#19-common-mistakes-case-studies--trends)
- [20. Checklists & Consolidated Source Index](#20-checklists--consolidated-source-index)

---

## Quick Selection (60 Seconds)

| Situation | Choose |
|---|---|
| Library, max adoption | `MIT` (or `MIT OR Apache-2.0`) |
| Enterprise use, patent concern | `Apache-2.0` |
| App, changes back to community | `GPL-3.0-or-later` |
| SaaS, cloud competitors constrained, still open | `AGPL-3.0-only` |
| Library, closed linking allowed | `MPL-2.0` (file) or `LGPL-3.0-or-later` (library) |
| Source visible, competition shield, opens later | `FSL-1.1-ALv2` (2 y) or `BUSL-1.1` (≤4 y) — **not open source** |
| Open-core company | `Apache-2.0` core + CLA + `ee/` OR `AGPL-3.0-only` + commercial exception |
| Docs / data / font / AI model | `CC-BY-4.0` / `CC0-1.0` / `OFL-1.1` / `Apache-2.0` or `OpenMDW-1.1` (§16) |

---

## 11. Legal Foundations

### 11.1 Copyright is automatic — "no license" ≠ free
Copyright arises at creation (Finland: Copyright Act 404/1961; internationally Berne). **Without a license, no one else may copy, modify, or distribute your code** — all rights reserved. RedMonk's 2026 analysis: likely **>80% of GitHub repos carry no license** ([RedMonk 2026](https://redmonk.com/sogrady/2026/03/25/open-source-licensing-2026/)). GitHub ToS permits viewing/forking in-service, not using code in your own projects.
- Missing `LICENSE` = all rights reserved, not public domain.
- A bare "MIT" in README without full text + copyright line is weak/contestable.
- Term: life + 70 years (EU). "Public domain" is not a Finnish/EU concept as in the US → use CC0-style tools (§13.4).

### 11.2 Who owns the code — and why that decides license power
- **Employees (Finland):** Copyright Act §40b transfers computer-program copyright to the employer for work-created programs. Moral rights remain with the author and are not fully waivable in the EU.
- **Contractors/freelancers:** rights do **not** transfer automatically — need a written assignment clause. The most common hidden ownership gap.
- **OSS contributions:** each contributor keeps copyright unless assigned. **Relicensing requires all holders' consent or a CLA/assignment** (§14.8). Choose CLA/DCO strategy *before* the first external PR if you want commercial flexibility.

### 11.3 Three levels of openness — terminology is strategy
| Level | Definition | Identification | Examples |
|---|---|---|---|
| Open source (OSI) | OSD 10 criteria: free use/modification/redistribution, no discrimination (5–6), no field-of-use restrictions | [OSI list](https://opensource.org/licenses) (~120; categories: Popular/Strong Community, International, Special Purpose, Legacy, Superseded, Non-Reusable, Redundant, Voluntarily retired) | MIT, Apache-2.0, GPL, AGPL, MPL, EUPL |
| Free software (FSF) | Four freedoms; nearly same set | FSF list, GPL-compat flagged | GPL family, MIT, BSD |
| Source-available / fair-code / Fair Source | Source visible, often modifiable, but **use restrictions** (competition, commercial, hosting) → not OSI | Not OSI; SPDX IDs exist (`BUSL-1.1`, `SSPL-1.0`, `Elastic-2.0`, `SUL-1.0`) ([SPDX](https://spdx.org/licenses)) | BSL, FSL, ELv2, SSPL, n8n SUL |

"Fair Source" = Sentry-championed umbrella ([fair.io](https://fair.io/about/)): public source, restricted use/modification/redistribution, often timed opening. "Fair-code" = n8n's term ([faircode.io](https://faircode.io/)). **Ethical source** (Hippocratic, JSON "Good, not Evil") adds field-of-use discrimination → violates OSD 5–6, not open source, compatibility problems (§15.8).
**Rule:** say "open source" only for OSI-approved licenses; otherwise "source-available". Redis/Elastic AGPL returns show the cost of mislabeling (§19).

### 11.4 Copyleft spectrum & obligation triggers
The key question is **which action triggers obligations**:

| Type | Internal use | Distribution | SaaS/network use | Linking into closed code |
|---|---|---|---|---|
| Permissive (MIT/Apache/BSD) | None | Keep notices (+Apache NOTICE, change marks) | None | Allowed |
| Weak, file (MPL-2.0) | None | Source of MPL files | None | Allowed (Larger Work) |
| Weak, library (LGPL) | None | Library changes + relink ability | None | Allowed conditionally (dynamic / object files) |
| Strong (GPL) | None | **Whole derivative** source under GPL | None ("ASP loophole") | Not allowed |
| Network (AGPL) | None | As GPL | **Yes:** source offered to network users (§13) | Not allowed |
| EUPL-1.2 | None | Source; copyleft also on "communication to the public" (essential functionalities) | Partial (the Work, not whole service) | Not allowed |
| Source-available (BSL/FSL/ELv2/SSPL/SUL) | Often allowed | Often with notices | **Restricted** (competition/hosting) | Case-by-case |

Two classic traps: (1) GPL does not trigger on internal use or SaaS — hence AGPL; (2) AGPL triggers on network use, so "internal only" fails if employees use it over a network (strict interpretation; §14.3).

### 11.5 Patents: MIT silence vs Apache explicit grant
- MIT/BSD/ISC: no patent mention; implied grant exists in many jurisdictions but unclear.
- **Apache-2.0 §3:** explicit royalty-free patent license from contributions + **termination** if you sue alleging patent infringement. Why enterprises/foundations (CNCF, ASF) prefer Apache; RedMonk confirms patents as Apache's key commercial differentiator.
- GPLv3 §11, MPL-2.0, EUPL include patent clauses; GPLv2 only implied.
- **Lesson:** React "BSD + Patents" (2017) triggered ASF/WordPress backlash → MIT. The *direction* of the patent clause decides acceptability.
- New source-available licenses also carry patent clauses: FSL has patent termination ([discussion](https://news.ycombinator.com/item?id=48115469)).

### 11.6 Compatibility, SPDX, dual licensing
- Compatibility usually one-way: MIT into GPL OK; GPL into MIT not. Apache-2.0 → GPLv3 OK; Apache-2.0 → GPLv2-only NOT (patent-clause conflict).
- Aggregation ≠ derivative: separate processes/CLI/side-by-side ("mere aggregation") usually not a combined work. ASF Category X bans *bundling*, not using GPL tools in builds ([ASF policy](https://www.apache.org/legal/resolved.html)).
- **SPDX:** current list **3.29.0 (16 Sept 2026)**, hundreds of licenses/exceptions incl. non-open (`BUSL-1.1`, `SSPL-1.0`, `Elastic-2.0`, `SUL-1.0`, `PolyForm-Noncommercial-1.0.0`, `OpenMDW-1.0`) ([SPDX](https://spdx.org/licenses)).
  - `MIT OR Apache-2.0` = user chooses (Rust standard); `Apache-2.0 AND MIT` = both apply to different parts; `GPL-2.0-or-later WITH Classpath-exception-2.0` = exception (OpenJDK).
  - Deprecated: `GPL-2.0` → use `GPL-2.0-only`/`GPL-2.0-or-later`; same for GPL-3.0.
- Dual licensing = same code under two licenses (`OR`): open + commercial (MySQL, Qt, iText) or two open (Rust). Requires copyright control (§14.8).

### 11.7 Trademarks don't transfer — branding clauses rising
Apache-2.0 §6 grants no trademark rights; forks usually rename (Elasticsearch→OpenSearch, Terraform→OpenTofu). 2025–2026 trend: **branding clauses** atop permissive licenses — Open WebUI MIT → BSD-3 → BSD-3 + branding (v0.6.6+, Apr 2025) forbids removing "Open WebUI" branding in >50-user installs without permission ([docs](https://docs.openwebui.com/license/)). Near the OSD line; lesson: protect brand via trademark, not license clause, if you want to stay unambiguously open.

---

## 12. License Decision Framework

**Eight questions (in order):**
1. Artifact: code, library, app, SaaS, data, docs, font, hardware, AI model? (§16)
2. Business: non-commercial / support-services / open-core / dual-license / source-available subscription?
3. Competition shield: may a cloud giant offer your product as a hosted service? (AGPL/ELv2/SSPL/BSL/FSL)
4. Patents: do authors hold patents or enterprise users demand patent protection? (Apache-2.0)
5. Community: contributions back (copyleft) or max adoption (permissive)?
6. Future flexibility: might you relicense? → CLA/assignment now (§14.8).
7. Distribution form: SaaS / mobile app store / embedded / library linking? (§11.4, §18)
8. Regulation: EU public sector (EUPL), CRA/SBOM, corporate license bans (AGPL)?

**Decision tree (code):**
```text
Artifact other than code? ──► §16 (CC / ODbL / OFL / CERN-OHL / OpenMDW)
│
Code. Want OSI-open?
├─ YES
│  ├─ Want changes back?
│  │  ├─ No → permissive: MIT (general) / Apache-2.0 (patents, enterprise, foundations)
│  │  │        └─ Rust: MIT OR Apache-2.0 · no attribution: MIT-0 / 0BSD
│  │  └─ Yes →
│  │     ├─ Library, closed linking OK → MPL-2.0 (file) / LGPL (library)
│  │     ├─ App, distribution → GPL-3.0-or-later
│  │     ├─ SaaS / network service → AGPL-3.0-only
│  │     └─ EU public sector → EUPL-1.2
│  └─ Open-core? → Apache-2.0 core + CLA + ee/  OR  AGPL + commercial exception
└─ NO (source still visible)
   ├─ Opens automatically later → FSL (2 y) / BUSL-1.1 (≤4 y)
   ├─ No competing hosting, forever → ELv2 / SUL-1.0 / PolyForm-Perimeter
   ├─ Non-commercial / trial only → PolyForm-Noncommercial / Free-Trial
   └─ Fully closed → proprietary EULA (no SPDX license)
```

---

## 13. Permissive Licenses

### 13.1 Comparison table
| SPDX | Core condition | Patent | OSI | Typical use | Note |
|---|---|---|---|---|---|
| `MIT` | Keep copyright + license text | Implied | ✅ | Most common; npm, React, .NET | **Attribution IS required** (common misconception) |
| `MIT-0` | None | Implied | ✅ | Examples, snippets | No attribution |
| `BSD-2-Clause` | Copyright + disclaimer | Implied | ✅ | Go (w/ Google patent addendum), Valkey | "Simplified" |
| `BSD-3-Clause` | + no endorsement by author names | Implied | ✅ | PyTorch, many C projects | Non-endorsement clause |
| `BSD-4-Clause` | + advertising clause | Implied | ❌ (FSF free) | Legacy BSD | **GPL-incompatible, avoid** |
| `0BSD` | None (PD-like) | No | ✅ | Toybox, Landley | No EU fallback issue |
| `ISC` | Copyright + permission | Implied | ✅ | OpenBSD, npm-init default | npm ISC over-representation is a default artifact |
| `Zlib` | Don't misrepresent origin; mark changes | Implied | ✅ | zlib, libpng, game engines | Light for C libs |
| `BSL-1.0` (Boost) | Notices only in source distribution | Implied | ✅ | C++ libs | **Name collision: ≠ Business Source License (`BUSL-1.1`)** |
| `Apache-2.0` | Notices + NOTICE + change marks | **Explicit + termination** | ✅ | CNCF, ASF, Kubernetes, Maven mainstream | §13.2 |
| `BlueOak-1.0.0` | Notices, plain language | Explicit | ✅ (OSI "redundant") | Modern minimalists | MIT+patent alternative |
| `UPL-1.0` | Notices | Explicit | ✅ | Oracle projects | MIT-like + patent |
| `PostgreSQL` | Notices | Implied | ✅ | PostgreSQL | MIT/BSD-like |
| `PSF-2.0`/`Python-2.0.1` | Notices | Implied | ✅ | Python | GPL-compatible |
| `NCSA` | Notices | Implied | ✅ | LLVM pre-2019 (now `Apache-2.0 WITH LLVM-exception`) | MIT+BSD hybrid |
| `curl` | Notices | Implied | ✅ | curl | MIT-derived |
| `MulanPSL-2.0` | Notices | Explicit | ✅ (International) | Chinese projects | Apache-like |
| `Unlicense` | PD dedication | No | ✅ | Small tools | EU moral-rights issue |
| `CC0-1.0` | PD + fallback license | **No patents (explicit)** | ❌ (FSF recommends) | Data, examples, "PD" | §13.4 |
| `WTFPL` | Do what you want | No | ❌ (FSF free) | Humor projects | Not for serious use |
| `blessing` (SQLite) | PD blessing | No | ❌ | SQLite | SQLite sells a "license" for jurisdictions needing it |

### 13.2 Apache-2.0 deep dive — enterprise/foundation default
**Distribution duties (§4):** (1) give recipients a copy of the license; (2) retain copyright/patent/trademark/attribution notices; (3) **mark modified files** prominently; (4) **NOTICE:** if upstream has NOTICE, propagate its attributions (NOTICE may not add restrictions — informational).
**Patent (§3):** royalty-free grant per contribution; termination if you sue over patents. **Trademarks (§6):** excluded. **Warranty (§7–9):** AS IS.
**Apply:** full text in `LICENSE`, appendix copyright line; SPDX `Apache-2.0` per file; NOTICE for third-party attributions.
**Apache > MIT when:** patent risk, enterprise users, foundation project (CNCF/ASF), CLA compatibility, Apache ecosystem (Maven). **MIT > Apache when:** minimal friction, snippets, GPLv2-only compatibility needed, shortest license.

### 13.3 MIT/BSD/ISC/0BSD practical differences
- MIT: one condition — copyright + permission notice in all copies/substantial portions. Small snippets need not be attributed; substantial parts must.
- BSD-2 vs 3: third clause bars using author names for promotion without permission; equally permissive in practice.
- ISC: functionally MIT, shorter; npm's historical default explains its statistical over-representation — don't pick ISC just because `npm init` suggests it.
- 0BSD/MIT-0: no attribution → ideal for examples, doc snippet banks, "take freely" libs.
- Zlib/Boost: C/C++ favorites; binaries need not carry notices (Boost: source distribution only).

### 13.4 "Public domain" tools & the EU problem
US allows dedicating to PD; EU moral rights aren't fully waivable and the concept is foreign. Hence:
- **CC0-1.0:** dedication + fallback license. FSF recommends; **OSI did not approve** because CC0 explicitly grants no patents — a risk for code. Best for data/examples.
- **Unlicense:** OSI+FSF approved, weaker fallback than CC0.
- **0BSD:** safest PD-like choice for code (direct permissive grant, no dedication).
- **SQLite blessing:** PD + "May you do good and not evil" — works because SQLite is single-team controlled.
**Recommendation:** code → `0BSD`/`MIT-0`; data/content → `CC0-1.0`.

---

## 14. Copyleft Licenses

### 14.1 GPL-2.0 vs GPL-3.0 — version choice is strategic
| Feature | GPL-2.0 (1991) | GPL-3.0 (2007) |
|---|---|---|
| Tivoization | Allowed | **Forbidden:** Installation Information for User Products (§6) |
| DRM | No stance | §3: no "effective technological measures" restrictions |
| Patents | Implied | Explicit §11 |
| Apache-2.0 compatibility | ❌ | ✅ |
| "or later" option | Yes | Yes |
| Users | Linux (`GPL-2.0-only` + Linux-syscall-note), Git, WordPress (`GPL-2.0-or-later`) | Bash, GCC, Samba, most new GNU projects |

- `-only` vs `-or-later`: Linux is `-only` (Torvalds rejected GPLv3); WordPress `-or-later` → themes/plugins are derivatives and must be GPL-compatible (common commercial trap).
- Exceptions (`WITH`): `Classpath-exception-2.0` (OpenJDK linking), `GCC-exception-3.1` (runtime), Bison/Autoconf/Font exceptions — make GPL tools usable in closed builds.
- Distribution duties: Corresponding Source included or written offer (≥3 y); build scripts + install instructions included. **SFC v. Vizio** (2021→, trial 2026) shows a *consumer third-party beneficiary* can demand source contractually ([SFC](https://sfconservancy.org/copyleft-compliance/vizio.html), [Ars](https://arstechnica.com/gadgets/2026/05/inside-the-fight-to-force-vizio-to-share-linux-based-source-code-for-its-tvs-os/)).

### 14.2 LGPL-2.1/3.0 — library compromise
- "Work that uses the Library" (linking app) stays under its own license, but: library modifications must be shared; user must be able to **swap in a modified library** → dynamic linking or static with object files/relink ability; LGPL-3.0 adds GPLv3 install-info for embedded.
- Users: Qt (LGPL + commercial dual), FFmpeg (LGPL/GPL by config), Odoo (LGPL-3.0), GTK.
- Choose LGPL for closed-product libraries with changes-back; MPL-2.0 for lighter file-level; MIT/Apache for zero friction.

### 14.3 AGPL-3.0 — SaaS copyleft & dual-licensing engine
- **§13:** offering the (modified) program over a network requires offering Corresponding Source to users. Closes the ASP loophole.
- In practice: source of the AGPL service (incl. your changes) offered to users — not your whole business logic if separate works, but the boundary is delicate. Unmodified network use is lighter (upstream offer); distribution always triggers full GPL duties.
- Strategic 2021–2026: Grafana/Loki/Tempo Apache→AGPL (20 Apr 2021) ([Grafana](https://grafana.com/licensing/)); Elastic added AGPL (29 Aug 2024) ([Elastic](https://www.elastic.co/blog/elasticsearch-is-open-source-again)); Redis 8 added AGPL (1 May 2025) ([Redis](https://redis.io/blog/agplv3/)). Also Mastodon, Nextcloud, MinIO, Metabase, Synapse, Plausible, ParadeDB.
- Counter-pole: many companies ban AGPL (Google "restricted"; ASF Category X) → that *is* the business model: AGPL + commercial exception (iText, Ghostscript/Artifex, MySQL). **AGPL is both ideology and sales channel.**
- Choose AGPL for SaaS when you want competitors to contribute or buy, accepting some enterprises can't use it at all.

### 14.4 MPL-2.0 — file-level copyleft (best middle ground)
- Unit = file: MPL-file changes stay MPL and source must be shared; other "Larger Work" may be closed. No linking duties.
- Exhibit A header per source file; Exhibit B ("Incompatible With Secondary Licenses") to opt out of GPL compatibility.
- Secondary licenses (§3.3): without Exhibit B, MPL combines with GPL/LGPL/AGPL.
- Users: Firefox/Thunderbird, **OpenTofu** (MPL-2.0, LF), HashiCorp pre-BSL.
- Choose MPL for changes-back without whole-product infection — libraries/tools embedded by enterprises.

### 14.5 EUPL-1.2 — European copyleft
- EU Commission authored, legally valid in **23 languages**, jurisdiction EU member state; for EU public sector/companies.
- Copyleft + compatibility appendix (Art. 5): derivatives may be distributed under GPL v2/v3, AGPL v3, LGPL v2.1/v3, EPL v1.0, CeCILL v2.0/2.1, MPL v2 ([eupl.eu](https://eupl.eu/1.2/en/)). More compatible than GPL.
- Network dimension: "Distribution and/or Communication" includes "providing access to its essential functionalities" — copyleft can trigger on making available, not just classic distribution; obligation covers the Work itself.
- Choose for EU-funded/procurement/public-sector or a European legal frame + broad compatibility.

### 14.6 Other copyleft & specialty licenses (catalog)
| SPDX | Type | When encountered / chosen |
|---|---|---|
| `EPL-2.0` | Weak (module), Eclipse | Eclipse ecosystem; Secondary License mechanism for GPL compat; commercial-distributor indemnity; **GPL-incompatible without secondary designation** |
| `CDDL-1.0/1.1` | File-level | Solaris/ZFS, old Java; **GPL-incompatible** (ZFS-Linux issue) |
| `OSL-3.0` | Strong + External Deployment | Lawrence Rosen; network use = distribution (pre-AGPL thinking) |
| `Artistic-2.0` | Weak, Perl | Perl (dual GPL/Artistic); FSF-approved, GPL-compatible |
| `CECILL-2.1` | Copyleft, French law | French research (Inria/CEA/CNRS); OSI International |
| `MS-RL`/`MS-PL` | Weak / permissive | Old Microsoft projects; MS-RL file-level reciprocity |
| `LiLiQ-P/R/R+-1.1` | Permissive / copyleft | Quebec public sector; OSI International |
| `CPAL-1.0` | Copyleft + UI attribution | "Attribution in UI" requirement |
| `CAL-1.0` | Network copyleft + data autonomy | Cryptographic Autonomy License; niche |
| `RPL-1.5` | Strong reciprocity | **Trap: "Deploy" includes internal use** → source even for internal deploys |
| `Sleepycat` | Strong | Berkeley DB (Oracle): app source must be shared; dual-licensed |
| `APSL-2.0` | Copyleft, Apple | Darwin; OSI but FSF says GPL-incompatible; not for new use |
| `GPL-2.0-or-later WITH Classpath-exception-2.0` | Copyleft + linking exception | OpenJDK; enables closed JVM apps |

### 14.7 Compatibility matrix (combining into one work)
| Source ↓ / Target → | GPLv2-only | GPLv3 | AGPLv3 | MPL-2.0 | Closed |
|---|---|---|---|---|---|
| MIT/BSD-2/3/ISC/0BSD | ✅ | ✅ | ✅ | ✅ | ✅ |
| Apache-2.0 | ❌ | ✅ | ✅ | ✅ | ✅ |
| GPLv2-only | ✅ | ❌ | ❌ | ❌* | ❌ |
| GPLv2-or-later | ✅ | ✅ (via v3) | ✅ | ❌* | ❌ |
| GPLv3 | ❌ | ✅ | ✅ (§13 combo) | ❌* | ❌ |
| AGPLv3 | ❌ | ✅ | ✅ | ❌* | ❌ |
| MPL-2.0 (no Exhibit B) | ✅ | ✅ | ✅ | ✅ | ✅ (Larger Work) |
| LGPL-2.1/3.0 | ✅ (upgrade) | ✅ | ✅ | — | ✅ linking conditions |
| EUPL-1.2 | ✅ (appendix) | ✅ | ✅ | ✅ | ❌ |
| CDDL/EPL (no secondary) | ❌ | ❌ | ❌ | ❌ | ❌ |
| BSD-4 / old OpenSSL | ❌ | ❌ | ❌ | ❌ | ✅ |
| CC-BY-SA-4.0 | ❌ | ✅ (one-way) | ❌ | ❌ | ❌ |

\* MPL→GPL combination works (secondary-compatible), but GPL code cannot be *relicensed* to MPL. Aggregation (separate works) needs no compatibility.

### 14.8 Relicensing, CLA/DCO, dual-licensing law
**License change is possible only if you control all copyrights** — or contributions were assigned. Released versions stay under the old license irrevocably; only *future* versions can be relicensed.

| Mechanism | What it does | When |
|---|---|---|
| DCO (`Signed-off-by`) | Contributor certifies rights (Developer Certificate of Origin) | Community projects, CNCF default; no relicensing power |
| CLA | Grants project broad rights (often relicensing) | Open-core, dual-license, commercial flexibility |
| Copyright assignment | Copyright transfers (FSF, Qt) | Max control; heavy for contributors |

Proven dual-license models: MySQL/Qt/iText/Ghostscript (GPL/AGPL + commercial → enterprises that can't accept copyleft buy; requires CLA/assignment); Rust `MIT OR Apache-2.0` (two open, user chooses); open-core (open core + proprietary `ee/` — two codebases, not dual-licensing the same code).
Cautionary: Elastic (Apache→SSPL/ELv2 2021) and Redis (BSD→RSAL/SSPL 2024) could switch because they owned the code — but communities forked (OpenSearch, Valkey). **Fork is the community's veto on relicensing**, and it works only if the old license was open.

---

## 15. Source-Available / Fair-Code / Commercial Licenses

### 15.1 Why they exist
Cloud giants (esp. AWS) offered open products as hosted services without contributing ("free-riding"). 2018–2024 produced use-restricted licenses. RedMonk 2026: **statistically marginal but strategically significant** (MongoDB, Terraform). Notably Elastic and Redis *returned* to OSI AGPL in 2024–2025.

### 15.2 BUSL-1.1 (Business Source License) — timed opening
- Parameters: Licensor, Licensed Work, **Additional Use Grant** (free use scope, e.g. non-production or <N nodes), **Change Date (≤4 years** from version release), **Change License** (what it becomes, e.g. Apache-2.0/GPL) ([FOSSA](https://fossa.com/blog/business-source-license-requirements-provisions-history/)).
- After Change Date the version is automatically under the Change License — temporary restriction, not permanent.
- Users: HashiCorp (Terraform/Vault/Nomad/Consul; MPL→BSL 10 Aug 2023), MariaDB MaxScale, Couchbase (2021), Materialize, Redpanda, Outline, Directus.
- Risks: not OSI → "open source" marketing is wrong; **fork risk realized** (OpenTofu, LF, MPL-2.0, Terraform 1.5 fork); IBM bought HashiCorp $6.4B (2024–2025) — license didn't block acquisition but community trust was lost.
- Name collision: SPDX `BSL-1.0` = **Boost** (permissive!); `BUSL-1.1` = Business Source. Don't confuse.
- Choose BUSL to protect production commercial use while promising opening (databases, infra). Parameters are a business decision.

### 15.3 FSL (Functional Source License) — simplified BSL competitor
- `FSL-1.1-ALv2`/`FSL-1.1-MIT` (Sentry, 2023): two fixed parameters — **Permitted Purpose = anything except Competing Use**, and **opens to Apache-2.0 or MIT after 2 years** per version ([fsl.software](https://fsl.software/), [SPDX](https://spdx.org/licenses/FSL-1.1-ALv2.html)).
- Less parameter sprawl than BSL → less legal tuning, less flexibility. Patent clause included.
- Users: Sentry (BUSL→FSL 2023, Fair Source 2024), **Liquibase** (FSL 2025), growing startup set.
- Choose FSL for SaaS competition protection without BSL complexity and with fast (2 y) opening.

### 15.4 Elastic License 2.0 (ELv2) — three simple limits
`Elastic-2.0`: use/modify/redistribute allowed, but you may not ([Elastic FAQ](https://www.elastic.co/licensing/elastic-license/faq)):
1. provide the software to third parties as a **hosted/managed service**;
2. circumvent license-key functionality;
3. remove/obscure notices.
- Users: Elasticsearch/Kibana (2021–), Apollo GraphQL Router, Airbyte.
- **No timer** → permanent restriction (unlike BSL/FSL). Elastic added AGPL in 2024 → now tri-licensed (AGPL OR ELv2 OR SSPL).
- Choose ELv2 to block only cloud hosting + key circumvention, allowing everything else (internal production, modification, commercial use in your own product).

### 15.5 SSPL-1.0 (Server Side Public License) — most radical
- MongoDB (2018), GPLv3-based but **§13:** offering the program as a service requires releasing the **entire service stack** (management, orchestration, monitoring, backup, APIs…) under SSPL.
- **OSI did not approve** — deemed discriminatory against service providers. Practically impossible to satisfy commercially → de facto "no cloud competition".
- Counter-move: AWS DocumentDB (MIT-licensed alternative path).
- Choose SSPL only if you truly want whole-stack openness from providers — accepting it's widely viewed as non-open and community-hostile. Usually AGPL or ELv2 is better.

### 15.6 Other source-available licenses
| License | Restriction | Users / notes |
|---|---|---|
| RSALv2 (Redis Source Available) | No competing commercial offering / DBaaS | Redis 7.4+ (2024); Redis 8 also AGPL |
| `SUL-1.0` (Sustainable Use) | Internal use OK, no hosting/resale to third parties | **n8n** (fair-code, 2022); SPDX `SUL-1.0` |
| Timescale License (TSL) | No DBaaS competition; Apache core separate | TimescaleDB hybrid |
| Confluent Community License | No competing SaaS | Confluent/ksqlDB (2018) |
| Commons Clause | *Rider* on permissive: "you may not sell the software" | Not standalone; makes Apache/MIT non-open |
| CockroachDB Software License | Proprietary, source visible (2024→); **private source development since Sept 2026** | Apache→BSL 2019→proprietary 2024; BSL 22.1 Change License (Apache) effective May 2025 |
| PolyForm family | Standardized non-open templates | §15.7 |

### 15.7 PolyForm Project — standardized non-open templates
Kyle Mitchell's collection fills gaps (non-commercial, trial, small-business) ([polyformproject.org](https://polyformproject.org/licenses)):
| SPDX / name | Allows | Forbids |
|---|---|---|
| `PolyForm-Noncommercial-1.0.0` | Non-commercial use/modify/redistribute | Commercial use |
| `PolyForm-Free-Trial-1.0.0` | 32-day trial | Use after trial |
| `PolyForm-Internal-Use-1.0.0` | Internal org use | External offering |
| `PolyForm-Small-Business-1.0.0` | Under revenue/headcount thresholds | Large enterprises |
| `PolyForm-Perimeter-1.0.0` | All but competing use | Competing with licensor |
| `PolyForm-Shield-1.0.0` | Like Perimeter, aimed at licensor's products | Competing product |
Also **Parity** (`Parity-7.0.0`) and **Prosperity** (LicenseZero): non-commercial + copyleft-like / 30-day commercial trial. Choose PolyForm for a polished non-open template instead of a custom EULA.

### 15.8 Ethical source & use-restricted — why not "open"
- Hippocratic 3.0 (no human-rights abuses), JSON ("Good, not Evil" — ASF Category X 2016; Debian non-free).
- OSD 5–6 bar person/field discrimination → ethical restrictions make a license non-open **and** incompatible with all OSI code (can't combine MIT lib with Hippocratic code).
- SPDX also has `BSD-3-Clause-No-Military-License`, No-Nuclear variants — same problem.
- Recommendation: put ethics in *terms of use* separate from the code license, or knowingly accept non-open status. Don't call it open source.

### 15.9 Source-available summary
| License | Restriction type | Timer | OSI | Strategic goal |
|---|---|---|---|---|
| `BUSL-1.1` | Configurable (Additional Use Grant) | ≤4 y → open | ❌ | Paid production, promised opening |
| `FSL-1.1-*` | Competing Use | 2 y → Apache/MIT | ❌ | SaaS shield, fast opening |
| `Elastic-2.0` | Hosting + key circumvention | None | ❌ | Only cloud competition blocked |
| `SSPL-1.0` | Whole-stack openness | None | ❌ | Max reciprocity for services |
| `SUL-1.0` | Hosting/resale | None | ❌ | Fair-code, free internal use |
| `PolyForm-*` | Non-commercial/trial/size/competition | None | ❌ | Segmented commercial model |

---

## 16. Content, Data, Fonts, Hardware & AI Licenses

### 16.1 Creative Commons — for content, not code
| SPDX | Allows | Open? | Use |
|---|---|---|---|
| `CC0-1.0` | Everything, no conditions | Yes (Open Definition) | Data, examples, PD |
| `CC-BY-4.0` | Everything, attribution | Yes | Docs, research data, media |
| `CC-BY-SA-4.0` | + share-alike | Yes | Wikipedia, GitLab docs; **one-way compat to GPLv3** |
| `CC-BY-NC-4.0` | Non-commercial | **No** | Non-open content |
| `CC-BY-ND-4.0` | No derivatives | **No** | Unmodified publications |
| `CC-BY-NC-SA/ND` | Combinations | **No** | — |
| `GFDL-1.3-or-later` | Doc copyleft | Yes (FSF) | Wikipedia (dual CC-BY-SA); awkward invariant sections |

CC recommends against using CC for code (no patent clause, no source-code concept) — except CC0. For docs-as-code, MIT/Apache is often more practical (same license as code); CC-BY/BY-SA is the content standard.

### 16.2 Data & databases
- `ODbL-1.0` (OpenStreetMap): database copyleft; note EU *sui generis* database right (15 y) poorly covered by CC.
- `ODC-By-1.0`, `PDDL-1.0` (PD data).
- `CDLA-Permissive-2.0`/`CDLA-Sharing-1.0`: designed for analytics/ML data.
- Public sector: `OGL-UK-3.0`, `NLOD-2.0`, `DL-DE-BY-2.0`, `etalab-2.0`.
- AI training data: always check the data license separately — model "openness" doesn't remove data restrictions (§16.5).

### 16.3 Fonts
- `OFL-1.1` (SIL): standard. Use/embed/modify/redistribute; **Reserved Font Name** (modified version can't use original name); font may not be sold *alone* (bundled OK). SPDX variants `OFL-1.1-RFN`/`-no-RFN`.
- `IPA` (Japan), `Ubuntu-font-1.0`, `Apache-2.0` (some Google Fonts).

### 16.4 Hardware
- `CERN-OHL-S-2.0`/`W-2.0`/`P-2.0` (strongly/weakly reciprocal/permissive): OSI-approved hardware family (CERN); mirrors GPL/LGPL/MIT spectrum for boards/mechanics.
- `Solderpad` (Apache-based), `TAPR-OHL-1.0`.
- Firmware and hardware (gerbers/schematics) may carry different licenses (e.g. firmware MIT, hardware CERN-OHL-S).

### 16.5 AI models: weights ≠ source code, and a new license layer
**OSAID 1.0** (OSI, 28 Oct 2024): Open Source AI requires (1) weights/parameters under OSI-approved terms, (2) code, (3) *sufficiently detailed* training-data information ([OSI](https://opensource.org/ai/open-source-ai-definition)). **"Open weights" ≠ open source** — Llama is open weights, not open source.

| Model license | Type | Restrictions | Examples |
|---|---|---|---|
| `Apache-2.0` | Truly open | None | Mistral (some), Qwen, OLMo, TF/PyTorch code |
| `MIT` | Truly open | None | DeepSeek (R1) |
| **`OpenMDW-1.0`/`1.1`** | **New (2025–26): permissive ML license** | None; covers **weights + architecture + data + code + docs** as one whole | Linux Foundation/PyTorch Foundation (Jul 2025); **NVIDIA adopted 1.1** (Cosmos, Isaac GR00T, Nemotron, May 2026); OSI approval sought Aug 2026 |
| Llama Community License | Non-open community license | **>700M MAU** needs separate license; "Built with Llama" attribution; **Llama 4 multimodal: EU-domiciled persons/companies granted no rights** (end-users exempt) | Meta Llama 3.x/4 |
| Gemma Terms of Use | Non-open | Use policy, flow-down | Google Gemma |
| OpenRAIL-M | Use-restricted | Field-of-use bans (not OSD) | BLOOM, Stable Diffusion (CreativeML OpenRAIL-M) |
| MRL (Mistral Research) | Non-commercial | Research only | Some Mistral models |

**2026 recommendation:** truly open model → `Apache-2.0` or `OpenMDW-1.1` (purpose-built for model materials, covers data+docs). Use restrictions → say "open weights, restricted use", not open source. **Always check training-data license separately.**

### 16.6 Special & historical (recognize, don't pick for new projects)
`W3C-20150513` (specs), `Community-Spec-1.0`, `LPPL-1.3c` (LaTeX), `Vim` (charityware, GPL-compat), `Ruby` (dual Ruby/BSD-2), `Unicode-3.0`, `OpenSSL` (old dual OpenSSL/SSLeay = advertising clauses, GPL-incompat; **3.0+ = Apache-2.0**), `NCSA`, `ZPL-2.1`, `PHP-3.01`, `Sleepycat`, `QPL-1.0` (old Qt), `JSON` (non-open, ASF Category X).

---

## 17. Practical License Implementation in Repositories

### 17.1 Applying a license — exact steps
1. `LICENSE` (or `COPYING`): full unmodified text. MIT/Apache: fill copyright line (`Copyright 2026 Name / Company`). Apache: use appendix. GPL: keep "or later" if you want flexibility. MPL: add Exhibit A header. BUSL: fill parameters. FSL: pick ALv2/MIT variant + Permitted Purpose.
2. SPDX header per source file (§17.2).
3. `NOTICE` (Apache): third-party attributions; no extra restrictions.
4. Manifest fields (§17.3).
5. README: "Licensed under X" + link; dual: "MIT OR Apache-2.0".
6. Contribution process: DCO (`git commit -s`) or CLA — choose before first external PR (§14.8).

### 17.2 SPDX headers & REUSE
```python
# SPDX-FileCopyrightText: 2026 Company Ltd
# SPDX-License-Identifier: Apache-2.0
```
```typescript
// SPDX-FileCopyrightText: 2026 Company Ltd
// SPDX-License-Identifier: MIT
```
```rust
// SPDX-License-Identifier: MIT OR Apache-2.0
```
```go
// SPDX-License-Identifier: BSD-3-Clause
```
```c
/* SPDX-License-Identifier: GPL-3.0-or-later */
```
```java
// SPDX-License-Identifier: EPL-2.0
```
`REUSE.toml` (REUSE 3.2+) aggregates; `reuse lint` in CI checks coverage. Use only current SPDX IDs (`GPL-2.0` deprecated → `-only`/`-or-later`).

### 17.3 Manifest fields by ecosystem
| Ecosystem | Field | Example |
|---|---|---|
| npm | `license` | `"MIT"` / `"(MIT OR Apache-2.0)"` |
| Cargo | `license` / `license-file` | `"MIT OR Apache-2.0"` |
| Python | `license-expression` + `license-files` (PEP 639) | `"Apache-2.0"` |
| NuGet | `PackageLicenseExpression` | `"Apache-2.0"` |
| Maven | `<licenses><license><name>` | SPDX name + URL |
| Go | no field → `LICENSE` file | `BSD-3-Clause` |

### 17.4 Satisfying copyleft duties
- GPL: Corresponding Source included OR written offer (≥3 y); build scripts, install instructions; GPLv3 User Product → Installation Information.
- AGPL: visible source link in the network UI.
- LGPL: dynamic linking or object files for relinking; library changes shared.
- MPL: Exhibit A header; MPL-file source available; Exhibit B if non-secondary.
- Apache: LICENSE + NOTICE + change marks.

### 17.5 Open-core / monorepo
```text
LICENSE            # Apache-2.0 (core)
ee/LICENSE         # Proprietary (enterprise)
```
SPDX per path; `ee/` under a different license. GitLab model: MIT core + proprietary `ee/`. **CLA required** if core contributions ship in the commercial edition.

### 17.6 Tooling & CI
```yaml
# .github/workflows/license-check.yml
name: license-check
on: [pull_request]
permissions: { contents: read }
jobs:
  dependency-review:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@<FULL_SHA>
      - uses: actions/dependency-review-action@<FULL_SHA>
        with:
          deny-licenses: AGPL-3.0, GPL-3.0, SSPL-1.0, BUSL-1.1
          # or allow-licenses: MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, MPL-2.0
```
```toml
# cargo-deny.toml (Rust)
[licenses]
allow = ["MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "MPL-2.0", "Unicode-3.0"]
confidence-threshold = 0.93
```
| Tool | Use |
|---|---|
| license-checker (npm) | `npx license-checker --summary` |
| pip-licenses | `pip-licenses --format=json` |
| go-licenses | `go-licenses report ./...` |
| cargo-deny | `cargo deny check licenses` |
| ScanCode Toolkit | `scancode -clipeu --json-pp out.json .` (also non-SPDX) |
| ORT | Full compliance pipeline |
| FOSSA / Snyk / Black Duck | Commercial SBOM + policy |
| syft | `syft dir:. -o spdx-json` (SBOM with licenses) |
| reuse | `reuse lint` |
| GitHub licensee | Detects LICENSE → About license |

**SBOM/CRA 2026:** SBOM (SPDX/CycloneDX) carries license data; CRA mandates component documentation, not a specific license; OSS-steward concept lightens duties. License compliance is supply-chain management.

---

## 18. Scenario Selection Matrix (30 Scenarios)

| # | Scenario | Recommendation | Why | Trap |
|---|---|---|---|---|
| 1 | General library, max adoption | `MIT` | Minimal friction, universally compatible | No explicit patent grant |
| 2 | Enterprise library, patent risk | `Apache-2.0` | Grant + termination, enterprise favorite | NOTICE; GPLv2-only incompatible |
| 3 | Rust crate | `MIT OR Apache-2.0` | Ecosystem standard, max compatibility | `OR` not `AND` |
| 4 | npm package | `MIT` | npm mainstream | `ISC` is just npm-init default |
| 5 | CNCF/foundation project | `Apache-2.0` | Foundation requirement, patents | Category X deps banned |
| 6 | App, changes back | `GPL-3.0-or-later` | Strong copyleft, patents, anti-tivoization | No closed derivatives |
| 7 | SaaS, cloud shield, still open | `AGPL-3.0-only` | §13 closes ASP loophole; Elastic/Redis/Grafana model | Some enterprises ban AGPL |
| 8 | SaaS + commercial sales | `AGPL-3.0-only` + CLA + commercial exception | Dual-license (iText/MySQL) | CLA mandatory; community may feel betrayed |
| 9 | Source visible, shield, opens later | `FSL-1.1-ALv2` (2 y) or `BUSL-1.1` (≤4 y) | Timed opening | Not open source; fork risk (OpenTofu) |
| 10 | Only cloud hosting blocked | `Elastic-2.0` | 3 simple limits | Permanent, no timer |
| 11 | Library, closed linking OK, changes shared | `MPL-2.0` | File-level, no linking duty | Exhibit B blocks GPL compat |
| 12 | LGPL tradition (Qt-like) | `LGPL-3.0-or-later` + commercial | Library copyleft + relink | Static needs object files |
| 13 | Embedded Linux device | `GPL-2.0-only` (Linux) | Linux license; syscall-note | GPLv3 would require Installation Info |
| 14 | CLI tool, enterprise-safe | `MIT` / `Apache-2.0` | No copyleft friction | — |
| 15 | Internal tool, no distribution | Any / proprietary | Copyleft doesn't trigger internally | **AGPL triggers on network use!** Contractor IP assignment |
| 16 | Open-core startup | `Apache-2.0` core + CLA + `ee/` OR `AGPL` core | GitLab vs Grafana model | CLA before first PR; IP-leak boundary |
| 17 | Documentation | `CC-BY-4.0` / `CC-BY-SA-4.0` (or `MIT` docs-as-code) | Content standard | CC not for code |
| 18 | Data / database | `CC0-1.0` / `CC-BY-4.0`; DB `ODbL-1.0` / `CDLA-Permissive-2.0` | EU database right | Data license ≠ code license |
| 19 | Font | `OFL-1.1` | Standard, RFN | Can't sell alone |
| 20 | Hardware | `CERN-OHL-S/W/P-2.0` | OSI-approved hardware family | Firmware separate |
| 21 | Truly open AI model | `Apache-2.0` or `OpenMDW-1.1` | OSAID-aligned; OpenMDW covers data+weights | Training-data license separate |
| 22 | AI model with use limits | `OpenRAIL-M` / Gemma / Llama | Use policy | Not "open source"; Llama EU restriction |
| 23 | Research code | `MIT`/`BSD` + `CITATION.cff`; data `CC-BY-4.0` | Academic practice | — |
| 24 | EU public sector / project | `EUPL-1.2` | 23 languages, compat appendix | Network dimension |
| 25 | WordPress theme/plugin | `GPL-2.0-or-later` | Derivative of WordPress | Non-GPL theme violates |
| 26 | Mobile app to App Store | `MIT`/`Apache-2.0`/`MPL-2.0` | GPL + App Store terms conflict (VLC) | GPL code unsuitable for App Store |
| 27 | Game engine / C++ lib | `MIT` / `Zlib` / `BSL-1.0` (Boost) | No binary attribution | `BSL-1.0` ≠ `BUSL-1.1` |
| 28 | "Might relicense later" | Any + **CLA/assignment now** | Otherwise can't relicense | Old versions stay old license |
| 29 | Ethical restrictions | Hippocratic (non-OSI) | Use policy | Incompatible with all OSI code |
| 30 | "Public domain" | `CC0-1.0` (data) / `0BSD` (code) | EU moral rights | CC0 grants no patents → code use `0BSD` |

---

## 19. Common Mistakes, Case Studies & Trends

### 19.1 Top 15 mistakes
1. No `LICENSE` file → all rights reserved (>80% of repos).
2. "MIT" in README without full text → weak/contestable.
3. AGPL dependency in SaaS unnoticed → network source duty.
4. Apache `NOTICE` omitted → §4 violation.
5. BSD-4 / old OpenSSL → GPL-incompatible advertising clause.
6. JSON license → non-open, ASF Category X.
7. CC license on code → no patents/source concept.
8. `Apache-2.0` + `GPLv2-only` combination → incompatible.
9. Calling SSPL/BSL "open source" → term error, reputation damage.
10. CLA forgotten → relicensing impossible later.
11. AI training-data license ignored → model openness doesn't remove data limits.
12. GPL code into App Store → distribution terms conflict.
13. Non-GPL WordPress theme → derivative, violates GPL.
14. "or later" unnoticed → your code may land in GPLv3 projects.
15. Dual-licensing without copyright control → can't sell commercial rights to contributions.

### 19.2 Cases & trends 2017–2026
| Case | Year | Lesson |
|---|---|---|
| React BSD+Patents → MIT | 2017 | Patent-clause direction decides acceptability; ASF/WordPress backlash |
| MongoDB Apache → SSPL | 2018 | OSI rejected; "open source" label contested |
| CockroachDB Apache → BSL → proprietary → private source | 2019→2024→2026 | Full exit from openness; BSL version opened on schedule |
| Elastic Apache → SSPL/ELv2 → +AGPL | 2021→2024 | Return to open; OpenSearch fork lives on |
| Grafana Apache → AGPL | 2021 | AGPL as open-core engine |
| Redis BSD → RSAL/SSPL → +AGPL | 2024→2025 | Valkey fork (LF, BSD-3) |
| Terraform MPL → BSL → OpenTofu fork | 2023 | Fork is community veto; IBM $6.4B deal |
| Akka Apache → BSL → Pekko fork | 2022 | Same pattern |
| Sentry BUSL → FSL → Fair Source | 2023→2024 | New category: timed opening + competition shield |
| Liquibase → FSL | 2025 | FSL spreading |
| Open WebUI MIT → BSD-3 → +branding | 2025 | Branding clauses rising; OSD line blurs |
| OpenMDW (LF) + NVIDIA adoption | 2025→2026 | AI license layer emerges; OSI submission |
| SFC v. Vizio (GPL) | 2021→2026 | Third party (consumer) can demand source; enforcement hardens |
| Hancom v. Artifex (Ghostscript AGPL) | 2016–2019 | AGPL commercial enforcement works |
| Oracle v. Google (APIs) | 2021 | API fair use (US) — not licensing but shapes compatibility thinking |

**2026 trends:** permissive mainstream (73% in GitHub sample, down from 82% in 2022); AGPL returns (Elastic, Redis); Fair Source growth; AI licenses (OpenMDW, OSAID); CRA/SBOM turns license compliance into a supply-chain duty.

---

## 20. Checklists & Consolidated Source Index

### 20.1 Pre-publication checklist
- [ ] `LICENSE` full text + copyright line
- [ ] SPDX headers + `reuse lint`
- [ ] Manifest fields (`package.json` / `Cargo.toml` / `pyproject.toml` / NuGet / Maven)
- [ ] `NOTICE` (Apache) / attributions
- [ ] DCO or CLA chosen, documented in `CONTRIBUTING.md`
- [ ] Dependency licenses checked (`dependency-review` / `cargo-deny` / ScanCode)
- [ ] Copyleft duties satisfied (source offer / AGPL link / LGPL relink)
- [ ] `README.md` "Licensed under X" + link
- [ ] SBOM generated (`syft`)
- [ ] Trademarks/brand handled separately (not via license clause if OSI)

### 20.2 Pre-relicensing checklist
- [ ] Control all copyrights? (CLA / assignment / author list)
- [ ] Old versions stay old license — communicate
- [ ] Fork risk assessed (OpenTofu/Valkey/OpenSearch precedents)
- [ ] Community consulted (issue / RFC)

### 20.3 Questions for an IP lawyer
1. Who owns the code (employees vs contractors)? Assignment clauses in place?
2. Patents to license (`Apache-2.0` §3 vs `MIT`)?
3. Copyleft deps triggering on our distribution form (SaaS / embedded / App Store)?
4. Can we relicense later (CLA)?
5. Trademarks/brand — separate protection?
6. CRA/SBOM duties and OSS-steward status?
7. AI training-data licenses and OSAID requirements?

### 20.4 Consolidated source index

**Licensing primary sources & analyses**
- SPDX License List (3.29.0, 2026-09-16) — https://spdx.org/licenses
- OSI Approved Licenses — https://opensource.org/licenses
- RedMonk: State of Open Source Licensing 2026 — https://redmonk.com/sogrady/2026/03/25/open-source-licensing-2026/
- Redis AGPLv3 (2025-05-01) — https://redis.io/blog/agplv3/ · timeline — https://redisvsmemcached.com/redis-license-timeline/
- LF Valkey launch (2024-03-28) — https://www.linuxfoundation.org/press/linux-foundation-launches-open-source-valkey-community
- Elastic open source again (2024-08-29) — https://www.elastic.co/blog/elasticsearch-is-open-source-again · ELv2 FAQ — https://www.elastic.co/licensing/elastic-license/faq
- Grafana licensing — https://grafana.com/licensing/
- OpenTofu manifesto — https://opentofu.org/manifesto/ · Terraform BSL — https://acemq.com/blogs/terraform-license-bsl-opentofu-decision-for-platform-teams/
- CockroachDB private source (2026-09) — https://www.cockroachlabs.com/blog/source-code-protection/ · RedMonk 2019 — https://redmonk.com/sogrady/2019/06/21/cockroach-source-available/
- Sentry FSL — https://blog.sentry.io/introducing-the-functional-source-license-freedom-without-free-riding/ · Fair Source — https://blog.sentry.io/sentry-is-now-fair-source/ · Liquibase FSL — https://www.liquibase.com/blog/liquibase-community-for-the-future-fsl
- FSL — https://fsl.software/ · SPDX `FSL-1.1-ALv2` — https://spdx.org/licenses/FSL-1.1-ALv2.html
- FOSSA BSL — https://fossa.com/blog/business-source-license-requirements-provisions-history/ · Couchbase BSL — https://www.couchbase.com/blog/couchbase-adopts-bsl-license/
- MongoDB SSPL FAQ — https://www.mongodb.com/legal/licensing/server-side-public-license/faq
- n8n license — https://docs.n8n.io/n8n-community-license · fair-code — https://faircode.io/ · Fair Source — https://fair.io/about/
- EUPL 1.2 — https://eupl.eu/1.2/en/ · compat matrix — https://interoperable-europe.ec.europa.eu/collection/eupl/matrix-eupl-compatible-open-source-licences
- PolyForm — https://polyformproject.org/licenses · source-available list — https://sourceavailable.org/list-of-source-available-licenses/
- OSI OSAID 1.0 — https://opensource.org/ai/open-source-ai-definition
- OpenMDW (LF, 2025) — https://lfaidata.foundation/blog/2025/07/22/simplifying-ai-model-licensing-with-openmdw/ · NVIDIA 1.1 (2026) — https://www.linuxfoundation.org/press/linux-foundation-releases-openmdw-1.1-nvidia-adopts-openmdw-for-cosmos-isaac-gr00t-ising-and-nemotron-ai-model-families
- Llama 4 license — https://dev.meta.ai/llama/llama4/license · EU restriction — https://the-decoder.com/meta-releases-first-multimodal-llama-4-models-leaves-eu-out-in-the-cold/
- Open WebUI license — https://docs.openwebui.com/license/
- ASF Category X — https://www.apache.org/legal/resolved.html · Google third-party licenses — https://opensource.google/documentation/reference/thirdparty/licenses
- SFC v. Vizio — https://sfconservancy.org/copyleft-compliance/vizio.html · Ars trial coverage — https://arstechnica.com/gadgets/2026/05/inside-the-fight-to-force-vizio-to-share-linux-based-source-code-for-its-tvs-os/
