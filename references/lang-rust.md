---
language: rust
manifests:
  - Cargo.toml
  - Cargo.lock
doctest_cmd:
  - "cargo test --doc"
  - "mdbook test"
api_diff_tool: "cargo-semver-checks"
sbom_tool: "cargo cyclonedx --format json"
oidc_registry: "crates.io Trusted Publishing (OIDC)"
---

# Rust Documentation & Verification Profile

## Canonical Layout & Manifests
- Use `Cargo.toml` (explicit `rust-version` MSRV and workspace members for multi-crate repositories), `src/`, and runnable `examples/`.
- Commit `Cargo.lock` for binaries and services; verify both minimum-supported and stable toolchains in CI.

## Inline Documentation Standard
- Write **rustdoc** Markdown comments (`///` for items, `//!` for crate and module overviews) with `# Examples`, `# Errors`, `# Panics`, and `# Safety` sections where applicable.
- Document `unsafe` invariants explicitly on every unsafe function and block.

## API Reference Generator & Hosting
- Build API docs with `cargo doc` and rely on **docs.rs** first-party auto-hosting for published crates (`[package.metadata.docs.rs]` with `all-features = true`).
- Pair API docs with **mdBook** for long-form tutorials and architecture guides.

## Native Executable Doc-Test Workflow
- Execute `cargo test --doc` to compile and run every fenced Rust snippet in doc comments (marking rare exceptions explicitly with `no_run`, `compile_fail`, or `should_panic`).
- Run `mdbook test` when maintaining book-format guides alongside crate docs.

## Linters & Breaking-Diff Gate
- Enforce `#![deny(missing_docs)]` and `RUSTDOCFLAGS="-D warnings"` to catch broken intra-doc links and missing item documentation.
- Gate code quality, supply-chain policy, and SemVer compatibility using `clippy`, `cargo-deny`, and `cargo-semver-checks`.

## OIDC Publishing & SBOM Baseline (2025–2026)
- Publish crates using **crates.io Trusted Publishing (OIDC)** without long-lived registry API tokens.
- Generate CycloneDX SBOMs with `cargo cyclonedx --format json` during release builds.

## Internal-Service Delta
- Internal Rust services enforce `cargo-deny` license/advisory policies, document Edition 2024 migrations in `docs/adr/`, and bind service runbooks to live alerts.
