# <Project Name>

> **Mode:** `<oss | commercial | open-core>` · **Tier:** `<1 | 2 | 3>`

One-sentence description of what this project does and who it serves.

<!-- For open-core repositories: clearly label which capabilities are open-source (OSI license) vs. commercial editions. Never label BSL/FSL source-available code as open source. -->

## 30-Second Quickstart

```sh
# Install and verify in one command
```

## Documentation Map

- `ARCHITECTURE.md` — System components, trust boundaries, and data flows.
- `docs/` — Product documentation structured by Diátaxis (`tutorial`, `how-to`, `reference`, `explanation`).
- `docs/adr/README.md` — Active and superseded Architecture Decision Records.
- `SECURITY.md` — Vulnerability reporting and supported release policy.
- `CHANGELOG.md` — Version history following Keep a Changelog 1.1.0 + SemVer 2.0.0.

## Verification

Run project tests and documentation governance checks locally before opening a pull request:

```sh
doc-guard check
```

## License

- State the exact license in `LICENSE` (SPDX ID, e.g., `MIT`, `Apache-2.0`, or `MIT OR Apache-2.0`).
- **Mode honesty:** Only describe the project as "open source" when the root license is OSI-approved; label source-available/fair-source code (`BUSL-1.1`, `FSL-1.1-*`, `Elastic-2.0`) accurately as source-available, and label open-weights AI models as open weights unless OSAID 1.0 criteria are met.
- **Open-core & attribution:** For `Apache-2.0`, maintain an informational `NOTICE` file; for `open-core`, separate proprietary extensions under `ee/LICENSE`.
