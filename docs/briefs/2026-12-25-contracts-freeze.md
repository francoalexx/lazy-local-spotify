# 2026-12-25-contracts-freeze: the schemas, fixtures and helpers all three apps build against

**Surface:** contracts (`packages/contracts`), plus the root `catalog` and lockfile for `zod`

**Risk:** contract, and it defines the token and token-hash formats (no auth code). First version: nothing is deployed
and no stored data exists yet, so nothing can break today. From here on, a change is its own task.

1. **Code:** only `packageName` is imported today, by the three skeleton tests (`apps/*/test/skeleton.test.ts`). It
   stays. No other caller or generated file. All three apps start loading `zod` through `@lazylocal/contracts`.
2. **Data:** defines the first shape of `manifest.json`, `links.json` and `saved/<linkId>.json` (`schemaVersion` 1).
   No stored data to migrate. `PIPELINE_VERSION` starts at 1 and is part of the CLI's cache key.
3. **Interfaces:** the JSON bodies and error codes of the API, the R2 keys and the share link. Providers: Worker (API),
   CLI (manifest). Consumers: page and CLI (API), Worker (manifest).
4. **Tests:** `packages/contracts/test/`: every fixture against its schema, the helpers, the constants. The skeleton
   tests in the three apps prove the package loads in Node and in the Workers runtime. `pnpm check`.
5. **Documentation:** this brief. `CONTEXT.md` → Gates gets its line in a separate commit after this lands.
6. **Release:** nothing is deployed. Rollback is `git revert`. Not reversible later: share links already sent and
   objects already stored keep the formats frozen here.

## In scope

- `src/`: `zod` schemas and inferred types for the three stored files, each API request and response body, and the
  error body; pure helpers for R2 keys, id and hash formats, and the share link; one constants module.
- `fixtures/*.json`, valid and invalid, exported as `@lazylocal/contracts/fixtures/<name>.json`, and their tests.
- `zod` in the catalog, and as this package's one dependency.

## Out of scope

- Any file in `apps/`. Generating ids or tokens, hashing, route paths, HTTP status codes, CLI filename building.
- `docs/plan.md`. Where it leaves a detail open, the choice is listed below for the owner instead.

## Choices the plan leaves open

- **`GET /admin/packs/:packId/links` response:** the plan names none. Chosen: `{ "links": [...] }` with the fields of
  `links.json` minus `tokenSha256`.
- **Unknown fields are rejected** everywhere, so adding a field is a contract change that bumps `schemaVersion`.
- **Ids** follow the plan's examples: `pk_` + 8 of `0-9a-z`; `lk_` + a counter from 1.
- **`tokenSha256`** is the hash of the token's 43 characters as sent, not of the 32 bytes they encode.
- **Times** are UTC with a `Z`; fractions of a second are allowed, so `Date.toISOString()` is valid.
- **In one manifest** no `sha256` appears twice (the API and the ledger identify a track by it), and no two filenames
  are equal without regard to case (Audio pipeline → Filename).
- **`filename`** must be safe to write anywhere: the plan's banned characters, NFC, no trailing dot or space, `.mp3`,
  255 bytes at most. The 120-byte cap on the stem stays a CLI rule, because ` (2)` may come after it.
- **Share links** are `https`, except that `http` is accepted for `localhost`, `127.0.0.1` and `[::1]`, which
  `lazylocal serve` needs.
- **`SHARE_BATCH_SIZE`** is 5 until Phase 0 decides: the smallest batch the plan tests.
- **`zod` runs without its JIT**, so it behaves the same under a Content Security Policy that blocks `eval`.

## Done when

- [x] Every valid fixture parses, and every invalid one fails at the field its name says.
- [x] `src/` uses no Node built-in: it typechecks with no Node or DOM types.
- [x] The package loads in Node and the Workers runtime, and bundles for a browser.
- [x] `packageName` is still exported and no file in `apps/` changed.
- [x] `pnpm check` passes

## Notes for the hand-off

Reviews: filled in at the end of the task.
