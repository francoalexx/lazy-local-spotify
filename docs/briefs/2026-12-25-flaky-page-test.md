# 2026-12-25-flaky-page-test: the "three downloads at once" check no longer depends on timing

**Surface:** web (`apps/web/test/page.test.ts`), one test

**Risk:** none. Test code only.

## In scope

- The test "first visit: the guide, then two batches, then nothing new". The stub holds each download for 30 ms, so on
  a busy machine the third request could come after the first had ended, and the test saw 2 instead of 3. It now holds
  the first downloads until three are waiting.
- The same test also read the saved posts too early: "All done" shows while the last post may still be on its way.

## Out of scope

- `apps/web/src/`, the other tests, the stub and the Playwright settings.

## Done when

- [x] With track requests delayed at random in the stub, the old test fails and the new one passes.
- [x] The new test fails when the page downloads 2 or 5 at once instead of 3.
- [x] `pnpm check` passes

## Notes for the hand-off

- Proof, with temporary edits that were put back: each track request delayed by 0 to 200 ms gave 12 failures out of 12
  for the old test and 12 passes out of 12 for the new one. With the page set to 2 or 5 downloads at once, the new test
  failed 4 out of 4 times each.
- `ll-scope-reviewer`: no findings. Cross-provider review by Codex: 2 findings, both fixed (count the songs the page
  shows as downloading; wait for the last post). Proof repeated with the posts delayed by 400 ms as well: the new test
  passed 12 of 12, the version before the review failed 4 of 4, and 2 or 5 downloads at once still fail. These two
  fixes were not reviewed again.
