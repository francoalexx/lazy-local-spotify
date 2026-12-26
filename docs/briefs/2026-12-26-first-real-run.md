# 2026-12-26-first-real-run: record the first real setup and the first iPhone runs

**Surface:** docs (`README.md`, `docs/plan.md`, `docs/device-tests/page-checklist.md`, `CONTEXT.md`).

**Risk:** none. No code changes. The files become public, so no address, name or song title from the run is in them.

## In scope

- What `lazylocal setup` did on a real account, with the owner's OK, and what that settles under "Not verified yet".
- What the owner reported from two iPhones, in the page checklist. What was not reported is marked "not noted".
- The README's Status table: what is tested now.
- The owner's next step for the page, in the plan.

## Out of scope

- Any code, also the clearer page: that is a task of its own.
- The checklist's other edge cases.

## Done when

- [x] The README, the plan, the checklist and `CONTEXT.md` no longer say that nothing ran for real, and claim nothing
  that was not seen or reported.
- [x] `pnpm check` passes.
- [x] CI passes on the branch, and the commit is on `main`.

## Notes for the hand-off

- **Checked by the main session on the live server:** the page and its files load; a wrong admin key and a wrong link
  token get 401; the songs downloaded through a link have the right SHA-256; a range request works; a revoked link gets
  `link_revoked`; the owner's link has two songs recorded as saved.
- **Reviews.** `ll-scope-reviewer`: 2 findings, fixed. Codex: 6 findings, 5 fixed (the README's table was out of date,
  and some sentences said more than was reported). The sixth asked to remove the live-server checks above for lack of
  evidence; they were run, so they stay. The fixes were not reviewed again. `ll-contract-guard`: not run,
  `packages/contracts` is untouched.
- **ll-reflect:** nothing new.
