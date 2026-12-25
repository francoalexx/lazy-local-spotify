# 2026-12-25-phase0-cleanup: remove the test page and the wording that calls Phase 0 open

**Surface:** contracts (comments only), docs, one role file

**Risk:** contract file touched, comments only. Cloud: deletes one Worker, `lazylocal-phase0`, with the owner's OK.

## In scope

- Two comments in `packages/contracts/src/constants.ts`. No value, type, schema or fixture changes.
- The ffmpeg skill line in `.claude/agents/ll-cli-builder.md`.
- The main session deletes the deployed test page and the generated, gitignored test audio, and records it in
  `docs/device-tests/phase0/README.md` and `docs/device-tests/phase0-checklist.md`.

## Out of scope

- Any constant's value. Writing the ffmpeg skill. The Phase 0 page's source, which stays for a later test.

## Impact (`ecc-change-impact`)

1. **Code:** none. `SHARE_BATCH_SIZE` and the other constants keep their values and exports.
2. **Data:** none. `PIPELINE_VERSION` is unchanged, so nothing is re-encoded or uploaded again.
3. **Interfaces:** none.
4. **Tests:** the existing contract tests and the three consumers' tests, through `pnpm check`.
5. **Documentation:** the files above. The plan and `CONTEXT.md` already say that Phase 0 passed.
6. **Release:** nothing to deploy. `git revert` undoes the text. The page can be generated and deployed again.

## Done when

- [x] The diff of `packages/contracts` holds comment lines only, and `ll-contract-guard` agrees.
- [x] The page's address no longer serves it.
- [x] `pnpm check` passes

## Notes for the hand-off

- `ll-contract-guard`, `ll-scope-reviewer` and the cross-provider review by Codex: no findings.
- Seen along the way, not fixed here: the page test "first visit: the guide, then two batches, then nothing new"
  expects three downloads at once, but the stub holds each for only 30 ms (`apps/web/test/stub.ts`). It failed once on
  a busy machine and then passed 16 times in a row on its own.
