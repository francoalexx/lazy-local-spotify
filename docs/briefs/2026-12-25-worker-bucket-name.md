# 2026-12-25-worker-bucket-name: the Worker's bucket gets a fixed name

**Surface:** worker (`apps/worker/wrangler.jsonc`), one setting. Done by the main session. It is the Worker half of
`lazylocal setup`; the command itself is `2026-12-25-cli-setup`.

**Risk:** deploy. It decides which bucket a deployment uses. Nothing is deployed in this task, and nobody has a
deployment of this Worker yet.

## Why

`lazylocal setup` must be safe to run again. Read in the source of the installed Wrangler (4.177.0,
`provision-bindings.ts`):

- A binding with no bucket name gets a bucket called `<worker name>-<binding name>`, so `lazylocal-bucket`. Wrangler
  makes it before it uploads the Worker, and later finds it only through the uploaded Worker's settings.
- So if the first upload fails after the bucket was made, the next deploy tries to create the same bucket and stops
  with "already exists". The same happens after the Worker is deleted and set up again.
- A binding with a name is matched with the Worker's settings, then looked up by that name, and the bucket is created
  only when it is not there.
- Neither case asks a question: the hidden option `--experimental-auto-create` is on by default.

## In scope

- `bucket_name` in `apps/worker/wrangler.jsonc`: `lazylocal-bucket`, the name Wrangler would have made up.

## Out of scope

- The setup command, the README, the plan's text (they come with `2026-12-25-cli-setup` and the README task).
- Two deployments in one Cloudflare account. They would need another Worker name as well.

## Done when

- [x] The binding names its bucket, and the Worker's tests still pass, with the real config file.
- [x] `pnpm check` passes.
- [x] CI passes on the branch, and the change is on `main`.

## Notes for the hand-off

- Known limit: if the account already has a bucket called `lazylocal-bucket` for something else, it is used. Lazy Local
  writes only under `blobs/` and `packs/`, and would overwrite an object there with the same key.
- Not tried on a real account.
- Reviews. `ll-scope-reviewer`: nothing to fix; it noted that the plan still speaks of a binding with no bucket name,
  which the README task updates. Cross-provider review by Codex: the change is right; two sentences of this brief were
  not exact, both corrected. The corrections were not reviewed again.
- `ll-contract-guard`: not run, `packages/contracts` is untouched.
- `ll-reflect`: nothing to report for this task.
