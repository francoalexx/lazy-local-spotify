# 2026-12-25-import-hint: the page says how to import songs saved to another folder

**Surface:** web (`apps/web`), plus one line in `docs/plan.md`

**Risk:** low. Static text; no script, token or request changes.

## In scope

- `apps/web/index.html`: one hint in the "Already saved" list, below the "Is one missing in Spotify?" line. The owner
  asked for it: in Phase 0 they missed the Spotify folder themselves.
- `docs/plan.md` → The page: the same fact, in one line.

## Out of scope

- The first-visit checklist, the save steps, and any other wording or behaviour.
- The name of Spotify's import button: it was not noted in Phase 0, so the text does not quote one.

## Done when

- [x] The hint shows in the opened list, and the page's accessibility tests (light and dark) pass with it there.
- [x] `pnpm check` passes

## Notes for the hand-off

- `ll-scope-reviewer`: no findings. Cross-provider review by Codex: no findings.
- Not seen on a real iPhone. The steps come from what the owner did in Phase 0.
