---
language: csharp
manifests:
  - "*.csproj"
  - "*.sln"
  - "*.slnx"
  - Directory.Build.props
  - Directory.Packages.props
doctest_cmd:
  - "dotnet test"
api_diff_tool: "Microsoft.DotNet.ApiCompat.Tool"
sbom_tool: "dotnet CycloneDX"
oidc_registry: "NuGet.org Trusted Publishing (OIDC) + SourceLink"
---

# C# / .NET Documentation & Verification Profile

## Canonical Layout & Manifests
- Organize solutions with `.sln` or `.slnx`, `src/`, `tests/`, shared compiler/analyzer settings in `Directory.Build.props`, and central package versions in `Directory.Packages.props`.
- Enable `<GenerateDocumentationFile>true</GenerateDocumentationFile>` in `Directory.Build.props` for public libraries.

## Inline Documentation Standard
- Author **XML Documentation Comments** (`<summary>`, `<param>`, `<returns>`, `<exception>`, and `<inheritdoc/>`) on all public types and members.
- Include `PackageReadmeFile` in NuGet `.csproj` metadata so package consumers see verified usage instructions on NuGet.org.

## API Reference Generator & Hosting
- Build static API sites and conceptual guides with **DocFX** for multi-assembly SDKs.
- For .NET 9+ HTTP services, expose build-time/runtime OpenAPI specs via `Microsoft.AspNetCore.OpenApi` paired with Scalar.

## Native Executable Doc-Test Workflow
- Compile with `dotnet build /warnaserror:CS1591` to fail on missing XML docs and execute sample tests via `dotnet test` (xUnit or NUnit snippet projects).

## Linters & Breaking-Diff Gate
- Enforce Roslyn Analyzers, `.editorconfig` severity rules, and `dotnet format --verify-no-changes` in CI.
- Detect binary and source breaking API changes between package baselines using `Microsoft.DotNet.ApiCompat.Tool`.

## OIDC Publishing & SBOM Baseline (2025–2026)
- Publish packages using **NuGet.org Trusted Publishing (OIDC)** with deterministic builds and **SourceLink** enabled.
- Generate CycloneDX SBOMs using `dotnet CycloneDX`.

## Internal-Service Delta
- Internal .NET services align around `.NET Aspire` service defaults, committed OpenAPI contracts, and `audience: internal` runbooks tested against production alert IDs.
