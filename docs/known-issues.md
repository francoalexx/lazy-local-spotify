# Known issues: things that bit us before

One entry per issue: **symptom → cause → fix → source**. Add only facts with a source: a file and line, a commit, a
brief slug or a dated device test. Rules live in `AGENTS.md`; link to them, don't copy them. The `ll-reflect` skill
proposes new entries at the end of a task. When an issue is fixed, mark it with **Fixed:** instead of deleting it.

Entry format (an example with placeholders, not a real issue):

```text
- **<symptom: what you see, in the words of the error or the screen>.** → <cause: why it happens>. → <fix: what to do
  instead; start with "**Fixed:**" once the repo no longer does it>. → <source: file:line, commit, brief slug or
  dated device test>.
```

## Toolchain and scripts

- **`pnpm install` ends with `ERR_PNPM_IGNORED_BUILDS` ("Ignored build scripts: esbuild, workerd").** → pnpm does
  not run a dependency's install script unless it is allowed. → Add the package to `allowBuilds` in
  `pnpm-workspace.yaml` (only after checking what its script does), then install again. → 2026-12-25-setup;
  `pnpm-workspace.yaml`.
- **`pnpm lint` wants to re-pad every Markdown table and reformat YAML.** → Biome formats Markdown and YAML by
  default. → **Fixed:** `biome.json` leaves out `**/*.md` and `pnpm-lock.yaml`. Markdown is wrapped at 120 columns by
  hand. → 2026-12-25-setup; `biome.json` → `files.includes`.
- **`npm view <package>` fails with `EBADDEVENGINES` ("Invalid name "pnpm" does not match "npm"").** → The root
  `package.json` allows only pnpm in `devEngines.packageManager`, and npm checks that even for a lookup. → Use
  `pnpm view <package>`. → 2026-12-25-contracts-freeze; `package.json` → `devEngines`.
- **A test takes `PATH` away from a child process, and the child still finds the program.** → Seen on Windows
  (Node 24): with no `PATH` in the child's environment, `git` was still found. → Give the child a `PATH` that names
  a folder without the program. → 2026-12-25-land-followups; `scripts/check-md-width.test.mjs` → `withoutGit`.

## CLI and audio pipeline

- **`ffmpeg` and `ffprobe` report different versions on one machine.** → Another program can put its own old copy
  earlier on the PATH: ImageMagick brought ffmpeg 4.2.3 without ffprobe, so ffprobe 9.0 came from elsewhere. → Do not
  assume they match: use options that both versions have, and print both versions when something looks wrong.
  → 2026-12-25-phase0-test-page (seen on Windows).
- **ffmpeg reports success for a FLAC that is cut off, and the MP3 holds only part of the song.** → ffmpeg 6.1 (Ubuntu
  24.04, so also CI) does this even with `-xerror`; 4.2.3 and 9.0 stop with an error. → **Fixed:** the CLI refuses a
  FLAC whose result is more than a second shorter than the length it states; one that states none is not caught. Do not
  take ffmpeg's exit code as proof that a file is whole. → 2026-12-25-cli-local, 2026-12-25-wave-b-notes;
  `apps/cli/src/audio.ts` → `statedSeconds`.
- **With `NODE_USE_ENV_PROXY=1` and `HTTP_PROXY` set, a request to `http://127.0.0.1` still goes to the proxy after
  `http.setGlobalProxyFromEnv({})`.** → The call changes something only when its object names a proxy. A copy of
  `process.env` is not enough either: on Windows it no longer finds `Http_Proxy` under `http_proxy`, as the real one
  does. → **Fixed:** for a plain-http server the CLI names a placeholder proxy address of its own, with
  `no_proxy: '*'`, so no host is sent to it. A test for this counts the proxy's CONNECT requests too: `fetch` asks
  it for a tunnel. → 2026-12-25-integration (tried on Node 24.24.0, Windows); `apps/cli/src/remote.ts` → the
  `Remote` constructor.

## Worker and R2

- **A gitignored file in a Worker's assets folder is uploaded and public after a deploy.** → Wrangler skips only what
  an `.assetsignore` file lists; it does not read `.gitignore`. → Keep only public files in the assets folder, or list
  the others in `.assetsignore`. → 2026-12-25-phase0-test-page; `docs/device-tests/phase0/README.md` → What gets
  uploaded (Wrangler 4.177.0).
- **`EPERM: operation not permitted, rename`, on Windows.** → Windows refuses to rename a file over one that is
  open, even if it is only being read. → **Fixed** in the local storage backend: it queues JSON reads and writes per
  file, within one process, and never replaces a blob that is there. New code that replaces a file someone may be
  reading needs the same care. Not fixed for the sender's config file: two `lazylocal` commands that replace it at
  the same moment are not kept apart, and a review expects the same error there (not reproduced).
  → 2026-12-25-worker-api (review finding), `apps/worker/src/local.ts` → `oneAtATime`; 2026-12-25-integration
  (review finding), `apps/cli/src/config.ts` → `changeConfig`.
- **An AI agent runs `wrangler deploy`, and the account gets a `workers.dev` name nobody chose.** → When Wrangler
  finds the environment variable of an AI agent, it can register a missing subdomain without asking when it deploys a
  new Worker, and that name is in every share link. → Deploy with `lazylocal setup`, which gives Wrangler only the
  variables on a list. For a direct `wrangler deploy`, the owner opens Workers & Pages in the dashboard once before
  it. → 2026-12-25-cli-setup (read in the source of Wrangler 4.177.0, not tried); `apps/cli/src/wrangler.ts` →
  `wranglerEnv`.

## Page and iPhone

- **The share completed, but the songs are not in Spotify's Local Files.** → They were saved in another folder: Spotify
  lists by itself only what is in On My iPhone > Spotify, and the page cannot see where files went. → Save into
  On My iPhone > Spotify, or import the saved files by hand from Spotify's Local Files playlist.
  → `docs/device-tests/phase0-checklist.md` (2026-12-25, iOS 26.3).
- **The "does not scroll sideways" test passes, but at a large text size a song's title is gone.** → The title was
  squeezed to zero width beside its button, and that never makes the page wider. → **Fixed:** the button wraps below
  the text, and the test also checks how wide the text is and that the button does not cover it. Do the same for any
  new row with text beside a control. → 2026-12-25-web-page (review finding); `apps/web/src/style.css`,
  `apps/web/test/look.test.ts`.
- **The page's accessibility tests time out after 30 seconds, although nothing is wrong.** → The computer was too busy:
  once with two sets of browser tests at the same time, once with every other package's tests beside them. → Run
  `pnpm check`, which does one thing after the other. To run parts side by side, give `apps/web/test/look.test.ts` its
  own turn, and build the page once before: the Worker's and the CLI's `test` scripts rebuild it.
  → 2026-12-26-page-folder-help (seen twice, on Windows).
- **A panel with `backdrop-filter` is not blurred in a picture taken with Playwright's WebKit on Windows.** → That
  build says it supports the property (`CSS.supports` is true, and so is the computed style) but does not draw it.
  → Judge the look in Edge or Chrome (`channel: 'msedge'`) or on an iPhone, and keep WebKit for the tests.
  → 2026-12-26-glass-look (WebKit 27.2 next to Edge 159).
- **A test that reads the main button's colour passes here and fails on CI.** → The button is grey until the songs are
  ready, and CI is slower: the test read the grey. → Wait until the button is enabled before reading how it looks.
  → 2026-12-26-glass-look (the first CI run on the branch); that test no longer reads the button.
- **A long saved list never reaches the server, and "Record it now" fails each time.** → Browsers refuse a `keepalive`
  request with a body above 64 KiB, and one hash takes 67 bytes. → **Fixed:** the page posts at most 500 hashes at a
  time. Send anything that grows with the pack in parts. → 2026-12-27-apple-music (review finding, not seen in a
  browser); `apps/web/src/delivery.ts` → `HASHES_PER_POST`.
- **A download or a share sheet does not open, although the button was tapped.** → Browsers allow it only for a short
  time after the tap, and Safari is strict: work done between the tap and the call can use that time up. → **Fixed:**
  `HandOver.prepare` does everything slow before the button is enabled, and the tap only calls the function it gave
  back. If preparing fails, a button of its own does it again. → 2026-12-27-apple-music (review finding, not seen in a
  browser); `apps/web/src/hand-over.ts`.

## Agent tooling

- **A builder subagent cannot use Context7 or load a skill.** → A `tools:` line in a role file's frontmatter is an
  allowlist: it also removes the MCP tools and the Skill tool. → **Fixed:** the three builder role files have no
  `tools:` line and inherit everything. Give a role a `tools:` line only when it must be read-only.
  → 2026-12-25-setup (review finding); `.claude/agents/ll-*-builder.md`.
- **A script that replaces exact text stops half-way, with some files already changed.** → `pnpm format` ran since
  the text was read: Biome rewraps long calls and lists, so the text no longer matches. → Read the file again after
  formatting, and after a script that stopped, look at `git status` before running it again.
  → 2026-12-25-integration-notes (Notes for the hand-off).
- **A builder subagent in its own worktree does nothing for a long time.** → It waits for a permission prompt that
  nobody sees: the ask rules match words such as "wrangler" and "deploy" in any command, also a harmless one. → Do a
  task full of those words in the main session, or have a person watch the builder. → 2026-12-25-cli-setup;
  `.claude/settings.json` → `permissions.ask`.
- **A check failed, but the command line reported success, and the commit went ahead.** → In `pnpm lint | tail` the exit
  status is that of `tail`. → Run a check without a pipe; for less output, write it to a file and read the end of that.
  → 2026-12-25-readme (Notes for the hand-off): two commits on task branches with a line that was too long.
- **A recommendation about a new tool turned out to rest on a wrong fact.** → It was taken from the tool's product
  pages, and the release announcement said something else. → Read the announcement first, and have the second provider
  check the facts before the owner decides, not after. → 2026-12-25-phase4-gate (Notes for the hand-off).
