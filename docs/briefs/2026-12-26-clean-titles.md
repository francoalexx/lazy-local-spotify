# 2026-12-26-clean-titles: songs arrive without emojis and version marks in the title

**Surface:** cli

**Risk:** low. No contract change, but a changed title changes a track's hash, so tracks already sent need care.

## In scope

- The rules in `docs/hosted-plan.md` → Clean titles, as one function in `apps/cli/src/tags.ts`.
- **Look for the old track first, then clean.** The cache key and `cameFrom` both use the final tags, so cleaning right
  after `chooseTags` would miss every track that was already sent. A source whose original tags match a track in the
  pack's manifest, with no doubt about it, keeps those tags. Only the others are cleaned. What a changed cover image
  does today stays the same.
- `lazylocal send <folder> --preview-titles`: prints old and new titles and albums, and changes nothing.
- `--clean-sent`: also cleans tracks that were already sent. It says that recipients will be offered them again.
- `--keep-titles`: sends with the titles as they are.
- The README and `docs/plan.md` → Audio pipeline.

## Out of scope

- Any change in `packages/contracts`, the Worker or the page.
- Fixing artist names, spelling or capital letters.
- Editing the sender's own files: they are never written.

## Done when

- [ ] A test table covers: emojis (flags, skin tones, joined ones, keycaps), each version form, a version with and
      without an album, `feat.`, `Remix`, digits and `™` left alone, and a title of only emojis
- [ ] Tests show that a second send of a pack made before this change converts nothing and changes no hash, with the
      cache in place and with the cache lost
- [ ] A test shows that two versions of one song by the same artist get the same title, different albums and
      different file names
- [ ] `--preview-titles` writes nothing: no pack, no cache, no upload
- [ ] `pnpm check` passes
- [ ] The owner sees clean titles in Spotify on an iPhone
- [ ] CI passed on the branch, and the task is on `main`
