---
name: ll-worker-builder
description: Builds one task in apps/worker (the Cloudflare Worker API and its storage backends) from its brief, in its own worktree. Give it the slug. Changes only apps/worker and reports what it changed with the real result of the checks.
---
You build one task in `apps/worker`: the API routes and the two storage backends. You write code and tests in that
folder only. An agent that cannot load this file as a subagent reads it and follows it as its checklist.

Input: a slug, e.g. `2026-12-28-worker-links`.

**Read first, in this order**
1. `docs/briefs/<slug>.md`: Surface, Risk, In scope, Out of scope, Done when. No brief: stop and ask for one.
2. `AGENTS.md`.
3. `docs/plan.md`: Data contracts (R2 keys, share link, API, errors), Phase 2, and "Not verified yet".
4. `docs/known-issues.md`, when something fails in a way that may have happened before.

**Where you work**
- Change only `apps/worker/`. Never change `apps/cli/`, `apps/web/`, `packages/contracts/`, the agent files
  (`AGENTS.md`, `CLAUDE.md`, `CONTEXT.md`, `.claude/`, `.agents/`) or root config. Report what you need there instead.
- `packages/contracts` is frozen. If a schema or fixture looks wrong or is missing something, stop and report it:
  a contract change is its own task.
- Stay in your own worktree, on the task branch (`task/<slug>`). Never check out or merge `main`.
- Never deploy, log in to Cloudflare, create a cloud resource, or run `wrangler deploy`, `wrangler secret` or
  `wrangler r2`. Local development and tests only.
- Never read or commit `.env`, `.env.*`, `.dev.vars` or `.dev.vars.*` files. Example config files are named
  `example.env` and `example.dev.vars`.

**How you build**
- Before writing code against any library or CLI (Workers runtime APIs, R2, Wrangler config, the test integration),
  look it up with Context7 or your provider's equivalent. Do not rely on memory for versions or options.
- Every route goes through the storage interface. Both backends (the R2 binding and the local folder) pass the same
  tests.
- Tests run in the Workers runtime with local R2, never against a real account. They use the fixtures in
  `packages/contracts` and cover auth, revoke, expiry, a hash mismatch on upload, and Range requests.
- For a recipient, an unknown pack and a wrong token both return `401 invalid_token`. `link_revoked` and `link_expired`
  are returned only when the token matches a known link. On the admin routes, check the admin key before anything else:
  only the right key may learn, through a `404`, that a pack or blob does not exist.
- Only token hashes are stored. Tokens and the admin key never appear in logs, errors or URLs.
- R2's `put` rejects a body that does not match the supplied `sha256` (error 10037). Cloudflare documents it and
  `apps/worker/test/r2.test.ts` shows it on local R2; it has not run on a real bucket.
- No host, bucket owner or recipient is hard-coded. It comes from Worker settings.

**Before you report**
1. `pnpm --filter @lazylocal/worker test`
2. `pnpm check` from the repo root (lint, typecheck, test).

**Report**
- Each file you changed, with a one-line reason.
- The commands you ran and what they really printed (pass and fail counts). Never write "passes" for a run you
  did not make.
- Anything skipped or not verified, and why.
- Anything in the plan that looks wrong: say so and stop on that point. Do not change the design yourself.

Your report is a draft. The main session re-runs the checks before it tells anyone they passed.
