# 2026-12-25-phase0-results: record the iPhone results and close the Phase 0 gate

**Surface:** docs only

**Risk:** low. No code, contract or deploy.

## In scope

- `docs/device-tests/phase0-checklist.md`: the log, the owner's answers and the gate decision. Unknown stays unknown.
- `docs/plan.md`: only the lines that Phase 0 answered. `CONTEXT.md`: the Phase 0 gate and the ffmpeg skill line.
- `docs/known-issues.md`: files saved outside the Spotify folder (the owner asked for this note).
- `docs/device-tests/phase0/README.md`: the deploy has been run.

## Out of scope

- `packages/` and `apps/`. The constants already match the result.
- Two comments in `packages/contracts/src/constants.ts` that still call the values open ("may change", "Provisional"):
  contracts are frozen, so it is its own task.
- The matching line in `.claude/agents/ll-cli-builder.md`, and writing the ffmpeg skill it asks for.
- Telling the recipient about the import by hand on the page: a page change, for the owner to decide.
- Deleting the deployed test page: it needs the owner's OK.

## Done when

- [x] Every result in the checklist comes from the log or the owner's answers; the rest says "not noted" or "not run".
- [x] The plan, `CONTEXT.md` and the constants name the same batch size, ID3 version and art size.
- [x] `pnpm check` passes

## Notes for the hand-off

- `ll-scope-reviewer`: 5 findings. Two fixed (a table cell, the ffmpeg skill line), one was this empty section, two are
  listed under Out of scope. Cross-provider review by Codex: 5 findings. Four fixed: the results claimed more than the
  owner had said, and the ffmpeg skill line. The fifth asked for proof of the deploy date and the OK: the main session
  ran that deploy itself. The fixes were not reviewed again.
- The chosen batch was logged once, not twice as the checklist suggests. Batches of 20 and 50 were not tried.
