---
language: go
manifests:
  - go.mod
  - go.work
doctest_cmd:
  - "go test ./..."
api_diff_tool: "apidiff"
sbom_tool: "syft . -o cyclonedx-json=sbom.cdx.json"
oidc_registry: "pkg.go.dev proxy index + GoReleaser Cosign/SLSA"
---

# Go Documentation & Verification Profile

## Canonical Layout & Manifests
- Anchor modules with `go.mod` / `go.sum` (and `go.work` for multi-module repositories), placing entrypoints in `cmd/` and non-exported packages in `internal/`.
- Avoid cargo-cult `pkg/` directories when root package paths or `internal/` express visibility cleanly.

## Inline Documentation Standard
- Follow **Go 1.19+ doc comment conventions** (`go doc` / `doc.go` package overviews) formatted via `gofmt`, starting declarations with the symbol name and using doc links (`[Type]`).

## API Reference Generator & Hosting
- Render local docs with `go doc` and rely on **pkgsite** (`pkg.go.dev`) first-party indexing for public Go modules.
- Host internal pkgsite instances or rendered OpenAPI/Protobuf specs for private Go services.

## Native Executable Doc-Test Workflow
- Execute `go test ./...` to compile and verify `Example*` functions in `*_test.go` files against `// Output:` assertions.
- Keep `Example*` tests self-contained so they appear as verified runnable examples on `pkg.go.dev`.

## Linters & Breaking-Diff Gate
- Run `go vet`, `golangci-lint` v2 (`revive`, `staticcheck`), and `govulncheck` on every pull request.
- Check exported Go API compatibility across revisions using `apidiff` (`golang.org/x/exp/cmd/apidiff`).

## OIDC Publishing & SBOM Baseline (2025–2026)
- Tag releases cleanly for the `pkg.go.dev` module proxy index and automate binary releases with **GoReleaser**, Cosign OIDC signing, and SLSA provenance.
- Generate release SBOMs with `syft . -o cyclonedx-json=sbom.cdx.json`.

## Internal-Service Delta
- Internal Go services rely on `internal/` package isolation, committed OpenAPI/Protobuf interface contracts, and alert-linked operational runbooks.
