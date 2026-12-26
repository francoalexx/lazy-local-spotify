# 2026-12-25-cli-user-agent: requests from `lazylocal` say which program they come from

**Surface:** cli (`apps/cli`), by the main session with `ll-cli-builder`'s file as the checklist.

**Risk:** low. One header on the sender's requests to its own server.

Found while the README was checked. Cloudflare runs its Browser Integrity Check on every request to a `workers.dev`
address, and it cannot be switched off there. It refuses some programs by the default name they send (error 1010, a 403
before the Worker runs). Its documents say to send a descriptive `User-Agent`. `lazylocal` sent Node's default, `node`.
Whether that one is refused was not found in the documents and not tried.

## In scope

- `User-Agent: lazylocal` on every request in `apps/cli/src/remote.ts`, and a test.

## Out of scope

- The page: a browser sends its own. A version number in the name: the package has none that means something yet.

## Done when

- [ ] A test shows the header on each kind of request, and fails without the change.
- [ ] `pnpm check` passes.
- [ ] CI passes on the branch, and the change is on `main`.

## Notes for the hand-off
