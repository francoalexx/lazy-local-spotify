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
- `docs/known-issues.md`: one entry, proposed by `ll-reflect` and approved by the owner.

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
- [x] `ll-scope-reviewer` and a cross-provider review have run, and their findings are fixed or listed.
- [x] CI passes on the branch for the commit that lands.
- [x] The task is on `main`, landed with `ll-land`.

## Notes for the hand-off

- **Reviews, first round** (on the first commit). `ll-scope-reviewer`: 3 findings. Cross-provider review by Codex:
  7 findings. Taken up:
  - Code in a line of text (three backticks, a word, three backticks) opened a code block and switched the check off
    for the rest of the file (both). Such a line is no longer a fence, and a block that is never closed is reported.
  - Fences in a quote or right after a list marker were misread (Codex). Both are read now.
  - The test for "run directly" could fail through a symlink or other path casing, and the script then did nothing
    and exited 0 (Codex). The script now always runs and exports nothing; the test table runs the real command.
  - The file list from git and the copied skill had no test (both). They have now.
  - Without git, or in a downloaded archive, the script stopped with an error, and the README does not ask for git
    (Codex). It now says that it skipped and exits 0; with `CI` set that is an error.
  - The worktree variant could be read as not pushing to `main`, and as losing the rejection and lock-file rules
    (`ll-scope-reviewer`). It now says which sentence of end step 4 it leaves out.
  - The part-way stop did not say what to do when the check fails (`ll-scope-reviewer`). It does now.
- **Kept as designed, and written in the script's header.** A table row is a line that starts with a pipe, so a row
  without its outer pipes is checked. Frontmatter is a first-line `---` up to the next `---`. Any indentation
  before a fence is accepted, because a fence in a nested list is indented by four or more.
- **Not taken:** `AGENTS.md` → Commands names the three kinds of line that may be wider, and not the one copied
  file that is left out. The script's header names it.
- **Reviews, second round** (on the second commit). Codex checked the fixes again: 3 findings, all taken up. A quoted
  block now ends where the quote ends, and a block in a list item where the item ends; the test that runs the check
  on the repo skips where git cannot list the files, so `pnpm check` still passes in a downloaded archive; and that
  test wants at least one file.
- **Not reviewed again:** those three fixes, and two the main session added while making them: a closing fence
  counts only at the block's own quote depth, and a stray carriage return in a line no longer stops the script.
  `ll-scope-reviewer` ran on the first commit only. The entry in `docs/known-issues.md` was not reviewed either.
- **`ll-reflect`** ran in step 3 of `ll-land`, before the merge. Applied: the entry in `docs/known-issues.md` about
  a child process that keeps its parent's `PATH` on Windows. The first version of the test for "no git" passed for
  that reason without testing anything. Nothing was left unapplied.
- **A box ticked too early.** "The test table covers the limit and each exception" was ticked on the first commit,
  before the copied skill had a test. Both reviewers named it, and the test was added.
- **For the owner.** `gh workflow run` in end step 4 needs the GitHub CLI, signed in. That was already so for a
  worktree thread, and now holds for every landing.
- Context7 was not used: the script needs only Node's built-in modules and `git ls-files`.
