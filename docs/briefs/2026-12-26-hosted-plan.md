# 2026-12-26-hosted-plan: a plan for a hosted version with artist uploads and private libraries

**Surface:** docs

**Risk:** none. No code, contract or deploy change.

## In scope

- `docs/hosted-plan.md`: the design, costs, limits and phases, with the owner's answers of 2026-12-26.
- `docs/briefs/2026-12-26-clean-titles.md`: the brief for the first phase, H0.
- `docs/plan.md`: one paragraph that points to the new plan.
- `AGENTS.md` (Map) and `CONTEXT.md` (routing): one line each, so that agents find it.

## Out of scope

- Building any of it.
- Changing the design of the self-hosted version.

## Done when

- [x] The owner accepted the direction: uploaders build the public catalogue, private libraries stay private
- [x] What is not settled is listed under "Open" in the plan
- [x] No name, machine path or personal address in the diff
- [x] `pnpm check` passes
- [x] CI passed on the branch, and the task is on `main`

## Notes for the hand-off

- `ll-scope-reviewer` on 5986ce2: nothing out of scope, six unclear places in the plan, all fixed.
- Cross-provider review by Codex on 5986ce2: ten findings, all fixed. The important ones: a takedown also has to stop
  the uploader's own access, terms and a way to act on notices come before the first real upload (H1), and the
  clean-titles task must look for the old track before it cleans a title.
- The fixes for both reviews were not reviewed again.
- `pnpm check` was run as its parts, side by side where they do not share files. CI runs it as it is.
- `ll-reflect`: one proposal, in the hand-off message. Not applied.
