# 2026-12-27-apple-music: the same link also brings the songs to Apple Music, from a computer

**Surface:** web (`apps/web`, with its preview), plus the docs

**Risk:** low. The page behaves in a new way on a Mac or a Windows PC, where it was of no use before. On an iPhone it
only gets one more text. No token, request, contract, Worker or CLI change, and the page's security policy stays.

Why a computer: Apple documents adding your own files to Apple Music only on a Mac or a Windows PC, and no source with
proof shows a way on the iPhone itself (`docs/plan.md` → Platform facts, 8). The owner was told this on 2026-12-27 and
chose "Use their computer": the friend opens the link there, downloads all songs at once and adds them to Apple Music.

## In scope

- `apps/web`: on a Mac or a Windows PC, the page gets the new songs, checks them, and gives them as one ZIP file. Below
  the button it shows how to add them to Apple Music and get them on the iPhone, for that kind of computer.
- `apps/web`: what was downloaded is recorded as saved, as after the share sheet. "Download all again" offers
  everything once more, since a ZIP file gets lost as a whole.
- `apps/web`: on an iPhone, the guide and the end of the page say that Apple Music needs a computer.
- Tests, and the two computers in the preview.
- `docs/plan.md`, `README.md`, `AGENTS.md` (what it is), `docs/glass-look.md` (one row) and `docs/device-tests/`, where
  they describe this.

## Out of scope

- A choice of app per link or per pack, in the CLI or the contracts: the device decides.
- Another player app on the iPhone, a native app, a helper program on the recipient's computer.
- `docs/hosted-plan.md`. Updating the live server (`lazylocal setup`): the owner's OK, after this has landed.

## Done when

- [x] On both computers: one ZIP with every new song, right names and bytes, then "Nothing new" on the next visit
- [x] A program other than the page's own code opens the ZIP, names in other scripts included
- [x] It works under the page's real security policy, in a real browser on Windows
- [x] On an iPhone, and on an iPad that calls itself a Mac, the Spotify flow is as it was
- [x] Accessibility tests pass on the new screens; nothing scrolls sideways with very large text
- [x] The docs say the same as the page, and name what nobody has tried yet
- [x] `pnpm check` passes
- [x] CI passed on the branch, and the task is on `main`

## Notes for the hand-off

- `ll-scope-reviewer`: four findings, all fixed (one ZIP or more, iTunes Match, a claim nobody has tried, this brief's
  list of files).
- Cross-provider review by Codex: three blocking findings, all fixed. The saved list went out in one request, which
  browsers refuse above 64 KiB; the ZIP was made after the click, which Safari can refuse; and nothing warned that
  "erase and sync" replaces the music on the iPhone. Its gaps in the tests and one wording were fixed too.
- Codex checked those fixes and found four more points. Fixed: a ZIP that could not be made is now made again by its own
  button, and the download gets a click of its own; the ZIP gets an address only at that click, so an unused one takes
  up no memory, and it keeps it for ten minutes. The test with a long list now compares every hash. It stays at 503
  songs, as 1,000 are slow to test: that shows the parts of 500, which are far below the browser's limit.
- Not taken over from that review, on purpose:
  - Asking "did the file arrive?" before recording it. The share sheet has the same limit, and **Download all again**
    brings everything back; step 1 on the page now points to it.
  - ZIP checks for one song above 4 GB or 65,536 songs in 1 GB, and names that Windows reserves (an artist "CON.").
    The names come from the CLI, whose rules are the plan's.
  - A switch to the other computer's steps, for a browser that hides which computer it is on.
- Tried in Edge on Windows against `lazylocal serve`, with the page's real security policy: the ZIP came down, Python's
  `zipfile` and Windows Explorer opened it, and the Japanese and accented names and tags were right.
- Not tried: Apple Music itself, a real Mac, Safari, Firefox, the page on an iPhone. Tests 34 to 39 of
  `docs/device-tests/page-checklist.md`.
- `ll-reflect`: two proposals for `docs/known-issues.md`, applied with the owner's OK after the landing. In the same
  change, the owner's answer to test 33: an iPhone does not offer Music for an MP3, so the computer is needed.
- Codex reviewed that change too: nothing blocking, two wordings, both fixed and not reviewed again.
