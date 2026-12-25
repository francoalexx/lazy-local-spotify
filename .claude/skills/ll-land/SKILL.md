---
name: ll-land
description: Lands a finished Lazy Local task on main. Run when a task is finished and ready to land. Checks the reviews, runs ll-reflect before the merge, checks the Markdown width, then follows the landing steps in AGENTS.md, with CI on the exact commit that lands. A git push and nothing more; it never deploys.
argument-hint: "[slug]"
---
Land this session's task (`$ARGUMENTS`, or the current branch's slug) on `main`.

This file holds the order and the judgment; the commands are in `AGENTS.md`. Use its end-of-task steps under "Running
under T3 Code" → Worktree thread when this checkout is a T3 worktree thread, and those under "Git workflow (light)"
otherwise. If this file and `AGENTS.md` ever disagree, `AGENTS.md` wins: follow it, and say so in the hand-off.

1. **Refuse to start** if `git status` is not clean, or if the brief's "Done when" has an unticked box that is not
   about CI or about the landing itself. Say which, and stop.
2. **Reviews.** `ll-scope-reviewer` and the cross-provider review ran on the final diff, or each is named "not run"
   with the reason. A change made after the last review is reviewed again, or listed in the brief's hand-off notes
   as "not reviewed again". That includes what steps 3 to 5 change.
3. **Reflect.** Run `ll-reflect` now, not after the push: its approved proposals are applied and committed on the
   task branch, before the merge.
4. **Markdown width.** Biome does not check Markdown. Read every line the diff adds to a `.md` file and wrap any that
   is over 120 characters. Only a line that cannot be wrapped may stay: a table row or a frontmatter line.
5. **Last commit.** Go through items 1 to 6 of "Before you say you're done". Then write the brief's hand-off notes
   and tick its boxes about CI and the landing, in one commit. Those ticks are true only if this exact commit passes
   CI and lands, so no commit follows it except the merge in step 6.
6. **Land.** Follow the end-of-task steps of your variant, in order. In a worktree thread: fetch, merge
   `origin/main`, install, `pnpm check`, commit, push the branch, CI on the branch, then the push to `main`.
   - CI counts only for the exact commit that will land: compare the run's commit with `git rev-parse HEAD`, and
     wait until the run has ended. A new commit means a new run. The plain variant has no run before its push: say so.
   - Never force. Rejected as not a fast-forward: start again from the fetch. Any other rejection: stop and report.
   - A check or a run that fails: stop, fix it on the task branch, and start again at step 2.
7. **After the push.** Confirm that CI on `main` passed for that commit, finish with a clean `git status`, and end
   with the hand-off list from "Before you say you're done" item 8.

Report each step's real result, with the output that shows it. A failed or skipped step is named as such.

Landing is a git push, nothing more. Never deploy, never log in to Cloudflare, and never run `wrangler deploy`,
`wrangler secret`, `wrangler r2` or `lazylocal setup` while landing.
