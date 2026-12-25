# 2026-12-25-plan-layout: bring the plan's layout up to date and record what must be settled before Phase 4

**Surface:** docs (`docs/plan.md`, `docs/known-issues.md`, `CONTEXT.md`)

**Risk:** none. Text only; no code, config or contract changes.

## In scope

- `docs/plan.md`: the layout block and the Monorepo row list the files and tools the Setup task added.
- `docs/plan.md`: a "Before Phase 4 starts" list under Phase 4 (the Cloudflare CLI question, and what to settle
  before the repo is published).
- `CONTEXT.md`: one gate line that points at that list.
- `docs/known-issues.md`: the three pitfalls the Setup task hit, each with its source.

## Out of scope

- Any change to the design, the decisions table, the data contracts or the phases themselves.
- Rewriting git history or changing the repository name: the list records them, the owner decides.
- Code, tooling config and role files.

## Done when

- [x] The layout block names every root tooling file and both scripts that exist in the repo.
- [x] Phase 4 has the "Before Phase 4 starts" list, and `CONTEXT.md` → Gates points at it.
- [x] `docs/known-issues.md` has three sourced entries and no invented ones.
- [x] `pnpm check` passes

## Notes for the hand-off

`ll-scope-reviewer`: run on this branch. Cross-provider review: not run (text-only change).
