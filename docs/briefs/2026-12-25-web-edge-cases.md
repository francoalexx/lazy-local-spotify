# 2026-12-25-web-edge-cases: the plan's six edge cases, checked one by one, and the gaps on the page closed

**Surface:** web (`apps/web`), docs (`docs/device-tests/`). Role: `ll-web-builder` for the page; the main session
writes the phone checklist.

**Risk:** low. Texts, one timer and two hints. No new request, no contract change.

## What is there already (read in the code and the tests on 2026-12-25)

| Edge case | Covered | Missing |
|---|---|---|
| Duplicate filenames | CLI numbers names that collide, without regard to case, and a track keeps its name (`names.test.ts`); the contract refuses a manifest with a collision; the same MP3 twice is one track | A song sent again, or converted again, has the name of the file that is on the phone. iOS then asks "replace, keep both or cancel" (Phase 0, test 4), and the page says nothing about it |
| Interrupted downloads | Three tries with a growing wait, a SHA-256 check, one bad track does not block the rest, a button to try again (`page.test.ts` → downloads that fail). CLI and Worker: a manifest is written last, a broken upload leaves no part file | A download that stalls without an error is waited for without end. No test cuts a download half-way |
| Low storage | One batch at a time is in memory | The page never says how big a batch is. A share that fails says "tap again" and nothing about space |
| Cancelled share | "Not saved yet", the files are kept, a second tap works, nothing is recorded (`page.test.ts` → saving) | Nothing |
| Revoked or expired link | Own screens, before and during downloads and while recording (`page.test.ts`); the Worker's rules and their order (`routes.ts`); `lazylocal links` shows the state | Nothing |
| In-app browser | `canShare` missing or false: "Open this link in Safari", nothing is downloaded | One that says yes and then refuses every share shows "tap again" for ever |

## In scope

- **Stalled download:** a try that receives nothing for 30 seconds is ended and counts as a dropped connection, so the
  tries, the waits and the button that exist take over. The time starts again with every part that arrives: a slow
  download is never cut off. It also covers a server that never answers.
- **Tests** for a stall before the first byte and in the middle, and for a connection that is cut half-way.
- **Size:** the line that says songs are downloading or ready also says how big the batch is, in MB (1 MB = 1,000,000
  bytes), for example "5 songs ready to save (42 MB)."
- **A share that failed** (not cancelled): the text keeps "Your songs are still here: tap again" and adds to check for
  free space on the iPhone. If it fails twice in a row, it also says to open the link in Safari.
- **Same name:** one hint near **Send again**: if the iPhone says that a file is already there, choose Replace for the
  same song and Keep Both for a different one.
- Texts stay short and plain, like the ones that are there. The accessibility and large-text tests still pass.

## Out of scope

- Resuming a download from the middle, a zip fallback, keeping the screen awake, new screens.
- `apps/cli`, `apps/worker`, `packages/contracts`: no gap was found there that a test can show. The one change in
  `apps/cli` is the page's text in the end-to-end test, made by the main session.
- A limit of the page's own on the first request, for the song list. A reload solves it, and nothing is lost.

## Done when

- [x] Each item under "In scope" has a test that fails without it.
- [x] No timer is left running after a download ends or the link dies.
- [x] `docs/device-tests/` has a checklist for what only a phone can show, starting from the eleven checks in
      `2026-12-25-web-page`.
- [ ] `pnpm check` passes.
- [ ] CI passes on the branch, and the change is on `main`.

## Notes for the hand-off
