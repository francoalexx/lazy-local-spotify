---
name: ll-land
description: Lands a finished Lazy Local task on main. Run when a task is finished and ready to land. Checks the reviews, runs ll-reflect before the merge, checks the Markdown width, then follows the landing steps in AGENTS.md, with CI on the exact commit that lands. A git push and nothing more; it never deploys.
argument-hint: "[slug]"
---
Land this session's task (`$ARGUMENTS`, or the current branch's slug) on `main`.

This file holds the order and the judgment; the commands are in `AGENTS.md`: "Before you say you're done", and the
end-of-task steps under "Git workflow (light)". In a T3 worktree thread, "Running under T3 Code" → Worktree thread
replaces end step 4; anywhere else the plain step 4 applies. If this file and `AGENTS.md` ever disagree, `AGENTS.md`
wins: follow it, and say so in the hand-off.

1. **Refuse to start** if `git status` is not clean, or if a "Done when" box in the brief is unticked for anything
   but what only the landing can show: CI, or the task being on `main`. Say which, and stop.
2. **Reviews.** `ll-scope-reviewer` and the cross-provider review ran on the final diff, or each is named "not run"
   with the reason. Whatever changes after the last review, up to the commit that lands, is reviewed again or listed
   as "not reviewed again": in the brief's hand-off notes, or in the hand-off message if it came after step 5.
3. **Reflect.** Run `ll-reflect` now, not after the push: its approved proposals are applied on the task branch,
   before the merge.
4. **Brief.** Go through items 1 to 6 of "Before you say you're done". Write the brief's hand-off notes, then tick
   the boxes that step 1 let through. Those ticks are claims about this commit, true only once CI has passed on it
   and it is on `main`: if a check or a run fails, untick them before the fix. Where the plain step 4 applies, no
   run comes before the push: leave a box about CI unticked, and say so in the hand-off.
5. **Markdown width**, last before the commit. Biome does not check Markdown. Read every line the diff adds to a
   `.md` file, committed or not, and wrap any over 120 characters. Only a line that cannot be wrapped may stay: a
   table row or a frontmatter line. Commit. A later commit that changes Markdown gets the same check.
6. **Land.** Follow end step 4 of your variant, in order.
   - CI counts only when the run has ended and its commit is the one about to land. A commit made since (a merge,
     or what the install and the check left) needs a new run.
   - Never force. Rejected as not a fast-forward: another task landed first, so start step 6 again. Any other
     rejection: stop and report.
   - A check or a run that fails: stop, fix it on the task branch, and start again at step 2.
7. **After the push.** Confirm that CI on `main` passed for that commit, finish with a clean `git status`, and end
   with the hand-off list from "Before you say you're done" item 8.

Report each step's real result, with the output that shows it. A failed or skipped step is named as such.

Landing is a git push, nothing more. Never deploy, never log in to Cloudflare, and never run `wrangler deploy`,
`wrangler secret`, `wrangler r2` or `lazylocal setup` while landing.
