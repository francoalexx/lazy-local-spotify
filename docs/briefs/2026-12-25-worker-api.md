# 2026-12-25-worker-api: every API route, on R2 and on a local folder

**Surface:** worker (`apps/worker`), plan Phase 2. Role: `ll-worker-builder`.

**Risk:** auth-or-token. It checks the admin key and the link tokens, and creates the tokens. Local only: no deploy.

## In scope

- Every route under "API" in the plan except `GET /p/:packId`, with the request, response and error schemas and the
  key helpers from `@lazylocal/contracts`.
- A small storage interface with two backends: the R2 binding, and a local folder in Node.
- One handler built from its parts (storage, admin key, clock), using web-standard APIs only, so that Integration can
  run it in Node. The Worker's entry point is a thin wrapper around it.
- `wrangler.jsonc`: the R2 binding and the admin key as a required secret, with no account, bucket or domain named.
  An `example.dev.vars` if it is useful.

## Out of scope

- `GET /p/:packId`, static assets, `lazylocal serve`, any CLI or page code (Integration). CORS: the page is served
  from the same origin.
- Anything outside `apps/worker/` except `pnpm-lock.yaml`. Any Cloudflare login, deploy or remote resource.

## Choices the plan leaves open (follow these; report it if one does not work)

- **Status codes:** `invalid_token` 401 (also a wrong or missing admin key), `link_revoked` and `link_expired` 403,
  `not_in_pack` 404, `bad_request` 400. `bad_request` also goes with 404 for an unknown route or link id and 416 for
  a Range that cannot be met. No contract code fits a server fault: answer 500 in plain text, with no detail.
- **Fails closed:** with no admin key set, every admin route is 401. The admin key is compared in constant time.
  Revoked wins over expired.
- **Links need a pack:** the admin link routes answer 404 `bad_request` until the pack has a manifest. Revoking twice
  is a 204 and keeps the first time. The share link's origin is the request's own origin.
- **Manifest `PUT`:** the body's `packId` must equal the path's. Answers 204. The Worker does not check that the blobs
  exist: the CLI uploads them first.
- **Blob `PUT`:** streamed, never held in memory whole. A mismatch stores nothing. 204, also when already stored.
- **Track `GET`:** only hashes in this pack's manifest, else `not_in_pack`. One range per request; 206, 416 and
  `Accept-Ranges` as the HTTP standard says.
- **Saved `POST`:** if any hash is not in the current manifest, answer `not_in_pack` and record nothing (the page
  reloads and posts what is left). A hash that is already saved keeps its first time.
- **No lost updates:** `links.json` and the saved ledger are read, changed and written back, so write only if the
  object has not changed since the read, and retry.
- **The local folder** holds only the plan's keys (the CLI writes the same layout), with no sidecar files. Writes go
  to a temporary file, then a rename.
- Responses that depend on a token are not stored by shared caches. Tokens and the admin key never reach a log, an
  error or a URL, except the one share link in the create answer.

## Done when

- [x] One route test suite runs against both backends: R2 inside the Workers runtime, the local folder in Node.
- [x] Tests cover auth (missing, wrong, another pack's token, an admin key on a recipient route and the other way
      round), unknown pack = wrong token, revoke, expiry (exact boundary included), a hash mismatch, Range (first
      bytes, middle, open end, suffix, not satisfiable, malformed), saved, and two writes at once.
- [x] Every JSON response in the tests parses with its contract schema.
- [x] The report says what the current Cloudflare docs say about R2's `sha256` check on `put`, with the source, and a
      test proves it locally. If it does not hold: stop on that point.
- [x] `pnpm check` passes

## Notes for the hand-off

Built by Codex. Reviews: `ll-scope-reviewer` clean; `ll-contract-guard` clean; cross-provider review by Claude, 6
findings, all fixed: R2's limit of one write per second per key, retries without a wait, `rename` on Windows while a
file is read, an upload of unknown length (now 411), server faults that left no log line, admin keys with a space or
comma. The main session also replaced a lock file that a crash would have left behind. Codex reviewed those fixes: 3
findings, 2 fixed (one write queue per folder, however its path is written; a damaged manifest can be replaced), 1 not:

- **Not fixed:** uploading the same new blob twice within a second can answer 500 on R2 (its limit per key). Nothing is
  lost, and an upload cannot be replayed once it is read, so the CLI's upload should retry a 5xx.

- **Added after the first landing:** `GET /admin/packs/:packId/manifest`, which `2026-12-25-plan-contract-gaps` put in
  the plan while this package was being reviewed. Codex reviewed it: the route is clean, and 2 findings on the write
  queue were left. It does not see that two spellings in capitals are one Windows folder (`lazylocal serve` opens its
  folder once), and its test proves nothing when the temporary folder is on another drive (CI covers it).
- **For the CLI's upload (Integration):** send a `Content-Length`. A stream passed to `fetch` has none;
  `fs.openAsBlob()` does.
- **For the README (Phase 4):** Cloudflare's Free and Pro plans refuse a request body over 100 MB (about 41 minutes
  at 320 kbps).
- **R2's `sha256` check holds:** the Workers API reference documents it, and `test/r2.test.ts` proves it on local R2.
  Not run against a real bucket.
