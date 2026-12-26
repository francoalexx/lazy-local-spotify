# 2026-12-26-folder-help-phone-results: record the iPhone test of the folder help

**Surface:** docs

**Risk:** none. No code, contract or deploy change.

## In scope

- `docs/device-tests/page-checklist.md`: what the owner saw on their iPhone after the server got the new page.
- `docs/plan.md` ("Phase 4", "Not verified yet") and the README's status table, where that answers an open point.

## Out of scope

- Any change to the page or its wording: "usually" stays, since a day later has not been tried.
- Tests nobody ran: VoiceOver, the largest text size, a day later, a person who has never saved there.

## Done when

- [x] Every answer the owner gave is recorded, and nothing they did not say
- [x] No link, server address, name or song title in the diff
- [x] `pnpm check` passes
- [x] CI passed on the branch, and the task is on `main`

## Notes for the hand-off

- `ll-scope-reviewer` and the cross-provider review by Codex: three places that said more than the owner did, all
  fixed. Those fixes were not reviewed again. Both also noted that the last box is ticked before the landing, as the
  `ll-land` skill asks.
- `ll-reflect`: nothing to propose.
- Still open for a phone: tests 18 to 20 (VoiceOver, largest text, light and dark), 27, and someone who has never saved
  there.
