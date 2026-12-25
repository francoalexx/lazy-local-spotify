# 2026-12-25-phase0-results: record the iPhone results and close the Phase 0 gate

**Surface:** docs only

**Risk:** low. No code, contract or deploy.

## In scope

- `docs/device-tests/phase0-checklist.md`: the log, the owner's answers and the gate decision. Unknown stays unknown.
- `docs/plan.md`: only the lines that Phase 0 answered. `CONTEXT.md`: the Phase 0 gate line.
- `docs/known-issues.md`: files saved outside the Spotify folder (the owner asked for this note).
- `docs/device-tests/phase0/README.md`: the deploy has been run.

## Out of scope

- `packages/` and `apps/`. The constants already match the result.
- The word "Provisional" in the comment above `SHARE_BATCH_SIZE`: contracts are frozen, so it is its own task.
- Telling the recipient about the import by hand on the page: a page change, for the owner to decide.
- Deleting the deployed test page: it needs the owner's OK.

## Done when

- [ ] Every result in the checklist comes from the log or the owner's answers; the rest says "not noted" or "not run".
- [ ] The plan, `CONTEXT.md` and the constants name the same batch size, ID3 version and art size.
- [ ] `pnpm check` passes

## Notes for the hand-off
