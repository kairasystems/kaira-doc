# Constraints

Last reviewed: 2026-12-09 by @owner

## Floor (always enforced, no setup required)
- No new suppression comments: `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`, `eslint-disable`, `biome-ignore`, `# noqa`, `# type: ignore`
- No unimplemented stubs: `throw new Error("Not implemented")`, `raise NotImplementedError`, empty `catch {}`
- No skipped or deleted tests (`it.skip`, `@pytest.mark.skip`, removed assertions) without an approved reason
- No secrets in source
- This file is never weakened to make a change pass

## Enforced with numbers
| Dimension | Rule | Checked by | Runs at |
|---|---|---|---|
| Tests | Zero test failures | `node --test` | every edit |
| Plugin schema | 0 errors and 0 warnings | `agy plugin validate --strict --json .` | task end, PR |
| Floor | No shortcuts to green | `node "<KAIRA_KIT_ROOT>/scripts/floor-guard.mjs"` | task end, PR |
| Dependencies | 0 runtime npm dependencies | `package.json` | PR |
| Encoding | 0 UTF-8 BOMs and LF line endings | `agy plugin validate --strict --json .` | task end, PR |

## Measured, not yet enforced (Ratchets)
| Metric | Today | Direction |
|---|---|---|
| Test files | 10 | must not fall |

## Exceptions
| ID | Rule | Path | Reason | Owner | Expires |
|---|---|---|---|---|---|
