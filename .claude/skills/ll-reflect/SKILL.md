---
name: ll-reflect
description: End-of-task reflection for Lazy Local. Run at the end of every task, and when stopping part-way. Lists what went wrong, took long or surprised us, and proposes the smallest doc edit for each; applies only the edits the person approves, on the task branch.
argument-hint: "[slug]"
---
Reflect on this session's task (`$ARGUMENTS`, or the current branch's slug).

1. **List** what went wrong, took long or surprised us. Use real events only: a failed command, a wrong guess you
   had to undo, a fact you had to look up twice, a helper's report the main session had to correct. One line each.
   If nothing qualifies, say so and stop.
2. **Propose** for each item the smallest edit that would have prevented it, in the first place that fits:
   - `docs/known-issues.md`: a new entry (symptom → cause → fix → source). Give a source, or drop it. Search the file
     first, then `git fetch origin` and `git grep -i <word> origin/main -- docs/known-issues.md` in case another
     task added it since this branch started. If it is there, extend that entry instead of adding a second one.
   - `AGENTS.md` or `CONTEXT.md`: one line, and only if it is a rule or a route.
   - An `ll-` role file (`.claude/agents/`) or skill (`.claude/skills/`), if a helper got it wrong.
   - `docs/plan.md` → "Not verified yet", if a platform fact turned out different from what the plan assumes. Propose
     the line only: a change to the design is the owner's call.

   Show each as `file: + line` (or `- old / + new`). Prefer one line to a paragraph, and nothing to a duplicate.
3. **Ask** which to apply (numbers). Apply only those, on this task's branch, before the merge into `main`.
   Unapproved proposals go in the hand-off message under "Not applied".
4. **Repeated work:** if `git log` shows the same kind of task done the same way three or more times, propose a new
   `ll-` skill (name + one line). Don't create it.

Never edit the `AGENTS.md` non-negotiables, the git workflow or the Decisions table in `docs/plan.md` unless the
person explicitly asks for that edit. Never deploy or touch a cloud resource while reflecting.
