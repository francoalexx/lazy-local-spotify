# Lazy Local: project plan

Accepted 2026-12-25. This file is the source of truth for scope until `AGENTS.md` exists; after that, `AGENTS.md`
holds the working rules and this file holds the design and the phases.

## What it is

Lazy Local lets one person share their own audio files privately with someone who only has an iPhone, so the files
end up in **Spotify's Local Files** on that phone and play offline. It is for Spotify Local Files; it is not
affiliated with Spotify, and "Spotify" stays out of the product name and the domain.

The sender runs one command. The recipient taps one link. A web page downloads only the new tracks and hands them to
the iPhone share sheet, where the recipient saves them into `On My iPhone > Spotify`.

A recipient who uses **Apple Music** opens the same link on a Mac or a Windows PC (added 2026-12-27). There the page
gives all new songs as one ZIP file and shows how to add them to Apple Music, which brings them to the iPhone.

It is **general-use software, not a hosted service**: anyone can deploy their own copy to their own Cloudflare
account. Nothing about one sender, one recipient or one domain is hard-coded.

## Platform facts the design rests on

1. No web page or app can write into `On My iPhone > Spotify` without the user choosing that folder in Apple's
   Files UI.
2. Spotify has no API for adding local files to a phone.
3. Spotify on iOS reliably plays `.mp3`. M4A, WAV, FLAC and MP4-with-video are unreliable or unsupported there, so
   everything is converted to MP3.
4. Files must physically sit in `On My iPhone > Spotify`. Spotify then lists them under Your Library > Local Files
   with no separate download step. Files saved elsewhere can be imported by hand from Spotify's Local Files
   playlist. Both seen on a real iPhone (Phase 0, iOS 26.3).
5. iPhone Safari can pass files from a web page to the share sheet (`navigator.share({ files })`), but only from a
   button tap, and only over HTTPS. Checked 2026-12-25 against MDN and caniuse.
6. iPhone Safari does not support `showDirectoryPicker` or `showSaveFilePicker`, so a page cannot keep access to a
   folder. The share sheet is needed for every batch. Checked 2026-12-25 against caniuse.
7. Safari can delete a site's own storage (localStorage, IndexedDB) after seven days of Safari use without a visit.
   This is why "what has been saved" is recorded on the server. Source: WebKit's 2020 announcement; current
   behaviour on the newest iOS was not confirmed.
8. Apple documents adding your own files to Apple Music only on a Mac and on a Windows PC. From there they reach the
   iPhone with Sync Library (an Apple Music or iTunes Match subscription), or by syncing the phone with the computer.
   Nothing like the Spotify folder was found on the iPhone. One website says that the share sheet has "Copy to
   Music", without proof; two others say that there is no such way. Checked 2026-12-27 against Apple's guides, not on
   an iPhone.

## Decisions

| Topic | Decision |
|---|---|
| Recipient side | A web page. No iOS app, no Xcode, no Apple Developer account, no sideloading. |
| Apple Music | Through the recipient's computer: the same link, opened there (the owner, 2026-12-27). |
| Audience | General-use, self-hosted. No hosted service, no accounts, no browser upload for now. |
| Sender CLI | TypeScript on Node. |
| Hosting | Cloudflare Worker plus one R2 bucket. |
| Downloads | Streamed through the Worker. No pre-signed URLs and no separate R2 credentials. |
| Records | JSON objects in the same R2 bucket. No database. |
| Missing cover art | The track goes out without art. |
| Removed source tracks | Never removed from the recipient's phone. Version 1 only adds. |
| Licence | MIT. |
| Repo | Private until the owner publishes it. Treat every commit as if it will be public. |
| Workflow | Light: a short brief per task, a branch, a reviewer subagent, then merge. No mandatory pull request. |
| Agents | Subagents are used throughout: parallel builders, read-only checkers, cross-provider review. |
| First real use | Under 100 tracks (about 1 GB), one recipient on a recent iPhone, link sent by iMessage. |

## Terms

- **Pack:** one shared collection of tracks, like a playlist. A sender can have several.
- **Link:** one recipient's way into a pack. A pack can have several links, each with a label, an optional expiry
  and a revoke switch. The link carries a secret token.
- **Admin key:** the sender's secret for uploading and managing packs on their own deployment.

## How it works

**Sender**

1. `lazylocal setup` (once, and again to update): creates the bucket, sets the admin key and deploys the Worker
   through Wrangler.
2. `lazylocal send <folder>`: scans, converts, tags, hashes, uploads what is new, and prints the share link.

**Recipient**

1. Taps the link. Safari opens the page.
2. The page lists the new tracks and downloads them, checking each file's SHA-256.
3. Taps **Save to Spotify**. The share sheet opens. They choose **Save to Files**, then `On My iPhone > Spotify`,
   then Save. The page shows these four taps until the first save. After that the save screen usually opens at the
   Spotify folder, so they only check that it says Spotify.
4. The page tells the server those tracks are saved. The next visit offers only newer ones.

A first-visit checklist covers: Spotify > Settings and privacy > Apps and devices > Local audio files (turn on),
and confirming the `On My iPhone > Spotify` folder exists (if it is missing, open Local Files in Spotify or restart
the phone).

## Stack and layout

| Part | Choice | Why |
|---|---|---|
| Monorepo | pnpm workspaces, Node 24 LTS, TypeScript, Vitest, Biome (lint and format) | One toolchain for all three parts |
| Contracts | `zod` schemas plus JSON fixtures in a shared package | The CLI, the Worker and the page are all tested against the same fixtures |
| CLI | Node built-ins; `ffmpeg` and `ffprobe` as subprocesses | ffmpeg writes the ID3 tags, so no tagging library is needed |
| Server | Cloudflare Worker, R2 bucket binding, static assets; tests with `@cloudflare/vitest-plugin` (the new name of `@cloudflare/vitest-pool-workers`) | One deployable unit |
| Page | Plain TypeScript built with Vite, no framework | One screen |

```
AGENTS.md  CLAUDE.md  CONTEXT.md  t3.json  README.md  LICENSE  .gitignore  .gitattributes
package.json  pnpm-workspace.yaml  pnpm-lock.yaml  tsconfig.base.json  biome.json   (root tooling)
.claude/{skills,agents,settings.json}   .agents/skills/   (generated pointers)
packages/contracts/     schemas, fixtures/*.json
apps/cli/               scan, probe, transcode, tag, hash, manifest, upload, links
apps/worker/            API routes, storage backends (R2, local folder)
apps/web/               the recipient page
docs/{plan.md, briefs/, device-tests/, known-issues.md}
scripts/sync-agent-skills.mjs          generates and checks .agents/skills/
scripts/agent-guard.mjs, .test.mjs     the hook that keeps the read-only roles read-only, and its tests
```

The Worker's logic runs against a small storage interface with two backends: the R2 binding, and a local folder.
`lazylocal serve` runs the same API from a local folder, so the whole flow can be tested without Cloudflare.

Trade-off noted: Python's `mutagen` gives finer tag control. If ffmpeg's tagging had failed the Spotify test in
Phase 0, the fallback was a Node ID3 library, not a second language. It passed.

## Audio pipeline (CLI)

Phase 0 test 5 confirmed the ID3 version and the art size: Spotify showed the right titles and covers.

- **Inputs:** `.mp3`, `.m4a`, `.wav`, `.flac`, `.mp4`.
- **Probe:** `ffprobe -v error -print_format json -show_format -show_streams`.
- **Already MP3** (one MP3 audio stream, with or without an attached picture): copy the audio without re-encoding
  and rewrite the tags only.
- **Anything else:** first audio stream only, video dropped, `libmp3lame` at 320 kbps CBR, stereo, 44.1 kHz unless
  the source is 48 kHz.
- **Tags:** ID3v2.3, no ID3v1. Title, artist, album, track number. All source metadata is dropped first and the
  wanted fields are written back explicitly.
- **Tag fallbacks:** source tags, then a filename of the form `Artist - Title`, then title = filename and artist =
  `Unknown Artist`.
- **Cover art:** the picture embedded in the source, else `cover.jpg`, `folder.jpg` or `front.jpg` beside the file,
  else none. Art is re-encoded as a baseline JPEG no larger than 600 x 600.
- **Filename:** `Artist - Title.mp3`. Unicode NFC. Remove `/ \ : * ? " < > |` and control characters, collapse
  whitespace, trim trailing dots and spaces, cap the stem at 120 bytes. Names that collide without regard to case
  get ` (2)`, ` (3)` and so on.
- **Hash:** SHA-256 of the finished MP3.
- **Idempotence:** a local cache maps a track's inputs to the finished file and its hash, so a re-run converts nothing
  and produces the same hashes. The key is `sourceSha256`, the pipeline version, the final tags (title, artist, album,
  track number) and the SHA-256 of the cover image file beside the source, only when that file is the art used.
  Renaming a file whose tags come from its name therefore makes a new MP3; renaming a file with its own tags does not.
  The ffmpeg version is left out on purpose: an update keeps the finished files, so nobody is sent a track twice.
- **Lost cache:** the CLI reads the pack's manifest from the server. A source is matched to a track there by
  `sourceSha256`, pipeline version, tags and `hasCoverArt`. Exactly one source and one track that match: the track is
  reused without re-encoding. Anything else is converted again. Known limit: the manifest does not store the hash of a
  cover image file, so one that changed since the last send is not noticed.

## Data contracts

**R2 keys**

```
blobs/<sha256>.mp3                    content-addressed, shared across packs
packs/<packId>/manifest.json
packs/<packId>/links.json
packs/<packId>/saved/<linkId>.json
```

**`manifest.json`**

```json
{
  "schemaVersion": 1,
  "packId": "pk_7f3k2m9x",
  "title": "Road trip",
  "revision": 4,
  "generatedAt": "2026-12-25T18:04:11Z",
  "pipeline": { "version": 1, "codec": "mp3", "bitrateKbps": 320, "id3": "2.3" },
  "tracks": [
    {
      "sha256": "<64 hex of the output mp3>",
      "sourceSha256": "<64 hex of the original file>",
      "filename": "Artist - Title.mp3",
      "title": "Title",
      "artist": "Artist",
      "album": "Album",
      "trackNumber": 3,
      "durationMs": 215000,
      "sizeBytes": 8612345,
      "hasCoverArt": true
    }
  ]
}
```

`album` and `trackNumber` may be `null`. `revision` goes up by one each time the track list changes.

**`links.json`** (only token hashes are stored; the token itself is shown once, when the link is created)

```json
{
  "schemaVersion": 1,
  "links": [
    { "id": "lk_1", "tokenSha256": "<64 hex>", "label": "sis",
      "createdAt": "2026-12-25T18:05:00Z", "expiresAt": null, "revokedAt": null }
  ]
}
```

**`saved/<linkId>.json`** (the recipient's ledger)

```json
{ "schemaVersion": 1, "saved": { "<sha256>": "2026-12-26T02:11:09Z" } }
```

**Share link:** `https://<host>/p/<packId>#t=<token>`. The token is 32 random bytes, base64url. It sits after `#`
so it never reaches server logs or link-preview fetchers. The page reads it and sends it as a bearer token.

**API**

```
Recipient (Authorization: Bearer <link token>)
GET  /p/:packId                               the page; no auth; reveals nothing about the pack
GET  /api/v1/packs/:packId/manifest           -> manifest.json
GET  /api/v1/packs/:packId/saved              -> { "saved": { "<sha256>": "<time>" } }
POST /api/v1/packs/:packId/saved              { "sha256": ["..."] }  -> 204
GET  /api/v1/packs/:packId/tracks/:sha256     -> audio/mpeg, Range supported

Sender (Authorization: Bearer <admin key>)
HEAD   /api/v1/admin/blobs/:sha256            200 if stored, 404 if not
PUT    /api/v1/admin/blobs/:sha256            body = the mp3; rejected if the hash does not match
GET    /api/v1/admin/packs/:packId/manifest   -> manifest.json; 404 with no body if there is none
PUT    /api/v1/admin/packs/:packId/manifest
GET    /api/v1/admin/packs/:packId/links      -> { "links": [...] }, as in links.json but without tokenSha256
POST   /api/v1/admin/packs/:packId/links      { "label": "sis", "expiresAt": null } -> { "id", "url" }
DELETE /api/v1/admin/packs/:packId/links/:id  revoke

Errors
{ "error": { "code": "invalid_token | link_revoked | link_expired | not_in_pack | bad_request", "message": "..." } }
```

For a recipient, an unknown pack and a wrong token both return `401 invalid_token`, so packs cannot be discovered. On
the sender's routes the admin key is checked first: a wrong one always gets `401 invalid_token`, whether the pack or
blob exists or not, and only the right one can get a `404`. The two `404`s listed above have no body.

The three `links` routes answer `404 bad_request`, with the error body, while the pack has no manifest: a pack exists
once its manifest is stored, and a link needs a pack. `DELETE` answers the same for a link id the pack does not have.

`link_revoked` and `link_expired` are returned only when the token matches a known link, so the page can explain what
happened.

## The page

- Reads the token from the URL fragment, fetches the manifest and the saved list, and shows the tracks that are new.
- Downloads a batch (three at a time) with progress and retry, and checks each SHA-256 with `crypto.subtle`.
- Shows **Save to Spotify** once a batch is ready. The tap calls `navigator.share({ files })`. A batch is 5
  files (Phase 0).
- When the share completes, posts the batch's hashes to `/saved`. A cancelled share leaves the batch ready to retry.
- Until something has been saved with the link, the four taps (Save to Files, On My iPhone, Spotify, Save) are drawn
  above the button, and the status line repeats them while the share sheet is open. After that the button comes
  first, with one line that says to check for "Spotify"; the steps are folded away below it. The saved list decides
  which, so nothing more is stored on the phone. The page says "usually" about the folder and never promises it.
- "Saved" means the share sheet completed; the page cannot see where the files went. A **Send again** control
  re-offers any track. Next to it, a line says how to import songs that were saved to another folder.
- If `navigator.canShare({ files })` is false (an in-app browser, an old iOS), the page says to open the link in
  Safari.
- One-time onboarding checklist, as described under "How it works".
- **On a Mac or a Windows PC** it is about Apple Music instead (2026-12-27, brief `2026-12-27-apple-music`). The device
  decides, so the link, the server and the CLI know nothing about it. The page has the same list, downloads and
  checks, without the guide. **Download the songs** gives one uncompressed ZIP, at most 1 GB, and then another one.
  Below it are the steps for that kind of computer: unpack, add the folder, get the songs on the iPhone.
- There, "saved" means that the browser was given the ZIP. It is the same list as on the phone, one per link: songs
  saved for Spotify are not offered again on the computer by themselves. **Download all again** offers all of them.
- On an iPhone, the guide and the last line of the page say that Apple Music needs a computer.
- The look: teal northern lights behind dark glass, whatever the phone is set to. Values, reasons and the preview with
  made-up songs: `docs/glass-look.md`.

## General-use requirements

- No hard-coded host, product owner or recipient. Everything comes from a config file and Worker settings.
- One setup command, several packs, several links per pack.
- Runs on Windows, macOS and Linux, with a clear message when ffmpeg is missing.
- A README that takes a stranger from nothing to a working link, and states that users must only share files they
  have the right to share.
- No secrets, personal names, personal domains or personal file paths in the repo.

## Agent setup

The agent files follow a private reference project the owner already uses (its path is given to the agent doing
Setup). Taken from it:

- `AGENTS.md` is the single source of rules for every coding agent. `CLAUDE.md` contains `@AGENTS.md` plus the few
  notes that apply only to Claude Code.
- Skills live in `.claude/skills/<name>/SKILL.md`. `scripts/sync-agent-skills.mjs` generates pointer files in
  `.agents/skills/`, which Codex and Antigravity read.
- `CONTEXT.md` is a routing table: what kind of task starts where, and which skills start by themselves.
- A scope reviewer with a read-only git guard, an end-of-task reflect skill, and `docs/known-issues.md`
  (symptom, cause, fix, source).
- A helper's report is a draft. The main session re-runs the cheap checks before saying something passed.
- Scripts do mechanical work; Markdown holds judgment.
- `t3.json` scripts for T3 Code (Setup Worktree, Dev, Lint, Test), and a rule denying reads of `.env` files.

Left out on purpose: the reference project's staged pipeline, deploy and production guards, thread-clash guard, and
its marketing, design and browser tooling.

**Subagents.** One role file each in `.claude/agents/`. Claude Code loads them natively. With another provider, the
delegate is told to read the role file and follow it, so switching provider needs no second definition.

| Role | Does | Writes? |
|---|---|---|
| `ll-cli-builder`, `ll-worker-builder`, `ll-web-builder` | One package each, in its own worktree, in parallel | Yes |
| `ll-contract-guard` | After a contract change: schemas, fixtures and all three consumers still agree | No |
| `ll-scope-reviewer` | Diff against the task brief | No |
| `ll-fresh-installer` | Follows the README from scratch with no other context; reports where it got stuck | No |
| Cross-provider review | A different provider than the builder reviews each diff | No |

Contracts are frozen first, so the three builders can run in parallel in Phases 1 to 3.

**Skills and plugins**

| Item | Verdict |
|---|---|
| Cloudflare skills (`cloudflare/skills`) | Install |
| `claude-code-setup` (Anthropic) | Run once after scaffolding; it only recommends |
| Context7 | Already configured; use before writing code against any library |
| `ecc-change-impact` | Reuse the reference project's adapted copy, for contract changes |
| Design and accessibility skills already installed | Use for the page |
| ffmpeg and tagging | Nothing suitable exists; write a short project skill with the exact commands |
| huashu-motion, DoNotSabotage, last30Days, headroom, context-mode, claude-ads, full ECC | Not used |

## Phases

### Setup

Scaffold the monorepo, the agent files, the role files, the skill sync script and `t3.json`. No product code.
Done when: `pnpm install`, lint, typecheck and an empty test run all pass, and the skill sync check is clean.

### Phase 0: share-sheet test on a real iPhone

A throwaway page with a few test MP3s, deployed over HTTPS. Results go in `docs/device-tests/`.

1. Save one file into `On My iPhone > Spotify` and confirm Spotify plays it offline.
2. Try batches of 5, 20 and 50 files to find where the share sheet breaks.
3. Check whether Files reopens at the Spotify folder the second time.
4. Save the same filename twice and record what iOS does.
5. Compare ID3v2.3 with v2.4, and cover art at 300 and 600 px.
6. Open the link from Messages (and, optionally, from another chat app).
7. Fallback: one zip download, unzipped in Files.

Gate: choose the batch size, or switch to the zip fallback. Update the pipeline rules if test 5 says so.

Result (2026-12-25, `docs/device-tests/phase0-checklist.md`): the share sheet, 5 files per batch, ID3v2.3 and 600 px
art. Batches of 20 and 50 were not tried.

### Phase 1: CLI, local only

`lazylocal send` scans, converts, tags, hashes and writes the blobs and the manifest to a local folder store, laid
out with the same keys as the bucket. Tests generate tiny fixtures for every input format and assert codec, bitrate,
ID3 version and art with ffprobe; a second run must change nothing.

`lazylocal serve` is not part of this phase (decided 2026-12-25): it runs the Worker's API, which is Phase 2 code
in another package. It is built in Integration, below.

### Phase 2: Worker and R2

Admin upload, links, manifest, track download and saved-state routes on both storage backends. Tests cover auth,
revoke, expiry, hash mismatch on upload, and Range requests.

### Phase 3: the page

Everything under "The page", tested at phone size with the share call stubbed, then on a real iPhone with a scripted
checklist.

### Integration: one local flow

Starts when Phases 1 to 3 are merged. It is the one step that touches more than one package, so the main session
does it, not a single builder.

- `lazylocal serve` runs the Worker's API in Node against the local folder store.
- The Worker serves the built page as its static assets, and `GET /p/:packId` returns it.
- The CLI's remote side: `lazylocal send` uploads what is new through the admin API, and the link commands create,
  list and revoke links. No earlier phase covers these; they are tested against `lazylocal serve`.
- One automated end-to-end run with no Cloudflare account: send a folder, serve it, open the page at phone size
  with the share call stubbed, and check the saved ledger.

Result (2026-12-25, brief `2026-12-25-integration`): built as above. Choices made on the way:

- The config file holds `server` and `adminKey`. With a server set, `send` uses it in place of the local store.
- The first send to a server makes one link and prints it. `lazylocal link`, `links` and `revoke` do the rest.
- `lazylocal serve` answers on this computer only (127.0.0.1), and makes an admin key if there is none.
- Every request goes through the Worker, which sets the page's Content Security Policy and other security headers.

### Phase 4: general-use packaging and hardening

`lazylocal setup`, README, licence, a fresh-installer run, CI on GitHub Actions. Edge cases: duplicate filenames,
interrupted downloads, low storage, cancelled share, revoked or expired links, in-app browsers.

**Before Phase 4 starts** (noted 2026-12-25; write each outcome here. Point 1 is settled. Point 2 is needed before
the repo is published, not before the work starts)

1. **Which Cloudflare CLI `lazylocal setup` drives.** This plan says Wrangler. Cloudflare now also has a `cf` CLI
   (out of beta since 2026-12-08) and Wrangler's own banner points to it. Its docs say not to run `cf` build or deploy
   commands in a project that has a Wrangler config; such a project is converted with `cf migrate` first. Wrangler is
   still documented and supported. Check the current Cloudflare docs and decide: stay on Wrangler, or switch. A
   switch is a design change for the owner, and `scripts/agent-guard.mjs` and the ask rules in
   `.claude/settings.json` (both written around `wrangler`) change with it.

   **Outcome (2026-12-25, the owner's decision): stay on Wrangler.** What the docs and the npm registry said that
   day:
   - `cf` has been generally available since 2026-12-08 (1.0.0; 1.4.0 followed on 2026-12-23). Cloudflare's
     announcement calls it the recommended default CLI for all projects, new and existing.
   - Migrating is not required. Until a project is migrated, the `cf` docs say to keep using Wrangler for development
     and deployment. No end date for Wrangler has been announced.
   - `cf dev`, `cf build` and `cf deploy` read `cloudflare.config.ts`, not `wrangler.jsonc`. A Worker built with
     Wrangler's bundler, as this one is, still needs the `wrangler` package (4.163.0 or newer) under `cf`. Only a
     Worker built with the Cloudflare Vite plugin does not.
   - Wrangler covers setup with what `apps/worker/wrangler.jsonc` already has: `wrangler deploy` creates the bucket
     for a binding with no bucket name, and `--secrets-file` sets the admin key on the first deploy. Not tried on a
     real account that day: whether the bucket is created without a question when there is no terminal. It is: see
     "First real run" below.

   Why stay, although `cf` is now Cloudflare's default: nothing forces a move, a switch would rework the Worker's
   config and tests, the guard and the ask rules, and `cf` was two weeks past its first stable release. The guard and
   the ask rules stay as they are. Suggested for the implementation: keep the Wrangler calls of `lazylocal setup` in
   one place, so that a later switch stays small. Look again when Cloudflare announces an end date for Wrangler.

   **As built (2026-12-25).** The Wrangler calls are in `apps/cli/src/wrangler.ts`. The bucket now has a name in
   `wrangler.jsonc` (`lazylocal-bucket`): without one, a first deploy that fails after making the bucket cannot be
   repeated (brief `2026-12-25-worker-bucket-name`).
2. **Before the repo is published.** The existing commits carry the owner's personal name and e-mail address as
   author, and the repository name contains "spotify", which this plan keeps out of the product name and domain.
   Changing the author means rewriting history and a force-push, which `AGENTS.md` forbids for agents: the owner
   decides and does it, or accepts it as it is.

   **Open (2026-12-25).** The owner asked for Phase 4 to start with this point open. It is theirs to settle before
   publishing.

**Result (2026-12-25).** `lazylocal setup`, the README and the edge cases are built, tested without an account:
Wrangler was a stand-in, and the page ran in WebKit.

**First real run (2026-12-26).** `lazylocal setup` worked the first time on the owner's Cloudflare account, which
already had R2 and a `workers.dev` name. Wrangler made the named bucket without a question, with no terminal. The new
address answered at the first try after setup, and Cloudflare let the CLI's `User-Agent` through. The owner then
saved a folder of two songs on an iPhone, from the link to Spotify, and says that a second person did it too, with
their own link. Results: `docs/device-tests/page-checklist.md`. None of its edge cases has a phone result yet.

**After it, the owner's choice (2026-12-26):** make the page clearer about the folder. The second person's only
complaint was having to find the Spotify folder in the save screen. A page cannot choose it (Platform facts, point 1),
but the owner saw Files reopen at the Spotify folder at the next save. An Apple Shortcut was not chosen, and a native
app stays out of scope. Built the same day, as described under "The page" (brief `2026-12-26-page-folder-help`), and
then tried by the owner on an iPhone with six songs, in two batches: it worked as intended. Later that day someone
who had never used it followed the page and saved the songs with no problem.

**A new look, the owner's choice (2026-12-26):** dark glass in teal, in place of the first look, a cassette's paper
insert. The words and the behaviour stayed the same. Built as an experiment and chosen after looking at it (brief
`2026-12-26-glass-look`). It is on the owner's server since the same day. The owner says that it all works on an iPhone,
and the person who was new to it liked the design.

**Next, the owner's choice (2026-12-26):** a hosted version beside this self-hosted one, where artists upload their own
songs and listeners keep private libraries. Its design, costs and phases are in `docs/hosted-plan.md`. This file stays
the design of the self-hosted version, and "Out of scope" below still holds for it.

## Risks

| Risk | Handling |
|---|---|
| The share sheet rejects large batches | 5 files (42 MB) worked in Phase 0 and is the batch size; zip fallback |
| The page cannot confirm where files were saved | "Saved" means the share completed; **Send again** |
| The recipient picks the wrong folder | The four taps beside the button, then a line to check for "Spotify"; import by hand from Spotify's Local Files |
| In-app browsers lack file sharing | Detect and say "open in Safari" |
| Spotify's tag and art handling is undocumented | Phase 0 test 5 passed with ID3v2.3 and 600 px art |
| Someone finds a deployment | Admin key for the sender, unguessable link tokens, no listing |
| Free-tier limits (R2: 10 GB; Workers: 100,000 requests a day) | Far above the first real use; state them in the README |

## Verification

| Part | Automated | On a real iPhone |
|---|---|---|
| CLI | Fixtures, ffprobe assertions, unchanged result on re-run | Output plays in Spotify |
| Worker | Workers-runtime tests with local R2 | Link opens and loads |
| Page | Browser tests at phone size with the share call stubbed | Scripted checklist |
| Setup | Fresh-installer subagent on a clean checkout | None needed |

## Not verified yet

- How many files, or how many megabytes, the iPhone share sheet accepts in one go beyond 5 files and 42 MB.
- How long Files keeps reopening at the Spotify folder. Seen by the owner on 2026-12-26: at the next save from the
  page (iOS 26.3), when sharing a photo from the Photos app, and after closing Safari completely (version not noted
  for these two). Not tried: a day later, or after saving something else to another folder.
- What the save screen shows someone who has never saved there. A person new to it got through on 2026-12-26, but what
  their screen showed first was not noted. The page says to tap the arrow at the top left when On My iPhone is not in
  sight. The owner saw that arrow lead from the Spotify folder to On My iPhone; that it also leads there from iCloud
  Drive is what other people report, not something seen here.
- Everything after the ZIP file: Apple Music on Windows and on a Mac, both ways to the iPhone, and how the titles and
  covers look there. The menu names on the page come from Apple's guides, read on 2026-12-27. Apple's own pages differ
  on one: Settings > Apps > Music on the iPhone, or Settings > Music. Tests 33 to 39 of the page checklist.
- Whether an iPhone's share sheet offers Music for an MP3 (test 33). If it does, the computer is not needed.
- Whether Spotify scans subfolders (assume it does not; save flat).
- `lazylocal setup` on a real account, when something is wrong: the error texts and codes it looks for. Only the one for
  "there is no such Worker" (10007) was seen. Also not seen: an account without R2 or without a `workers.dev` name.

## Out of scope

A hosted multi-user service, accounts, uploading from a browser, a native app, removing tracks from the recipient's
phone, and formats other than MP3 on the output side.
