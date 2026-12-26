# 2026-12-25-phase4-decisions: write down what the owner decided at the end of Phase 4

**Surface:** docs (`docs/plan.md`, `docs/known-issues.md`, `README.md`).

**Risk:** none. No code changes. The plan gets a sentence about what the Worker already does and its tests already
check.

## In scope

- `docs/plan.md` → API: the links routes answer `404 bad_request` for a pack with no manifest. The owner decided to add
  this to the plan and to keep the behaviour.
- The two points under "Left on purpose" (brief `2026-12-25-integration`) that `lazylocal setup` touches: the config
  file's mode on Windows, and two commands that change that file at the same moment. The owner left the choice to the
  main session. Choice: no code change, and the README says both to the sender.
- `docs/known-issues.md`: the most important of the open `ll-reflect` proposals, four of eight. The owner left the
  choice to the main session.

## Out of scope

- Any code, the contracts, a lock for the config file and Windows file permissions.
- The other four proposals. The code already deals with three of them and says why in a comment or in the brief
  `2026-12-25-cli-setup` ("R2 is not enabled" hidden during a deploy, Node's own `--env-file`, `windowsHide` and
  Ctrl+C). The fourth, a `#` comment behind a command, is fixed in the README.

## Done when

- [x] The plan's sentences match `apps/worker/src/api.ts` and `apps/worker/test/routes.ts`.
- [x] The README names both limits, and `docs/known-issues.md` has the four entries, each with a source.
- [x] `pnpm check` passes.
- [x] CI passes on the branch, and the commit is on `main`.

## Notes for the hand-off

- **Reviews.** `ll-scope-reviewer`: no findings. Codex: 2 findings, fixed (the README told the sender to run one command
  at a time, which its own local walkthrough does not do; Wrangler registers a subdomain only for a new Worker). Those
  two fixes were not reviewed again. `ll-contract-guard`: not run, `packages/contracts` is untouched.
- **ll-reflect:** nothing new.
