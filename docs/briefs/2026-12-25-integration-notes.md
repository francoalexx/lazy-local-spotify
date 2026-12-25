# 2026-12-25-integration-notes: the known issues from Integration

**Surface:** docs (`docs/known-issues.md`)

**Risk:** none. Text only. The owner approved the four notes that `ll-reflect` proposed after Integration.

## In scope

- `docs/known-issues.md`: a new entry about switching off a proxy from the environment, a new entry about scripted
  edits after `pnpm format`, and the `EPERM` entry now also names the sender's config file.

## Out of scope

- Any code. The config file still has no lock across processes (brief `2026-12-25-integration` → Left on purpose).
- The proposed `ll-land` skill: not approved.

## Done when

- [x] The entries are in, each with a source.
- [x] `pnpm check` passes, and CI passes on the branch.

## Notes for the hand-off

- **One approved note is not applied, because it was wrong.** It said that the Worker's vitest pool does not give
  tests the static assets. Tried on 2026-12-25 (wrangler 4.177.0, vitest 5.1.2): in the pool, `env.ASSETS` is there
  and `env.ASSETS.fetch('/index.html')` answers 200 with the built page. `apps/worker/test/deployed.test.ts` stays
  useful for another reason: it starts the Worker from its real `wrangler.jsonc`, as a deploy would.
- **Where the scripted-edit entry comes from.** In the Integration task, three scripts that replaced exact text
  stopped half-way after `pnpm format` had rewrapped a call or a list: once in `apps/cli/src/remote.ts` and twice in
  `apps/cli/test/remote.test.ts`. Each time the files already changed stayed changed, and the rest was done by hand.
- **Reviews.** `ll-scope-reviewer`: 2 findings (this source, and the CI box ticked before CI ran) and one note (the
  `EPERM` heading), all three taken up: CI runs on the commit that lands, before it lands. Cross-provider review by
  Codex: 2 findings (the same source, and "nothing listens on" said more than the code checks), fixed. The fixes
  were not reviewed again.
