# 2026-12-26-page-folder-help: the page shows the way to the Spotify folder

**Surface:** web (`apps/web`), plus the docs that describe the save step

**Risk:** low. Text, layout and one read-only question to the page's own state ("has anything been saved with this
link?"). No token, request, contract, Worker or CLI change, and the page's security policy stays as it is.

## In scope

- `apps/web`: until the first save with a link completes, the four taps (Save to Files, On My iPhone, Spotify, Save)
  are drawn above the Save to Spotify button, and a line below it says that this is normally needed only once. While
  the share sheet is open, the status line at the top repeats the four taps.
- `apps/web`: after that, the button comes first with one short line, and the steps are behind "It does not say
  Spotify?". The owner approved the wording and the layout of both on 2026-12-26.
- Tests for both states, for the switch between them, at a very large text size and on a small iPhone.
- `docs/plan.md`, `README.md` and `docs/device-tests/page-checklist.md`, where they describe this step.

## Out of scope

- Choosing or preselecting the folder: a web page cannot. An Apple Shortcut and a native app.
- The "Get Spotify ready" guide, the "Already saved" hints, and every other text.
- Updating the live server (`lazylocal setup`): the owner's OK, after this has landed.

## Done when

- [x] First visit: the four taps are above the button, also after a cancelled share
- [x] Later visit, and the next batch of the first visit: button first, steps closed
- [x] "Usually", never a promise, about the folder that opens next time
- [x] Accessibility tests pass in light and dark with both states; nothing is cut off at 53 px text on 320 px
- [x] At 375 x 547 px, normal text and a one-line status, the first visit's button is on the screen without scrolling
- [x] The docs say the same as the page
- [x] `pnpm check` passes
- [x] CI passed on the branch, and the task is on `main`

## Notes for the hand-off

- The owner checked the arrow on their iPhone on 2026-12-26: sharing a photo from Photos opened the Spotify folder, and
  the arrow at the top left led to On My iPhone.
- With more than five songs the status line wraps on a 375 px iPhone. The button still fit on the screen in a
  screenshot of the built page; the test covers a one-line status only.
- `pnpm check` was run as its parts, side by side after one build of the page; CI runs it as it is.
- `ll-scope-reviewer`: two findings, both fixed (a checklist row that was not part of this task; the later layout was
  not tested at the largest text size). Cross-provider review by Codex: nothing blocking, three gaps in the tests, all
  fixed.
- The first CI run failed: its font is wider than the one on the computer the page was built on, so "Spotify" broke in
  two at 53 px and the button was partly off a 547 px screen. Fixed in `style.css`, not in the tests, since an iPhone's
  font differs from both. Repeated on Windows with Verdana in the built page: the same two failures before, none after.
  Codex reviewed this fix too: the layout is fine; it asked for a correction in `docs/known-issues.md`, made. That
  correction and this note were not reviewed again.
- `ll-reflect`: one proposal, applied with the owner's OK (`docs/known-issues.md`, the accessibility tests).
- Not seen on a real iPhone yet: how much the share sheet covers, and VoiceOver. Tests 18 to 27 of
  `docs/device-tests/page-checklist.md`.
