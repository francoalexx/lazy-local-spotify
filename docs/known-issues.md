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

## CLI and audio pipeline

- **`ffmpeg` and `ffprobe` report different versions on one machine.** → Another program can put its own old copy
  earlier on the PATH: ImageMagick brought ffmpeg 4.2.3 without ffprobe, so ffprobe 9.0 came from elsewhere. → Do not
  assume they match: use options that both versions have, and print both versions when something looks wrong.
  → 2026-12-25-phase0-test-page (seen on Windows).

## Worker and R2

- **A gitignored file in a Worker's assets folder is uploaded and public after a deploy.** → Wrangler skips only what
  an `.assetsignore` file lists; it does not read `.gitignore`. → Keep only public files in the assets folder, or list
  the others in `.assetsignore`. → 2026-12-25-phase0-test-page; `docs/device-tests/phase0/README.md` → What gets
  uploaded (Wrangler 4.177.0).

## Page and iPhone

- **The share completed, but the songs are not in Spotify's Local Files.** → They were saved in another folder: Spotify
  lists by itself only what is in On My iPhone > Spotify, and the page cannot see where files went. → Save into
  On My iPhone > Spotify, or import the saved files by hand from Spotify's Local Files playlist.
  → `docs/device-tests/phase0-checklist.md` (2026-12-25, iOS 26.3).

## Agent tooling

- **A builder subagent cannot use Context7 or load a skill.** → A `tools:` line in a role file's frontmatter is an
  allowlist: it also removes the MCP tools and the Skill tool. → **Fixed:** the three builder role files have no
  `tools:` line and inherit everything. Give a role a `tools:` line only when it must be read-only.
  → 2026-12-25-setup (review finding); `.claude/agents/ll-*-builder.md`.
