# 2026-12-25-flaky-page-test: the "three downloads at once" check no longer depends on timing

**Surface:** web (`apps/web/test/page.test.ts`), one test

**Risk:** none. Test code only.

## In scope

- The test "first visit: the guide, then two batches, then nothing new". The stub holds each download for 30 ms, so on
  a busy machine the third request could come after the first had ended, and the test saw 2 instead of 3. It now holds
  the first downloads until three are waiting.

## Out of scope

- `apps/web/src/`, the other tests, the stub and the Playwright settings.

## Done when

- [x] With track requests delayed at random in the stub, the old test fails and the new one passes.
- [x] The new test fails when the page downloads 2 or 5 at once instead of 3.
- [ ] `pnpm check` passes

## Notes for the hand-off

- Proof, with temporary edits that were put back: each track request delayed by 0 to 200 ms gave 12 failures out of 12
  for the old test and 12 passes out of 12 for the new one. With the page set to 2 or 5 downloads at once, the new test
  failed 4 out of 4 times each.
