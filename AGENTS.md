# Lazy Local: rules for every agent

Shared rules for every coding agent in this repo: Claude Code, Codex, Antigravity or any other. This file is the
single source of truth. `CLAUDE.md` imports it (`@AGENTS.md`) and adds only what is specific to Claude Code.
Change shared rules here, not in `CLAUDE.md`.

## What this is
Lazy Local lets one person share their own audio files privately with someone who only has an iPhone, so the files
end up in Spotify's Local Files on that phone and play offline. The sender runs one command (`lazylocal send`); the
recipient taps one link, and a web page hands the new tracks to the iPhone share sheet. For Apple Music, the recipient
opens the same link on a Mac or a Windows PC. It is general-use, self-hosted software: anyone deploys their own copy to
their own Cloudflare account (one Worker, one R2 bucket).
It is not affiliated with Spotify, and "Spotify" stays out of the product name, package names and domain.
Design, data contracts and phases: `docs/plan.md`. Task routing: `CONTEXT.md`.

## Map
- `docs/plan.md`: the design, the data contracts, the phases and what is out of scope.
- `docs/hosted-plan.md`: the design of the hosted version (accounts, artist pages, private libraries). Not built yet.
- `packages/contracts/` (`@lazylocal/contracts`): schemas and JSON fixtures shared by the three apps.
- `apps/cli/` (`@lazylocal/cli`): the sender's `lazylocal` command (scan, probe, transcode, tag, hash, upload, links).
- `apps/worker/` (`@lazylocal/worker`): the API routes and the storage backends (R2, local folder).
- `apps/web/` (`@lazylocal/web`): the recipient page.
- `docs/glass-look.md`: how the page looks and why, and the preview (`apps/web/preview/`).
- `docs/briefs/`: one brief per task, copied from `docs/briefs/TEMPLATE.md`.
- `docs/device-tests/`: results of tests on a real iPhone. `docs/known-issues.md`: things that bit us before.
- `.claude/agents/`: one role file per subagent. `.claude/skills/<name>/SKILL.md`: the project skills.
- `.agents/skills/`: generated pointer files for Codex and Antigravity. Never edit them by hand.
- `scripts/sync-agent-skills.mjs`: generates and checks `.agents/skills/`.
- `scripts/agent-guard.mjs`: the hook that keeps the read-only roles read-only (`agent-guard.test.mjs` tests it).
- `scripts/check-md-width.mjs`: the check that Markdown is wrapped at 120 columns (`check-md-width.test.mjs` tests it).
- `package.json`, `pnpm-workspace.yaml` (shared versions in `catalog`), `tsconfig.base.json`, `biome.json`: the
  root tooling.
- `.claude/settings.json`: Claude Code permissions. `t3.json`: T3 Code project scripts.

## Non-negotiables
1. **Every commit is public.** The repo is private only until the owner publishes it. No secrets, personal names,
   personal domains or machine paths in code, docs, fixtures, tests or commit messages. Secrets live only in `.env`,
   `.env.*`, `.dev.vars` and `.dev.vars.*` (gitignored). Agents never read or commit those files. Example config
   files are named `example.env` and `example.dev.vars`, so they can be committed and read.
2. **Nothing is tied to one user.** No sender, recipient, host or domain is hard-coded. They come from a config file
   and Worker settings.
3. **No cloud action without an OK.** Never deploy, log in to Cloudflare, create a cloud resource or run
   `wrangler deploy`, `wrangler secret`, `wrangler r2` or `lazylocal setup` (it does all three) without the owner's
   explicit OK in the current session. An OK covers that one action. Helpers never do any of this.
4. **Contracts are frozen.** `packages/contracts` is what lets three builders work at once. A contract change is its
   own task that starts there (`ecc-change-impact` before, `ll-contract-guard` after), never a side effect of a
   builder task.
5. **One task = one brief.** Stay in its scope. No drive-by refactors or reformatting.
6. **The plan is the design.** If `docs/plan.md` looks wrong or out of date, say so and stop on that point. Do not
   silently change the design. The plan's "Out of scope" list stays out.
7. **Scripts do mechanical work; Markdown holds judgment.** Do not hand-run what a script does.
8. **Context7 before library code.** Before writing code or config against any library, framework, SDK or CLI, look
   up its current docs with Context7. Versions and options move; do not rely on memory. If it could not be checked,
   say so in the hand-off.

## How agents work here
The main session plans, splits the work, integrates the results and talks to the owner. Each role is defined once,
in `.claude/agents/<role>.md`:

| Role | Does | Writes? |
|---|---|---|
| `ll-cli-builder`, `ll-worker-builder`, `ll-web-builder` | One package each, each in its own worktree, in parallel | Yes |
| `ll-contract-guard` | After a contract change: schemas, fixtures and all three consumers still agree | No |
| `ll-scope-reviewer` | The branch's diff against its brief | No |
| `ll-fresh-installer` | Follows the README from scratch in a clean checkout; reports where it got stuck | No tracked file |

- Builders can run in parallel only because contracts are frozen first. A builder that needs a contract change stops
  and reports it (non-negotiable 4).
- **Other providers use the same file.** Claude Code loads the role files as subagents. An agent that cannot load
  `.claude/agents/` (Codex, Antigravity, any other) is told to read `.claude/agents/<role>.md` in full and follow it
  as its checklist. One definition per role, whatever the provider.
- **The guard is Claude Code only.** Each read-only role's frontmatter runs `scripts/agent-guard.mjs <mode>` as a
  PreToolUse hook: `git-read` (`ll-scope-reviewer`: one plain `git diff|log|show|status` command), `check`
  (`ll-contract-guard`: the same git reads plus one plain `pnpm check|lint|typecheck|test` command), `install`
  (`ll-fresh-installer`: shell allowed, but git is read-only, `wrangler` is limited to `dev` and `types`, and there
  is no `lazylocal setup` and no secrets file). It matches words, not actions, and it is not a wall: other agents
  have no hook, and every agent treats the limits written in the role file as rules.
- **Cross-provider review.** Every diff is reviewed, read-only, by a different provider than the one that built it:
  if Claude built it, Codex or another provider reviews, and the other way round. If no second provider is
  available, write "cross-provider review: not run" in the hand-off. Never skip it silently.
- **A helper's report is a draft.** Before accepting it or telling the owner something passed, the main session
  re-runs the cheap checks itself: `pnpm check`, `git status`, `node scripts/sync-agent-skills.mjs --check`.
- End of every task, also when stopping part-way: run the `ll-reflect` skill. Known pitfalls: `docs/known-issues.md`.

## Skills
- Skills are plain Markdown in `.claude/skills/<name>/SKILL.md`: `ll-reflect` (end of every task), `ll-land` (when a
  finished task is ready to land on `main`) and `ecc-change-impact` (before any contract change, and again after it
  to compare the plan with the diff). An agent that cannot load Claude Code skills reads that file and follows it.
- **Start matching skills yourself.** When a task fits a row of `CONTEXT.md` → "Skills that start by themselves",
  load that skill without waiting to be asked.
- Codex and Antigravity find the skills through `.agents/skills/`. Edit the originals in `.claude/skills/`, then run
  `node scripts/sync-agent-skills.mjs` after changing the skill list, a name or a description; `--check` verifies
  the entries. When removing or renaming a skill, delete its old entry too.

## Git workflow (light)
No mandatory pull request. Slug: `YYYY-MM-DD-short-name`. Branch: `task/<slug>`.

**Start of every task**
1. `git status`. If there is uncommitted work that is not yours, do not stash, reset or discard it: say so and ask.
2. Branch from an up-to-date `main`: `git switch main`, `git pull --ff-only`, `git switch -c task/<slug>`.
3. Write the brief: copy `docs/briefs/TEMPLATE.md` to `docs/briefs/<slug>.md` and fill in Surface, Risk, In scope,
   Out of scope and Done when.

**End of every task (also when stopping part-way)**
1. `pnpm check`, then commit on the task branch with the slug in the message.
2. Review: `ll-scope-reviewer` on the diff, plus the cross-provider review. Fix what they find, or list it.
3. Go through "Before you say you're done" below, and commit what it changed.
4. Land on `main`, from the task branch: `git fetch origin`, `git merge origin/main`, `pnpm install`, `pnpm check`,
   commit whatever that left uncommitted, `git push -u origin HEAD` (when stopping part-way: push even if the check
   fails, stop here, and say what is left), run CI on the branch (`gh workflow run ci.yml --ref task/<slug>`), and
   once that run passes for the commit you are about to land, `git push origin HEAD:main`. Rejected as not a
   fast-forward: another task landed first, so repeat from the fetch. Any other rejection: stop and report. A
   `pnpm-lock.yaml` conflict in the merge: `pnpm install` rebuilds it from both sides; read its diff, then
   `git add` it. Last, when `main` has the commit: `git switch main` and `git pull --ff-only`.
5. Finish with a clean `git status`.

A finished task lands with the `ll-land` skill: it holds the order and the checks for steps 2 to 5. Never
force-push, and never rewrite `main`'s history.

## Commands (run from the repo or worktree root)
Toolchain: pnpm workspaces, Node 24, TypeScript, Vitest (Playwright for the page), and Biome for lint and format. pnpm
downloads Node 24 through `devEngines.runtime` in the root `package.json`, so `pnpm` scripts run on Node 24 even if
the machine's own Node is older. The `node scripts/…` commands and the guard hook use the `node` on your PATH (22 or
newer).
- `pnpm install`: install everything (once per checkout or worktree).
- `pnpm lint`: the Markdown width check (`scripts/check-md-width.mjs`), then Biome's lint and format check.
  `pnpm format`: write Biome's fixes.
- `pnpm --filter @lazylocal/web exec playwright install webkit`: the browser for the page's tests and the CLI's
  end-to-end test. Once per machine, and again when the Playwright version changes. The CLI's tests need `ffmpeg` and
  `ffprobe` on the PATH.
- `pnpm typecheck`: TypeScript in every package. `pnpm test`: the test tables in `scripts/`, then every package's tests:
  Vitest (the Worker's run inside the Workers runtime and in Node, locally), and Playwright for the page. The Worker's
  and the CLI's tests build the page first, so do not run them while the page's tests are running.
- `pnpm check`: lint + typecheck + test. `pnpm dev`: the page's Vite dev server.
- `pnpm --filter @lazylocal/web look`: every screen of the page with made-up songs, for this computer and a phone on the
  same Wi-Fi. It builds once: restart it after a change.
- `pnpm lazylocal <command>`: the sender's command, from source. `pnpm lazylocal serve` runs the API and the built
  page on this computer, with no Cloudflare account (README → Try the whole flow on one computer).
- One package: `pnpm --filter @lazylocal/cli test` (same for `@lazylocal/contracts`, `@lazylocal/worker` and
  `@lazylocal/web`).
- Skills: `node scripts/sync-agent-skills.mjs` (generate), `node scripts/sync-agent-skills.mjs --check` (verify).
- TypeScript runs unbuilt: `@lazylocal/contracts` exports its source, relative imports end in `.ts`, and only
  erasable syntax is allowed (no enums, namespaces or parameter properties). A new shared tool version goes in the
  `catalog`. Biome does not format Markdown: wrap it at 120 columns by hand (`pnpm lint` checks the
  width; a table row, a frontmatter line and a line in a code block may be wider).

## Before you say you're done
1. `pnpm check` passes. Report the real result: a failing or skipped step is named as such.
2. If skills changed: `node scripts/sync-agent-skills.mjs --check` passes.
3. If a contract changed: `ll-contract-guard` ran, and its findings are fixed or listed.
4. `ll-scope-reviewer` and the cross-provider review ran, or each is named as "not run" with the reason.
5. `git status` shows only the intended files, and none of the secrets files.
6. The diff has no personal names, personal domains or machine paths.
7. Run `ll-reflect`.
8. End with the list of changed files, one line of reason each, plus anything you skipped.

## Running under T3 Code
These rules apply whichever agent T3 Code is running. `t3.json` is committed and holds relative commands only.
- **Project scripts:** Setup Worktree = `pnpm install` (runs by itself when T3 creates a worktree), Dev =
  `pnpm dev`, Lint = `pnpm lint`, Test = `pnpm test`.
- **Worktree thread:** the thread's branch stands in for `task/<slug>`. Never check out `main` there (it is checked out
  in the main checkout), and give reviewers `origin/main` as the base. Instead of start step 2: `git fetch origin`,
  `git merge --ff-only origin/main`. End step 4 is the same, with the thread's branch as the CI ref, except for
  its last sentence: there is no `git switch main` here, and the main checkout catches up with `git pull --ff-only`.
- **Local thread:** all local threads share one checkout. Do not switch branches while another thread may be
  working; ask first. Nothing enforces this: it is a rule, not a guard.
- `pnpm install` runs per worktree. Vite takes the next free port when 5173 is busy: read the port from its output.
- Use T3's delegate tool for the cross-provider review, and tell a delegate to read and follow its role file.
