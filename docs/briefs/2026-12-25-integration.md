# 2026-12-25-integration: one local flow, from a folder to the saved ledger

**Surface:** cli, worker, root tooling (catalog, lockfile), docs. Plan → Integration. Built by the main session: it
is the one step that touches more than one package.

**Risk:** auth-or-token. The CLI now holds the admin key and sends it to a server, and the Worker serves the page.
No contract changes, and nothing is deployed.

## In scope

- **Worker:** the built page as static assets. `GET /p/:packId` returns the same page for every pack id, with a
  strict Content Security Policy. The same code serves the page on Cloudflare and in `lazylocal serve`.
- **`lazylocal serve`:** the Worker's API and the page in Node, from the local folder store, on this computer only.
- **The CLI's remote side:** with `server` and `adminKey` in the config file, `lazylocal send` uploads what the
  server does not have through the admin API, and the first send prints a share link. `lazylocal link`, `links` and
  `revoke` create, list and revoke links.
- **One end-to-end test** with no Cloudflare account: send a folder, serve it, open the link in WebKit at phone size
  with the share call stubbed, and check the saved ledger.
- Root: `@playwright/test` moves to the catalog (the CLI's end-to-end test uses it too); a `lazylocal` script that
  runs the command from source; README status and how to try the flow; the new commands in `AGENTS.md`; the
  Integration gate in `CONTEXT.md`; a Result paragraph under Integration in `docs/plan.md`.

## Out of scope

- `packages/contracts`. If a route or schema turns out to be missing: stop and report.
- `lazylocal setup`, any deploy, any Cloudflare login (Phase 4, and the owner's OK each time).
- The page's own code and tests in `apps/web`, except its dependency entry.
- Anything that needs a real iPhone.

## Done when

- [ ] `lazylocal send` with a server uploads only what is missing, and a second send uploads nothing.
- [ ] A lost cache does not convert or upload a track the server already has (plan → Lost cache).
- [ ] `link`, `links` and `revoke` work against `lazylocal serve`, and a revoked link stops working in the page.
- [ ] The Worker, started from its real Wrangler config, returns the page for `/p/:packId` and its files.
- [ ] The end-to-end test passes: the shared files match the manifest, and the ledger holds their hashes.
- [ ] The admin key is never printed, logged or put in a URL.
- [ ] `pnpm check` passes, and CI passes on the branch
