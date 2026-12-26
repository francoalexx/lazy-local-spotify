# 2026-12-25-cli-user-agent: requests from `lazylocal` say which program they come from

**Surface:** cli (`apps/cli`), by the main session with `ll-cli-builder`'s file as the checklist.

**Risk:** low. One header on the sender's requests to its own server.

Found while the README was checked. Cloudflare runs its Browser Integrity Check on every request to a `workers.dev`
address, and it cannot be switched off there. It refuses some programs by the default name they send (error 1010, a 403
before the Worker runs). Its documents say to send a descriptive `User-Agent`. `lazylocal` sent Node's default, `node`.
Whether that one is refused was not found in the documents and not tried.

## In scope

- `User-Agent: lazylocal` on every request in `apps/cli/src/remote.ts`, and a test.
- In `README.md`: a table row, a sentence and three example commands, from the review of the README task's last
  corrections.

## Out of scope

- The page: a browser sends its own. A version number in the name: the package has none that means something yet.

## Done when

- [x] A test shows the header on each kind of request, and fails without the change.
- [x] `pnpm check` passes.
- [x] CI passes on the branch, and the change is on `main`.

## Notes for the hand-off

- **Reviews.** Codex reviewed this change and the last README corrections: 4 small findings, fixed, not reviewed again.
  `ll-scope-reviewer`: run on the final diff. `ll-contract-guard`: not run, `packages/contracts` is untouched.
- **Waits for a real deployment:** that Cloudflare lets `lazylocal` through.
- **ll-reflect:** nothing new.
