# 2026-12-25-swarm-prep: make the repo ready for one thread per wave

**Surface:** docs and agent files (`docs/plan.md`, `AGENTS.md`, `CONTEXT.md`, two role files, the `ll-reflect` skill)

**Risk:** low. Text only. It changes one workflow rule (how a worktree thread lands its work) and records two
decisions the owner made on 2026-12-25: `lazylocal serve` leaves Phase 1, and the builders may start before Phase 0
is finished.

## In scope

- `docs/plan.md`: Phase 1 without `lazylocal serve`; a new Integration step between Phase 3 and Phase 4 that holds
  `serve`, the page as the Worker's static assets, the CLI's upload and link commands, and the end-to-end run.
- `AGENTS.md` → Running under T3 Code: how a worktree thread starts from and lands on `main` without checking it out.
- `AGENTS.md` → Git workflow, step 4: the main checkout pulls before it merges, since worktree threads now push to
  `main`. `ll-reflect`: reads `origin/main` for the same reason.
- `ll-scope-reviewer` and `ll-contract-guard`: accept a base ref, so a worktree thread can pass `origin/main`.
- `CONTEXT.md` → Gates: the Phase 0 gate as decided, and the Integration gate.

## Out of scope

- Any code, contract, tooling config or guard change.
- The design of the Integration step beyond the plan's existing sentences.

## Done when

- [x] Phase 1 in the plan no longer includes `lazylocal serve`, and Integration lists it.
- [x] `AGENTS.md` says how a worktree thread lands its work without a forced push.
- [x] Both read-only roles that diff against `main` accept another base.
- [x] `pnpm check` passes

## Notes for the hand-off

`ll-scope-reviewer`: run on this branch, 5 findings, all fixed. Cross-provider review: run by Codex, 5 findings, 4 fixed
(the fifth is the author details already listed in the plan).
