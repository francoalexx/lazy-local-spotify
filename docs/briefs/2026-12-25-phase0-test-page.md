# 2026-12-25-phase0-test-page: a throwaway page for the seven Phase 0 iPhone tests

**Surface:** docs (`docs/device-tests/`), plus one `.gitignore` line

**Risk:** deploy. The page is meant to be deployed, but this task only prepares that. The owner approves and runs it.

## In scope

- `docs/device-tests/phase0/public/`: a plain static page (HTML, CSS, JS) for a phone. Share batches of 1, 5, 20 and 50
  files at two sizes (about 1 MB and about 8 MB each), the same-filename pair, the four ID3 version and art size
  combinations, and a zip download. Preparing and sharing are separate taps. Every outcome goes to an on-page log.
- `docs/device-tests/phase0/generate.mjs` and `verify.mjs`: make every test file with ffmpeg in a gitignored folder,
  then check them with ffprobe.
- `docs/device-tests/phase0-checklist.md`: steps, blank results and the gate decision, for the owner to fill in.
- `docs/device-tests/phase0/wrangler.jsonc` and `README.md`: the deploy and its removal, prepared and not run.
- `.gitignore`: the generated folder.

## Out of scope

- `packages/`, `apps/`, `.github/`, `docs/plan.md`, `AGENTS.md`, `CONTEXT.md` and the root tooling config.
- Any deploy, Cloudflare login or cloud resource. Any product code.
- Committing audio, zip or image files.

## Done when

- [x] `node docs/device-tests/phase0/generate.mjs` makes every file and its checks pass, also when run twice.
- [x] Without ffmpeg on the PATH, the generator says so and how to fix it.
- [x] The page works at phone width with the share call stubbed: completed, aborted and failed are all logged.
- [x] Served locally by Wrangler, the audio is reachable, and the config and scripts are not.
- [x] The checklist covers the seven tests in `docs/plan.md` and the gate, with measured sizes only.
- [x] `git status` shows no audio, zip or image file.
- [x] `pnpm check` passes

## Notes for the hand-off

- Not tested: Safari on a real iPhone, and the deploy and delete commands (documented only, never run). The page was
  driven in headless Edge at 390 px with `navigator.share` stubbed. The generator ran on Windows only, with ffmpeg
  4.2.3 and 9.0.
- `ll-scope-reviewer`: 2 findings. No automated tests for the page or the scripts: accepted, because they are thrown
  away after Phase 0 and `verify.mjs` checks the files they make. Cross-provider review by Codex: 8 findings, all fixed
  by the main session, which then regenerated the files and repeated the stubbed browser run (all three outcomes).
