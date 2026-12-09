---
language: java
manifests:
  - pom.xml
  - build.gradle
  - build.gradle.kts
  - settings.gradle
  - settings.gradle.kts
doctest_cmd:
  - "mvn test"
  - "gradle test"
api_diff_tool: "revapi"
sbom_tool: "mvn org.cyclonedx:cyclonedx-maven-plugin:makeAggregateBom"
oidc_registry: "Maven Central Portal (central.sonatype.com) + GPG"
---

# Java Documentation & Verification Profile

## Canonical Layout & Manifests
- Use Maven (`pom.xml`) or Gradle Kotlin DSL (`build.gradle.kts`, `settings.gradle.kts`) with standard `src/main/java` and `src/test/java` source roots.
- Pin Java toolchain versions explicitly in build manifests for reproducible compilation and `javadoc` generation.

## Inline Documentation Standard
- Write **Javadoc** comments (`@param`, `@return`, `@throws`, `@since`) validated with `-Xdoclint:all` so malformed HTML or broken `@link` tags fail the build.

## API Reference Generator & Hosting
- Publish `-javadoc.jar` artifacts for `javadoc.io` consumption alongside Maven releases, and use **AsciiDoc + Antora** for multi-repository enterprise documentation.

## Native Executable Doc-Test Workflow
- Author code examples using **JDK 18+ JEP 413 `{@snippet}`** tags backed by compiled test sources under `src/test/java` or `snippet-files/`.
- Execute `mvn test` or `gradle test` (JUnit 5 + Spring REST Docs where HTTP examples are tested) to guarantee examples compile and pass.

## Linters & Breaking-Diff Gate
- Enforce static hygiene with Checkstyle, SpotBugs, and Error Prone.
- Gate binary and source API compatibility with **Revapi** (`revapi`) and HTTP contract evolution with SpringDoc OpenAPI diffing.

## OIDC Publishing & SBOM Baseline (2025–2026)
- Publish releases to the **Maven Central Portal** (`central.sonatype.com`, replacing sunset OSSRH) with GPG signatures and complete POM metadata.
- Generate CycloneDX SBOMs via `mvn org.cyclonedx:cyclonedx-maven-plugin:makeAggregateBom` (or `cyclonedxGradlePlugin`).

## Internal-Service Delta
- Internal JVM services use Antora portals, SpringDoc OpenAPI contract diffs, and Archiving ADRs (`docs/adr/`) for cross-team service boundaries.
