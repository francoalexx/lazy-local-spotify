# 2026-12-25-plan-contract-gaps: write the owner's answers to three open points into the plan

**Surface:** docs (`docs/plan.md`, one line each in the `ecc-change-impact` skill, the `ll-worker-builder` role and the
freeze brief) and contracts (two comments)

**Risk:** contract. It adds one API route, which returns a body that is already frozen. No schema, fixture or helper
changes, and nothing is deployed or stored yet.

1. **Code:** `packages/contracts/src/api.ts` gets two comments. No app calls or serves an API route yet.
2. **Data:** no stored shape changes, so `schemaVersion` stays 1. The CLI's cache key grows before any cache exists.
3. **Interfaces:** new route `GET /api/v1/admin/packs/:packId/manifest`. Provider: Worker. Consumer: CLI. The page is
   not affected.
4. **Tests:** the manifest fixtures already cover the body. The Worker's Phase 2 tests cover the route, and the CLI's
   Phase 1 tests cover the cache key.
5. **Documentation:** `docs/plan.md` → Audio pipeline and API; the skill's note on the cache key.
6. **Release:** nothing to deploy. Rollback is `git revert`.

## In scope

The owner's decisions of 2026-12-25:

- An admin route that reads a pack's manifest, so that the CLI can rebuild a lost cache and find the next `revision`.
- The response of `GET /admin/packs/:packId/links`, as frozen in `2026-12-25-contracts-freeze`.
- The order of checks on the admin routes, which the new route's `404` makes matter: the admin key first.
- What the CLI's cache key covers. The owner left the choice to the main session, which chose: every input that changes
  the bytes of the MP3. The old key missed the tags that come from the filename and the cover image beside the file.

## Out of scope

- Any schema, fixture, error code or helper, and any file in `apps/`.
- A cover hash in the manifest. It would let a rebuilt cache notice a cover image that changed while the cache was
  lost, but it adds a field to a frozen contract for a rare case.

## Done when

- [x] The plan's API block lists the new route and the link-list response, and says what a missing pack returns.
- [x] The plan says what the cache key covers, and how a rebuild compares tracks.
- [x] No active guidance still describes the old cache key.
- [x] `pnpm check` passes

## Notes for the hand-off

Reviews: `ll-contract-guard`, 1 finding; `ll-scope-reviewer`, 2; cross-provider review by Codex, 6. All fixed.
