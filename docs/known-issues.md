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

## CLI and audio pipeline

_No entries yet._

## Worker and R2

_No entries yet._

## Page and iPhone

_No entries yet._

## Agent tooling

- **A builder subagent cannot use Context7 or load a skill.** → A `tools:` line in a role file's frontmatter is an
  allowlist: it also removes the MCP tools and the Skill tool. → **Fixed:** the three builder role files have no
  `tools:` line and inherit everything. Give a role a `tools:` line only when it must be read-only.
  → 2026-12-25-setup (review finding); `.claude/agents/ll-*-builder.md`.
