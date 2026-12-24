## Summary

-

## Validation

- [ ] `bun run test`
- [ ] `bun run docs:check` (if docs changed)

## Docs and Config Impact

- [ ] No changes to docs/config contracts
- [ ] Updated docs for Edge Function secrets/config changes
- [ ] Updated `docs/reference/environment-variables.md` if any variable was added, removed or renamed
- [ ] Updated the matching file in `docs/planning/` if behaviour, stack, screens, design, data or build status changed

## Security review

- [ ] No secret, key or credential added to a tracked file
- [ ] New or changed API routes go through the guards in `server/lib/` and `server/src/auth/access-control.ts`
- [ ] Authorization changes have tests covering the denied case, not only the allowed one
