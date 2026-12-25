#!/usr/bin/env node
// PreToolUse hook for the read-only helper roles in .claude/agents/ (ll-scope-reviewer, ll-contract-guard,
// ll-fresh-installer). Claude Code runs it before every tool call of those helpers, with the hook JSON on stdin.
// Exit 0 = allow. Exit 2 = block (stderr goes back to the agent). Unreadable input or an unknown mode is blocked.
//
// Usage: node scripts/agent-guard.mjs <mode>
//
//   git-read (ll-scope-reviewer): a shell call must be one plain `git diff|log|show|status` command
//            (optional `-C <path>`). Nothing chained, no redirects, no --output, --ext-diff or --textconv.
//   check    (ll-contract-guard): a shell call must be one plain command: the git reads above, or
//            `pnpm [--filter <name> | -F <name> | -r] check|lint|typecheck|test` without flags that write
//            (--write, --fix, -u, --update, --output).
//   install  (ll-fresh-installer): the shell is open, except for git commands that change history or the
//            working tree, wrangler deploy / secret / r2 / login / publish (however it is started),
//            `lazylocal setup` (it creates cloud resources) and anything that names a secrets file.
//
// In every mode: the Write, Edit, MultiEdit and NotebookEdit tools are blocked, and so is reading a secrets file
// (.env, .env.*, .dev.vars, .dev.vars.*) with Read or Grep or naming one in a shell command.
//
// The guard matches words, not actions. A harmless command that only mentions a blocked word is blocked too.
// That is intended: the helper stops and reports it instead of rewording the command.
// Tests: node --test scripts/agent-guard.test.mjs
import { readFileSync, writeSync } from 'node:fs';

const MODES = ['git-read', 'check', 'install'];
const WRITE_TOOLS = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'];
const SHELL_TOOLS = ['Bash', 'PowerShell'];

// A path that ends in a secrets file name, e.g. `.env`, `apps/worker/.dev.vars`, `.env.local`.
const SECRETS_PATH = /(^|\/)\.(env|dev\.vars)(\.[^/]*)?$/i;
// A secrets file name anywhere in a shell command. `process.env` and `.envrc` do not match.
const SECRETS_MENTION = /(^|[\s/\\'"=:(,])\.(env|dev\.vars)(?![\w-])/i;

// Chaining, pipes, redirects, command substitution, more than one line.
const NOT_PLAIN = /[;&|<>`\n\r]|\$\(/;
const GIT_READ = /^\s*git\s+(?:-C\s+(?:"[^"]*"|'[^']*'|\S+)\s+)?(?:diff|log|show|status)(?:\s|$)/;
const GIT_READ_BAD_FLAG = /--output|--ext-diff|--textconv/;

const PNPM_CHECK =
  /^\s*pnpm\s+(?:(?:--filter(?:=|\s+)\S+|-F\s+\S+|-r|--recursive)\s+)*(?:run\s+)?(?:check|lint|typecheck|test)(?:\s+(.*))?$/;
const PNPM_BAD_FLAG = /(^|\s)(--write|--fix\S*|--unsafe|-u|--update\S*|--output\S*)(\s|=|$)/;

// Options that may sit between `git` and its subcommand, e.g. `git -C ../x commit`.
const GIT_OPTIONS = String.raw`(?:(?:-[cC]\s+(?:"[^"]*"|'[^']*'|\S+)|--[\w-]+(?:=\S+)?)\s+)*`;
const GIT_WRITE_VERBS =
  'push|commit|reset|checkout|switch|stash|merge|rebase|rm|restore|clean|pull|add|tag|worktree';
const GIT_WRITE = new RegExp(String.raw`\bgit\s+${GIT_OPTIONS}(${GIT_WRITE_VERBS})(?![\w-])`, 'i');
const GIT_BRANCH_DELETE = new RegExp(
  String.raw`\bgit\s+${GIT_OPTIONS}branch\s[^;&|\n]*?(-d|-D|--delete)(\s|$)`,
);
const WRANGLER_CLOUD = /\bwrangler\b[^;&|\n]*?\b(deploy|secret|r2|login|publish)\b/i;
const LAZYLOCAL_SETUP = /\blazylocal\b[^;&|\n]*?\ssetup(\s|$)/i;

function block(why) {
  writeSync(2, `Blocked by scripts/agent-guard.mjs (${mode}): ${why}\n`);
  process.exit(2);
}

function gitReadProblem(command) {
  if (NOT_PLAIN.test(command)) return 'one plain command: no chaining, pipes, redirects or $(...)';
  if (!GIT_READ.test(command)) return 'only git diff / log / show / status';
  const flag = command.match(GIT_READ_BAD_FLAG);
  if (flag) return `${flag[0]} is not allowed`;
  return null;
}

function checkProblem(command) {
  if (NOT_PLAIN.test(command)) return 'one plain command: no chaining, pipes, redirects or $(...)';
  if (GIT_READ.test(command)) return gitReadProblem(command);
  const pnpm = command.match(PNPM_CHECK);
  if (!pnpm) {
    return 'only git diff / log / show / status, or pnpm [--filter <name>] check | lint | typecheck | test';
  }
  const flag = (pnpm[1] || '').match(PNPM_BAD_FLAG);
  if (flag) return `${flag[2]} would write files; this helper only reads`;
  return null;
}

function installProblem(command) {
  const gitWrite = command.match(GIT_WRITE) || command.match(GIT_BRANCH_DELETE);
  if (gitWrite) return `"${gitWrite[0].trim()}" changes git history or the working tree`;
  const wrangler = command.match(WRANGLER_CLOUD);
  if (wrangler)
    return `"wrangler ${wrangler[1]}" touches a Cloudflare account; report the step as NOT RUN`;
  if (LAZYLOCAL_SETUP.test(command)) {
    return '"lazylocal setup" creates cloud resources; report the step as NOT RUN';
  }
  return null;
}

function shellProblem(command) {
  const secret = command.match(SECRETS_MENTION);
  if (secret)
    return `the command names a secrets file (${secret[0].trim()}); helpers never read or copy them`;
  if (mode === 'git-read') return gitReadProblem(command);
  if (mode === 'check') return checkProblem(command);
  return installProblem(command);
}

function readProblem(args) {
  for (const key of ['file_path', 'path', 'glob']) {
    const value = String(args[key] || '').replace(/\\/g, '/');
    if (SECRETS_PATH.test(value)) return `${value} is a secrets file`;
  }
  return null;
}

const mode = process.argv[2];
if (!MODES.includes(mode)) block(`unknown mode (expected one of: ${MODES.join(', ')})`);

let input;
try {
  input = JSON.parse(readFileSync(0, 'utf8'));
} catch {
  block('could not read the hook input');
}
if (input === null || typeof input !== 'object') block('could not read the hook input');

const tool = String(input.tool_name || '');
const args = input.tool_input && typeof input.tool_input === 'object' ? input.tool_input : {};

let problem = null;
if (WRITE_TOOLS.includes(tool)) {
  problem = `${tool} is not allowed: this helper changes no files`;
} else if (SHELL_TOOLS.includes(tool)) {
  problem = shellProblem(String(args.command || ''));
} else if (tool === 'Read' || tool === 'Grep') {
  problem = readProblem(args);
}

if (problem) block(problem);
process.exit(0);
