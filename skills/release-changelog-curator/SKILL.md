---
name: release-changelog-curator
description: "Draft Keep a Changelog 1.1.0 entries, open-core edition tags, and redacted customer-safe release notes verified against doc-guard leak gates. Use only on explicit user request; NEVER run git tag, git push --tags, or package/release publishing commands."
license: MIT
compatibility: "Node.js >=20 for doc-guard CLI; portable across Antigravity, Claude Code, Gemini CLI, and GitHub Copilot."
disable-model-invocation: true
metadata:
  version: "0.1.0"
  category: "release-engineering"
  tags: "changelog,release-notes,semver,deprecation,open-core"
---

# Release Changelog Curator

> **User-Invoked Only (`disable-model-invocation: true`):** Run this skill only on an explicit user request; if activated autonomously in a client that does not enforce `disable-model-invocation`, stop and ask for explicit user confirmation before drafting or modifying release files.

Draft dual-audience changelogs and release notes from verified Git/PR history while preserving **Information Plane Isolation** and **SemVer 2.0.0** discipline.

## When to Use (Positive Triggers)

- Summarizing unreleased commits or merged PRs into `CHANGELOG.md` following Keep a Changelog 1.1.0.
- Preparing redacted customer-facing release notes for `commercial` or `open-core` releases, or drafting a deprecation notice.

## When NOT to Use & Guardrails

- **Never mutate tags or publish:** NEVER execute `git tag`, `git push --tags`, `npm publish`, `pypi`/`crates` publish, or `gh release create` autonomously; produce drafts/diffs only for human release sign-off.
- **Zero internal leaks on external surfaces:** Strip internal ticket IDs, internal hostnames, unreleased roadmap promises, and customer-specific incident details from public/customer release notes.
- **Honest edition labeling (`open-core`):** Tag entries `[OSS]` or `[Enterprise]` accurately without mislabeling proprietary or source-available code as open source.

## Workflow

1. **Inspect history (read-only):** Run `git log <last-tag>..HEAD --oneline` (or inspect merged PR summaries) and check breaking API diffs via the active language profile's `api_diff_tool`.
2. **Draft changelog & deprecations:**
   - Follow [Changelog Template](../../templates/root/CHANGELOG.md) (`Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, `Security`).
   - For breaking or retiring interfaces, draft a record using [Deprecation Template](../../templates/records/deprecation.md).
   - For `commercial` / `open-core` external notes, write customer-facing release notes to a separate redacted surface.
3. **Verify leak, license & link gates:** Verify `NOTICE` and license metadata updates alongside `[OSS]`/`[Enterprise]` honesty, then run `doc-guard check` for leak and link integrity.

## Sibling Ecosystem Handoffs

- **Pre-Release Security & License Audit:** Recommend `kaira-audit scan --profile deep` before cutting a release to audit dependencies, SPDX licenses, and SAST findings.
- **Visual Release Walkthrough:** Hand off to `archify-pr` when a major release benefits from a visual architecture diff walkthrough.
