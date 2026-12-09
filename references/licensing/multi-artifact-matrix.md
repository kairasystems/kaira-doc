# Multi-Artifact Licensing Matrix & `REUSE.toml` Guide

Repositories frequently combine software code with documentation, datasets, fonts, hardware schematics, or AI model weights. Treating every directory as one code license causes patent, database-right, and package-registry errors.

For license selection questions, start with [decision-framework.md](./decision-framework.md) and [catalog.json](./catalog.json).

## Artifact-Class Rules

| Artifact Class | Directory Prefix | Recommended SPDX | Template | `doc-guard` Code-Manifest Rule |
|---|---|---|---|---|
| **Software code** | `src/`, root manifests | `MIT`, `Apache-2.0`, `MPL-2.0`, `GPL-3.0-or-later` | [MIT.txt](../../templates/licenses/MIT.txt) | `CC-*` and `CC0-1.0` blocked on code manifests (`0BSD`/`MIT-0` allowed). |
| **Documentation** | `docs/` | `CC-BY-4.0`, `CC-BY-SA-4.0`, or `MIT` (docs-as-code) | [CC-BY-4.0.txt](../../templates/licenses/CC-BY-4.0.txt) | Allowed in `docs/LICENSE` or `REUSE.toml` via `multiArtifactPaths`. |
| **Datasets & DBs** | `data/` | `CDLA-Permissive-2.0`, `ODC-By-1.0`, `ODbL-1.0`, `CC0-1.0` | [CC0-1.0.txt](../../templates/licenses/CC0-1.0.txt) | Check upstream training/source data licenses separately. |
| **Fonts** | `fonts/` | `OFL-1.1` (`OFL-1.1-RFN` / `OFL-1.1-no-RFN`) | [OFL-1.1.txt](../../templates/licenses/OFL-1.1.txt) | Fonts cannot be sold standalone; RFN blocks modified reuse of font name. |
| **Hardware** | `hardware/` | `CERN-OHL-P-2.0`, `CERN-OHL-W-2.0`, `CERN-OHL-S-2.0` | — | License firmware (`src/`) separately from schematics/gerbers. |
| **AI Models & Weights** | `models/` | `OpenMDW-1.1`, `Apache-2.0`, `MIT` | [OpenMDW-1.1.txt](../../templates/licenses/OpenMDW-1.1.txt) | **OSAID 1.0:** "open weights" with field-of-use bans is not "open source". |

## Two Supported Multi-Artifact Mechanisms in `doc-guard`

Configure `rules.license.multiArtifactPaths` in `.doc-guard.json` as a flat map of directory prefixes to SPDX 3.29 expressions:

```json
{
  "mode": "oss",
  "tier": 2,
  "rules": {
    "license": {
      "multiArtifactPaths": {
        "docs/": "CC-BY-4.0",
        "fonts/": "OFL-1.1",
        "models/": "OpenMDW-1.1"
      }
    }
  }
}
```

Each configured prefix is satisfied by **either**:

1. **Subtree license file:** Placing `<prefix>/LICENSE` (or `LICENSE.md`, `LICENSE.txt`, `COPYING`) containing the non-empty license text.
2. **Root `REUSE.toml` annotation:** Declaring `version = 1` and matching `[[annotations]]` blocks in root `REUSE.toml`:

```toml
version = 1

[[annotations]]
path = "docs/**"
SPDX-License-Identifier = "CC-BY-4.0"

[[annotations]]
path = ["models/**", "weights/**"]
SPDX-License-Identifier = "OpenMDW-1.1"
```

## Tooling Boundary (`doc-guard` vs. `reuse lint` / `kaira-audit`)

- **`doc-guard check`** performs deterministic root-level verification: validates `REUSE.toml` structure (`version = 1`, `[[annotations]]` `path`, valid SPDX 3.29 expression) and confirms `rules.license.multiArtifactPaths` coverage without crawling per-file source headers.
- **`reuse lint` and `kaira-audit`** (`hygiene-compliance` + `osv-scanner`) own per-source-file SPDX header crawling, PII forensics, and transitive dependency license audits.
