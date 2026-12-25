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

- [x] `lazylocal send` with a server uploads only what is missing, and a second send uploads nothing.
- [x] A lost cache does not convert or upload a track the server already has (plan → Lost cache).
- [x] `link`, `links` and `revoke` work against `lazylocal serve`, and a revoked link stops working in the page.
- [x] The Worker, started from its real Wrangler config, returns the page for `/p/:packId` and its files.
- [x] The end-to-end test passes: the shared files match the manifest, and the ledger holds their hashes.
- [x] The admin key is never printed, logged or put in a URL.
- [x] `pnpm check` passes, and CI passes on the branch.

## Left on purpose

- **Two commands changing the config file at the same moment.** Each one reads the file again and replaces it in one
  step, but nothing locks it across processes: the later one can undo the earlier one's entry, or fail with `EPERM`
  on Windows. One sender runs one command at a time.
- **The config file's mode on Windows.** It is written with mode `0600`, which Windows ignores. The default place is
  the user's own home folder, which other accounts cannot read by default. The file holds the admin key.
- **Links inside the built page's folder.** `lazylocal serve` reads the files of `apps/web/dist` as they are, also a
  file link that points elsewhere. The build puts none there, and only `/p/<id>` and `/assets/*` are served.
- **A manifest damaged on the server.** `lazylocal send` stops on it and says so. It does not replace it.
- **What the sender types is not hidden.** A share link given as an argument is refused, but `pnpm lazylocal` first
  repeats the command line it was given, as pnpm does for every script (`pnpm --silent` does not), and the shell
  keeps it in its history. A token typed alone, without the rest of its link, is taken as a label like any text.
- **Node older than 24.14, run without pnpm.** A plain-http server is refused with a message: only from 24.14 can
  the proxy be switched off. pnpm runs the locked 24.24.0, so the documented way is not affected.

## Notes for the hand-off

- **Reviews.** `ll-scope-reviewer`: 3 findings, fixed. `ll-contract-guard`: `packages/contracts` untouched and the
  three consumers agree; 2 findings (one fixed, one under "Left on purpose") and 4 smaller notes, fixed.
  Cross-provider review by Codex: 9 findings and 2 test gaps. Fixed: a share link given as an argument, the proxy,
  the hint after a failed link request, uploads that went on after a failure, a broken socket on a read fault,
  `/index.html` and other paths, both test gaps. Already fixed by then: the config error text. Listed above: the
  config lock and the Windows mode.
- **Codex re-check of those fixes:** 3 findings, fixed. The proxy was still used on Windows when its variable was
  written in another case; a share link in `--label` was stored and listed; a link answer that broke off after a
  200 gave no hint. The other fixes were confirmed.
- **Second Codex re-check:** those three confirmed. 2 more points: pnpm's echo of the command line and a token typed
  alone (both under "Left on purpose"), and a label such as `mix#t=30` was refused: the guard now matches the shape
  of a share link. That last change was not reviewed again.
- **Each new test fails without its fix:** checked by taking the fix out, one at a time, and putting it back.
- **The first two proxy fixes did not hold.** `http.setGlobalProxyFromEnv({})` leaves a proxy from the environment
  in place, also with only `no_proxy` in it: the setting counts only when it names a proxy. A copy of the
  environment plus `no_proxy: '*'` works, except on Windows when the variable is spelled `Http_Proxy`. What holds,
  for `fetch` and for `http`, with `127.0.0.1`, `localhost` and `[::1]`: a proxy address of its own that nothing
  listens on, plus `no_proxy: '*'`. Tried by hand on Node 24.24.0, and now a test with three environments.
- **Context7 lookups:** Workers static assets and `env.ASSETS.fetch`, the vitest pool and assets, wrangler's
  `createTestHarness`, Node streams, `http` and its proxy support, Playwright as a library.
- **For the owner, not decided here:** the config file now holds `server` and `adminKey`; the first send to a server
  makes a link; the links routes answer 404 for a pack with no manifest, which the plan's API table does not list.
- **Not done:** no deploy, no Cloudflare login, nothing on a real iPhone.
