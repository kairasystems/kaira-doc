# Survey: Antigravity Strict Plugin Validator & Multi-Client `agentskills.io` Schema

- **Type:** `research` (AFK)
- **Status:** Decided (2026-12-09)

## Verified Findings

1. **Baseline Sibling Validation (`kaira-kit`):**
   - `agy plugin validate <kaira-kit-dir> --strict --json` returned `0` errors, `0` warnings, and `0` notes (`"agentPluginsSpec": false`, 12 skills, 4 agents, 1 rule, 1 hook).
   - `kaira-kit`'s `plugin.json` includes `"name"`, `"displayName"`, `"version"`, `"description"`, `"author"`, `"logo": "assets/logo.svg"`, and `"suggestedPrompts"`.

2. **Empirical Scratch Probe Results (`agy plugin validate --strict --json`):**
   - **UTF-8 BOM Rejection (Critical):** Any `plugin.json` starting with a UTF-8 Byte Order Mark fails validation with severity `error` (`"starts with a UTF-8 byte order mark, which the loader can't parse. Save the file without one. The loader skips this plugin"`). All plugin files must be saved as BOM-free UTF-8 with LF line endings.
   - **Logo Note:** Omitting `"logo"` in `plugin.json` emits a `note` suggesting `"logo": "assets/logo.svg"` (`.png`, `.svg`, `.jpg`, `.jpeg`, `.webp`). Adding `"logo"` keeps `--strict` completely clean.
   - **Skill Subdirectories Accepted:** Including `skills/<name>/references/`, `skills/<name>/templates/`, `skills/<name>/scripts/`, as well as plugin-root `references/` and `templates/`, passed `--strict --json` with `EXIT: 0` (`skills: 1`, zero errors/warnings).
   - **Frontmatter Schema Compatibility (`agentskills.io` + `agy --strict`):**
     - Case 1 (`name`, `description`, `disable-model-invocation`, `license`, `compatibility`, nested `metadata: { version, tags }`, `allowed-tools`) passed with `EXIT: 0` and zero warnings.
     - Case 2 (top-level `version`, `tags`) also passed `agy plugin validate --strict`, **however** per the open `agentskills.io` specification (and sibling `archify`/`archify-pr` conventions), `version` and `tags` belong inside the string-valued `metadata:` map so external strict `agentskills.io` validators never reject unknown top-level keys.

3. **Multi-Client Skill Discovery Paths:**
   - **Antigravity:** Plugin `skills/<name>/SKILL.md` plus workspace `.agents/skills/*/SKILL.md` (and hierarchical discovery up to `.git`).
   - **Cross-Tool Portability:** `.claude/skills/`, `.gemini/skills/`, `.github/skills/` (Copilot/VS Code), and `.agents/skills/` differ in discovery paths and invocation rules; canonical skill folders should live in one place and expose thin adapters/symlinks without forking normative `SKILL.md` text.
