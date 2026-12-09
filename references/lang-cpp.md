---
language: cpp
manifests:
  - CMakeLists.txt
  - CMakePresets.json
  - meson.build
  - vcpkg.json
  - conanfile.py
  - conanfile.txt
doctest_cmd:
  - "ctest --output-on-failure"
api_diff_tool: "abidiff"
sbom_tool: "syft . -o cyclonedx-json=sbom.cdx.json"
oidc_registry: "vcpkg / Conan Center + Sigstore artifact attestations"
---

# C / C++ Documentation & Verification Profile

## Canonical Layout & Manifests
- Use target-based CMake with `CMakeLists.txt` and `CMakePresets.json` (or `meson.build`), separating public headers in `include/` from implementation in `src/`.
- Declare external dependencies explicitly in `vcpkg.json` or `conanfile.py` / `conanfile.txt`.

## Inline Documentation Standard
- Author **Doxygen** comments (`@brief`, `@param`, `@return`, `@pre`, `@post`) on public headers, classes, and C ABI entrypoints.
- Configure `WARN_AS_ERROR = YES` and `EXTRACT_ALL = NO` in `Doxyfile` so undocumented public symbols and broken references fail CI.

## API Reference Generator & Hosting
- Generate Doxygen XML and render unified user + API documentation via **Breathe + Sphinx** (or **MrDocs** for modern C++ codebases).

## Native Executable Doc-Test Workflow
- Compile and execute `examples/*.cpp` (or `examples/*.c`) as first-class CTest targets via `ctest --output-on-failure`.
- Run example targets under ASan, UBSan, and TSan presets in CI to verify memory and concurrency safety.

## Linters & Breaking-Diff Gate
- Enforce `clang-tidy` and `clang-format --dry-run --Werror` across public headers and sources.
- Verify shared-library binary compatibility with **`abidiff`** (from `libabigail`), recognizing that ABI breaks differ from source API breaks.

## OIDC Publishing & SBOM Baseline (2025–2026)
- Publish package recipes through **vcpkg** or **Conan Center** with an explicit compiler/OS/ABI compatibility matrix and **Sigstore** artifact attestations.
- Generate CycloneDX SBOMs via `syft . -o cyclonedx-json=sbom.cdx.json`.

## Internal-Service Delta
- Internal C/C++ libraries document C++ Core Guidelines safety contracts, supported sanitizer/toolchain matrices, and rollback-capable incident runbooks.
