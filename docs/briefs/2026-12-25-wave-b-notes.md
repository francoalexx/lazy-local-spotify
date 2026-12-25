# 2026-12-25-wave-b-notes: the five notes from building the three packages

**Surface:** docs (`docs/known-issues.md`, `docs/plan.md`, `AGENTS.md`), one role file

**Risk:** none. Text only. The owner approved each of the five edits.

## In scope

- `docs/known-issues.md`: three entries (a cut-off FLAC, `EPERM` on rename, text squeezed to zero width).
- `AGENTS.md` → Running under T3 Code → Worktree thread: run CI on the branch before pushing to `main`.
- `docs/plan.md` → Not verified yet: the line about R2's checksum goes. Cloudflare documents the check (the Workers API
  reference for `put`, and error 10037 `BadDigest`), and `apps/worker/test/r2.test.ts` shows it on local R2. It has not
  run on a real bucket. `.claude/agents/ll-worker-builder.md` pointed to that line, so it now states the same fact.

## Out of scope

- Any code, and the other points about the plan that Wave B reported: those are the owner's to decide.

## Done when

- [x] The five edits are in, each known issue with a source.
- [x] `pnpm check` passes, and CI passes on the branch.

## Notes for the hand-off

- `ll-scope-reviewer`: one finding (the role file), fixed. Cross-provider review by Codex: five, all fixed.
- Checked by hand on 2026-12-25 with `-xerror` and a FLAC cut in half: ffmpeg 4.2.3 and 9.0 both stop with an error.
  The 6.1 result comes from CI (brief `2026-12-25-cli-local`).
