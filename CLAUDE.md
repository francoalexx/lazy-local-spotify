@AGENTS.md

## Claude Code only
- **Roles.** The files in `.claude/agents/` load natively as subagents: `ll-cli-builder`, `ll-worker-builder`,
  `ll-web-builder`, `ll-contract-guard`, `ll-scope-reviewer`, `ll-fresh-installer`. Claude Code reads them at session
  start, so a new or renamed role works only after a restart. Until then, give its file to a subagent as its brief.
- **Guard.** Each read-only role's frontmatter runs `scripts/agent-guard.mjs <mode>` as a PreToolUse hook through
  `$CLAUDE_PROJECT_DIR` (modes: AGENTS.md → How agents work here). When it blocks: stop and report what it said.
  Never reword, split or script around a block.
- **Settings.** `.claude/settings.json` denies the Read tool (and plain shell reads such as `cat`) on `.env`,
  `.env.*`, `.dev.vars` and `.dev.vars.*`, and makes Claude Code ask before a `wrangler … deploy`, `wrangler … secret`,
  `wrangler … r2` or `lazylocal setup` command, in Bash and PowerShell. The patterns match words, so a command that
  only mentions them prompts too, and they are not a wall: non-negotiables 1 and 3 still apply. Ask the owner
  first; do not just wait for the prompt.
- **Skills** in `.claude/skills/` (`ll-reflect`, `ll-land`, `ecc-change-impact`) load with the Skill tool.
- **Context7** is an MCP server here: resolve the library id first, then query its docs (non-negotiable 8).
- **Parallel builders** each need their own worktree: use the Agent tool's worktree isolation, or T3 worktree
  threads. Never run two builders in one checkout.
