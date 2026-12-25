# 2026-12-25-land-followups: the three proposals from the `ll-land` task

**Surface:** tooling, docs (`scripts/`, `package.json`, `AGENTS.md`, `.claude/skills/ll-land/`)

**Risk:** low. It changes end step 4 of the git workflow in `AGENTS.md`, which the owner asked for on 2026-12-25, and
it adds a check to `pnpm lint` that can fail `pnpm check` and CI.

## In scope

- `scripts/check-md-width.mjs`, run by `pnpm lint`: no line of a Markdown file is over 120 characters, except a
  line that cannot be wrapped (a table row, a frontmatter line, a line in a fenced code block) and one copied skill
  that keeps its upstream wrapping. With a test table, run by `pnpm test` as the guard's is.
- `AGENTS.md` → Git workflow, end step 4: the plain variant brings `origin/main` into the task branch, checks, and
  runs CI on the branch for the commit that lands, before `main` moves. The worktree variant under "Running under
  T3 Code" then names only what differs.
- `AGENTS.md` → End of every task: one line that names `ll-land`.
- `AGENTS.md` → Map and Commands, and `.claude/skills/ll-land/SKILL.md`: what the two changes above make untrue.

## Out of scope

- Any code in `apps/` or `packages/`, `docs/plan.md`, and the non-negotiables.
- Rewrapping existing Markdown, unless the new check fails on it.
- The line in `CLAUDE.md` about skills loading in the running session: the owner did not approve it.
- A script that automates the landing.

## Done when

- [x] `pnpm lint` fails on a Markdown line of 121 characters and passes on the repo as it is.
- [x] The test table covers the limit and each exception.
- [x] Both variants of end step 4 run CI on the branch before the push to `main`, and the skill agrees with them.
- [x] `pnpm check` and `node scripts/sync-agent-skills.mjs --check` pass.
- [ ] `ll-scope-reviewer` and a cross-provider review have run, and their findings are fixed or listed.
- [ ] CI passes on the branch for the commit that lands.
- [ ] The task is on `main`, landed with `ll-land`.

## Notes for the hand-off

(Reviews and `ll-reflect`: written before and during the landing.)
