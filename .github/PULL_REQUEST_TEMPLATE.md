## Summary

Describe the problem solved, the behavioral change, and any affected `doc-guard` rules, skills, or templates.

## Verification

- [ ] `node --test` passes with zero failures or skipped tests
- [ ] `node bin/doc-guard.mjs check` passes with zero errors
- [ ] `agy plugin validate --strict --json .` returns zero findings
- [ ] Zero runtime dependencies added to `package.json`
- [ ] Relevant Diátaxis documentation under `docs/` and/or `CHANGELOG.md` updated
- [ ] Architectural changes recorded via `node bin/doc-guard.mjs adr new "<title>"` (never edit `Accepted` ADR bodies in place)
- [ ] Commits include DCO `Signed-off-by` (`git commit -s`)
