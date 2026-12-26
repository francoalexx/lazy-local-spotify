# 2026-12-26-clean-titles: songs arrive without emojis and version marks in the title

**Surface:** cli

**Risk:** low. No contract change, but a changed title changes a track's hash, so tracks already sent need care.

## In scope

- The rules in `docs/hosted-plan.md` → Clean titles, as one function used after `chooseTags` in `apps/cli/src/tags.ts`.
- A track that is already in the pack's manifest with its old tags keeps them, so that nobody is offered it twice.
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
- [ ] A test shows that a second send of a pack made before this change converts nothing and changes no hash
- [ ] A test shows that two versions of one song get the same title, different albums and different file names
- [ ] `--preview-titles` writes nothing: no pack, no cache, no upload
- [ ] `pnpm check` passes
- [ ] The owner sees clean titles in Spotify on an iPhone
- [ ] CI passed on the branch, and the task is on `main`
