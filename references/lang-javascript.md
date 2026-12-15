---
language: javascript
manifests:
  - package.json
doctest_cmd:
  - "node --test"
api_diff_tool: "node --test"
sbom_tool: "syft . -o cyclonedx-json=sbom.cdx.json"
oidc_registry: "npm Trusted Publishing (OIDC) + npm publish --provenance"
---

# JavaScript (Node.js ESM) Documentation & Verification Profile

## Canonical Layout & Manifests
- Declare `"type": "module"`, `"exports"`, `"bin"` (if CLI), and `"engines": { "node": ">=20.0.0" }` explicitly in `package.json`.
- Keep zero-dependency packages clean of undeclared runtime imports and ship an explicit `"files"` whitelist for npm publication.

## Inline Documentation Standard
- Author public module and function doc comments using JSDoc (`/** ... */`) describing parameters, return shapes, and thrown operational errors.

## Native Executable Doc-Test Workflow
- Run `node --test` to verify unit, integration, and dogfooding assertions without external test-runner dependencies.

## OIDC Publishing & SBOM Baseline (2025–2026)
- Publish packages using **npm Trusted Publishing (OIDC)** with `npm publish --provenance` and zero long-lived `NPM_TOKEN` secrets.
- Generate build-time CycloneDX SBOMs (`syft . -o cyclonedx-json=sbom.cdx.json`) and attach Sigstore attestations via GitHub Actions.
