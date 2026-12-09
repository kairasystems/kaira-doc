---
language: python
manifests:
  - pyproject.toml
  - setup.py
  - setup.cfg
  - uv.lock
  - requirements.txt
doctest_cmd:
  - "pytest --doctest-modules src/"
api_diff_tool: "griffe check"
sbom_tool: "cyclonedx-py environment --of JSON -o sbom.cdx.json"
oidc_registry: "PyPI Trusted Publishers (OIDC) + PEP 740 attestations"
---

# Python Documentation & Verification Profile

## Canonical Layout & Manifests
- Use a PEP 621 / PEP 639 `pyproject.toml` with a `src/` package layout, committed `uv.lock`, and a `py.typed` marker for PEP 561 type distribution.
- Avoid legacy `setup.py` execution paths except when reading older repositories during migration.

## Inline Documentation Standard
- Follow **PEP 257** docstrings using consistent Google or NumPy section conventions (`Args:`, `Returns:`, `Raises:`, `Examples:`).
- Pair docstrings with complete PEP 484 type annotations so signatures and prose remain mechanically checkable.

## API Reference Generator & Hosting
- Default to **MkDocs Material + `mkdocstrings`** for modern Python libraries, or **Sphinx** (`autodoc`, `napoleon`) hosted on Read the Docs v2 when advanced cross-referencing is required.

## Native Executable Doc-Test Workflow
- Run `pytest --doctest-modules src/` alongside `--doctest-glob="*.md"` (or `sphinx-build -b doctest`) so docstring and Markdown examples execute on every pull request.
- Keep fixture setup deterministic and free of live network calls.

## Linters & Breaking-Diff Gate
- Lint docstrings and code hygiene with `ruff` (enabling `D` pydocstyle rules) and run strict static type checking via `mypy` or `pyright`.
- Detect unintended public API removals or signature breaks using `griffe check`.

## OIDC Publishing & SBOM Baseline (2025–2026)
- Release distributions via **PyPI Trusted Publishers (OIDC)** with **PEP 740** digital attestations and zero stored PyPI API tokens.
- Generate environment SBOMs with `cyclonedx-py environment --of JSON -o sbom.cdx.json`.

## Internal-Service Delta
- Internal FastAPI and Django services commit generated OpenAPI specs, pin dependencies via `uv.lock`, and maintain alert-bound operational runbooks in `docs/runbooks/`.
- Exclude internal service endpoints and hostnames from public or `open-core` documentation planes.
