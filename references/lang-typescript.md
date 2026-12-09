---
language: typescript
manifests:
  - package.json
  - tsconfig.json
  - pnpm-workspace.yaml
  - deno.json
doctest_cmd:
  - "tsc --noEmit"
  - "vitest run"
api_diff_tool: "api-extractor"
sbom_tool: "syft . -o cyclonedx-json=sbom.cdx.json"
oidc_registry: "npm Trusted Publishing (OIDC) + npm publish --provenance"
---

# TypeScript / JavaScript Documentation & Verification Profile

## Canonical Layout & Manifests
- Declare `"exports"` and `"types"` entrypoints explicitly in `package.json`, and enable `"strict": true` in `tsconfig.json`.
- Use `pnpm-workspace.yaml` for multi-package monorepos so cross-package imports resolve against built types and declared exports.
- Keep package-level `README.md` focused on 30-second quickstarts and link deep guides to `docs/`.

## Inline Documentation Standard
- Author public API doc comments using **TSDoc** (`/** ... */` with `@param`, `@returns`, `@throws`, and `@remarks`) or typed JSDoc for plain JavaScript modules.
- Document runtime preconditions, error modes, and stability tags (`@public`, `@beta`, `@internal`) directly on exported symbols.

## API Reference Generator & Hosting
- Generate static API reference sites with **TypeDoc** and host on self-hosted GitHub Pages or internal portals (`tsdocs.dev` is unreliable for SLA-backed docs).
- Pair TypeDoc with `@microsoft/api-extractor` to produce canonical `.api.md` surface rollups.

## Native Executable Doc-Test Workflow
- Compile documentation code blocks with `tsc --noEmit` against extracted snippets or example files so signatures never drift.
- Execute behavior-bearing usage examples via `vitest run` (or `node --test` for zero-dependency packages) and UI component stories via Storybook.

## Linters & Breaking-Diff Gate
- Enforce comment syntax and formatting with ESLint 9 flat config (`eslint-plugin-tsdoc`) or **Biome 2**.
- Gate breaking public-surface changes in CI by diffing `.api.md` reports via `api-extractor` (`--local` in dev, strict verification in CI).

## OIDC Publishing & SBOM Baseline (2025–2026)
- Publish packages using **npm Trusted Publishing (OIDC)** with `npm publish --provenance` and zero long-lived `NPM_TOKEN` secrets.
- Generate build-time CycloneDX SBOMs (`syft . -o cyclonedx-json=sbom.cdx.json`) and attach Sigstore attestations via GitHub Actions.

## Internal-Service Delta
- Internal TypeScript services prioritize OpenAPI/GraphQL schema contracts, Storybook UI catalogs, and Archiving ADRs (`docs/adr/`) over npm registry publishing.
- Enforce `audience: internal` and `bannedTerms` leak boundaries when sharing core packages in `open-core` workspaces.
