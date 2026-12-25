#!/usr/bin/env node
// PreToolUse hook for the read-only helper roles in .claude/agents/ (ll-scope-reviewer, ll-contract-guard,
// ll-fresh-installer). Claude Code runs it before every tool call of those helpers, with the hook JSON on stdin.
// Exit 0 = allow. Exit 2 = block (stderr goes back to the agent). Unreadable input or an unknown mode is blocked.
//
// Usage: node scripts/agent-guard.mjs <mode>
//
//   git-read (ll-scope-reviewer): a shell call must be one plain `git diff|log|show|status` command
//            (optional `-C <path>` and `--no-pager`). Nothing chained, no redirects, no --output, --ext-diff,
//            --textconv or --no-index. In PowerShell, no ( ) { } either: a subexpression runs a command.
//   check    (ll-contract-guard): a shell call must be one plain command: the git reads above, or
//            `pnpm [--filter <name> | -F <name> | -r] check|lint|typecheck|test` without flags that write
//            (--write, --fix, -u, --update, --output) and without quotes or escapes after the script name.
//   install  (ll-fresh-installer): the shell is open, with these exceptions:
//            - git: only diff, log, show, status, rev-parse, ls-files, describe and version.
//            - wrangler (and wrangler2): only `dev` without --remote, `types`, `help`, --version and --help.
//            - the `cf` CLI, and package scripts named `deploy` or `publish`.
//            - `lazylocal setup` (it creates cloud resources).
//            Shell file edits (rm, redirects, sed -i, formatters) stay open on purpose: an install and a build
//            must be able to write. The role file forbids them, and the checkout is a throwaway clone.
//
// In every mode: the Write, Edit, MultiEdit and NotebookEdit tools are blocked, and so is a secrets file
// (.env, .env.*, .dev.vars, .dev.vars.*) named in a shell command or in the path or glob of Read or Grep. A
// wildcard, quote or escape that could expand to one of those names counts (.en*, .e""nv, *.vars). The example
// config files `example.env` and `example.dev.vars` are not secrets.
//
// The guard matches words, not actions. A harmless command that only mentions a blocked word is blocked too.
// That is intended: the helper stops and reports it instead of rewording the command. It is also not a sandbox:
// a command built to hide what it does (a variable, printf, a script file) gets past it.
// Tests: node --test scripts/agent-guard.test.mjs
import { readFileSync, writeSync } from 'node:fs';

const MODES = ['git-read', 'check', 'install'];
const WRITE_TOOLS = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'];
const SHELL_TOOLS = ['Bash', 'PowerShell'];

const QUOTES = /["'`]/g;
const QUOTES_AND_ESCAPES = /["'`\\]/g;

// --- Secrets files -----------------------------------------------------------------------------------------

const SECRET_NAMES = ['.env', '.dev.vars'];
const SECRET_EXACT = /^\.(env|dev\.vars)(\..*)?$/;
const WILDCARD = /[*?[]/;
// What separates one path piece or shell word from the next.
const PIECE_SEPARATORS = /[\s/{},=:();&|<>]+/;

// Turns a shell glob into a RegExp. Returns null when it cannot (the caller then blocks).
function globToRegExp(glob) {
  let source = '';
  for (let i = 0; i < glob.length; i++) {
    const char = glob[i];
    if (char === '*') {
      source += '.*';
    } else if (char === '?') {
      source += '.';
    } else if (char === '[') {
      const end = glob.indexOf(']', i + 1);
      if (end === -1) {
        source += '\\[';
      } else {
        source += `[${glob.slice(i + 1, end).replace(/^!/, '^')}]`;
        i = end;
      }
    } else {
      source += char.replace(/[.+^$|\]\\]/g, '\\$&');
    }
  }
  try {
    return new RegExp(`^${source}$`);
  } catch {
    return null;
  }
}

function isSecretsPiece(raw) {
  const piece = raw.replace(QUOTES, '').toLowerCase();
  if (piece.length < 2) return false;
  const wildcardAt = piece.search(WILDCARD);
  if (wildcardAt === -1) {
    // The name itself, or the start of one (`.e`, `.dev.va`): brace expansion or a variable can finish it.
    return SECRET_EXACT.test(piece) || SECRET_NAMES.some((name) => name.startsWith(piece));
  }
  if (/^\*+$/.test(piece)) return false;
  const literal = piece.slice(0, wildcardAt);
  if (literal === '') {
    if (/env|vars/.test(piece)) return true;
  } else if (SECRET_NAMES.some((name) => name.startsWith(literal) || literal.startsWith(name))) {
    return true;
  }
  const pattern = globToRegExp(piece);
  return pattern === null || SECRET_NAMES.some((name) => pattern.test(name));
}

// The first piece of `text` that names a secrets file or could expand to one, or null.
function secretsMention(text) {
  // A backslash is a path separator on Windows and an escape in a POSIX shell, so both readings are checked.
  const readings = [text.replace(/\\/g, '/'), text.replace(/\\/g, '')];
  for (const reading of readings) {
    const hit = reading.split(PIECE_SEPARATORS).find(isSecretsPiece);
    if (hit) return hit;
  }
  return null;
}

// --- One plain command (git-read and check) ----------------------------------------------------------------

// Chaining, pipes, redirects, command substitution, more than one line.
const NOT_PLAIN = /[;&|<>`\n\r]|\$\(/;
// PowerShell also runs what sits inside ( ), @( ) and { }.
const NOT_PLAIN_POWERSHELL = /[;&|<>`\n\r(){}]|\$\(/;
const GIT_READ =
  /^\s*git\s+(?:(?:-C\s+(?:"[^"]*"|'[^']*'|\S+)|--no-pager)\s+)*(?:diff|log|show|status)(?:\s|$)/;
// Flags that write a file, run another program or read any file on disk. git accepts unambiguous short forms.
const GIT_READ_BAD_FLAG = /--outpu|--ext(?:-\w*)?(?![\w-])|--textc|--no-in(?!dent)/;

const PNPM_CHECK =
  /^\s*pnpm\s+(?:(?:--filter(?:=|\s+)\S+|-F\s+\S+|-r|--recursive)\s+)*(?:run\s+)?(?:check|lint|typecheck|test)(?:\s+(.*))?$/;
const PNPM_BAD_FLAG = /(^|\s)(--write|--fix\S*|--unsafe|-u|--update\S*|--output\S*)(\s|=|$)/;

function plainProblem(tool, command) {
  const notPlain = tool === 'PowerShell' ? NOT_PLAIN_POWERSHELL : NOT_PLAIN;
  if (!notPlain.test(command)) return null;
  return tool === 'PowerShell'
    ? 'one plain command: no chaining, pipes, redirects, $(...), ( ) or { }'
    : 'one plain command: no chaining, pipes, redirects or $(...)';
}

function gitReadProblem(tool, command) {
  const notPlain = plainProblem(tool, command);
  if (notPlain) return notPlain;
  if (!GIT_READ.test(command)) return 'only git diff / log / show / status';
  const flag = command.replace(QUOTES_AND_ESCAPES, '').match(GIT_READ_BAD_FLAG);
  if (flag) return `${flag[0]} is not allowed`;
  return null;
}

function checkProblem(tool, command) {
  const notPlain = plainProblem(tool, command);
  if (notPlain) return notPlain;
  if (GIT_READ.test(command)) return gitReadProblem(tool, command);
  const pnpm = command.match(PNPM_CHECK);
  if (!pnpm) {
    return 'only git diff / log / show / status, or pnpm [--filter <name>] check | lint | typecheck | test';
  }
  const tail = pnpm[1] || '';
  if (/["'`\\]/.test(tail)) return 'no quotes or escapes after the script name';
  const flag = tail.match(PNPM_BAD_FLAG);
  if (flag) return `${flag[2]} would write files; this helper only reads`;
  return null;
}

// --- install -----------------------------------------------------------------------------------------------

const SEGMENT_SEPARATORS = /[;&|\n\r(){}]+/;
const GIT_ALLOWED = [
  'diff',
  'log',
  'show',
  'status',
  'rev-parse',
  'ls-files',
  'describe',
  'version',
];
const GIT_VALUE_FLAGS = ['-C', '-c'];
const WRANGLER_ALLOWED = ['dev', 'types', 'help'];
const WRANGLER_VALUE_FLAGS = ['--config', '-c', '--cwd', '--env', '-e', '--env-file'];
const PACKAGE_MANAGERS = ['pnpm', 'npm', 'yarn', 'bun'];
const PACKAGE_MANAGER_VALUE_FLAGS = ['--filter', '-F', '-C', '--dir', '--prefix', '--cwd'];
// Words that may stand in front of the program a segment really runs.
const WRAPPERS = [
  ...PACKAGE_MANAGERS,
  'npx',
  'bunx',
  'exec',
  'dlx',
  'run',
  'sudo',
  'command',
  'env',
  'time',
  'bash',
  'sh',
  'zsh',
  'pwsh',
  'powershell',
  'cmd',
];

function tokensOf(segment) {
  return segment
    .split(/\s+/)
    .map((token) => token.replace(QUOTES, ''))
    .filter(Boolean);
}

// `tools\Git.EXE` -> `git`, `wrangler@latest` -> `wrangler`, `node_modules/.bin/wrangler.cmd` -> `wrangler`.
function programName(token) {
  const base = token.toLowerCase().split(/[/\\]/).pop();
  return base.replace(/\.(exe|cmd|ps1|bat)$/, '').replace(/(?<=.)@.*$/, '');
}

// True when the token runs one of `names`, also when a POSIX escape hides it (`g\it`).
function runs(token, names) {
  return (
    names.includes(programName(token)) || names.includes(programName(token.replace(/\\/g, '')))
  );
}

// The first token after `start` that is not an option (or the value of one), lower-cased, or undefined.
function subcommandAfter(tokens, start, valueFlags, skipWords = []) {
  let i = start + 1;
  while (i < tokens.length) {
    if (tokens[i].startsWith('-')) i += valueFlags.includes(tokens[i]) ? 2 : 1;
    else if (skipWords.includes(tokens[i])) i += 1;
    else break;
  }
  return tokens[i]?.toLowerCase();
}

function gitProblem(tokens) {
  for (let i = 0; i < tokens.length; i++) {
    if (!runs(tokens[i], ['git'])) continue;
    const subcommand = subcommandAfter(tokens, i, GIT_VALUE_FLAGS);
    if (subcommand !== undefined && !GIT_ALLOWED.includes(subcommand)) {
      return `"git ${subcommand}" is not allowed: only git ${GIT_ALLOWED.join(' / ')}`;
    }
  }
  return null;
}

function wranglerProblem(tokens) {
  for (let i = 0; i < tokens.length; i++) {
    if (!runs(tokens[i], ['wrangler', 'wrangler2'])) continue;
    const subcommand = subcommandAfter(tokens, i, WRANGLER_VALUE_FLAGS);
    if (subcommand === undefined) continue;
    if (!WRANGLER_ALLOWED.includes(subcommand)) {
      return `"wrangler ${subcommand}" can touch a Cloudflare account; report the step as NOT RUN`;
    }
    if (
      subcommand === 'dev' &&
      tokens.some((token) => token.toLowerCase().startsWith('--remote'))
    ) {
      return '"wrangler dev --remote" runs against a Cloudflare account; report the step as NOT RUN';
    }
  }
  return null;
}

function packageScriptProblem(tokens) {
  for (let i = 0; i < tokens.length; i++) {
    if (!runs(tokens[i], PACKAGE_MANAGERS)) continue;
    const script = subcommandAfter(tokens, i, PACKAGE_MANAGER_VALUE_FLAGS, ['run', 'run-script']);
    if (script === 'deploy' || script === 'publish') {
      return `"${programName(tokens[i])} ${script}" deploys or publishes; report the step as NOT RUN`;
    }
  }
  return null;
}

function cfProblem(tokens) {
  let i = 0;
  while (
    i < tokens.length &&
    (tokens[i].startsWith('-') ||
      tokens[i] === '/c' ||
      /^[A-Za-z_]\w*=/.test(tokens[i]) ||
      runs(tokens[i], WRAPPERS))
  ) {
    i += 1;
  }
  if (i < tokens.length && runs(tokens[i], ['cf'])) {
    return 'the "cf" CLI acts on a Cloudflare account; report the step as NOT RUN';
  }
  return null;
}

function installProblem(command) {
  for (const segment of command.split(SEGMENT_SEPARATORS)) {
    const tokens = tokensOf(segment);
    const problem =
      gitProblem(tokens) ||
      wranglerProblem(tokens) ||
      packageScriptProblem(tokens) ||
      cfProblem(tokens);
    if (problem) return problem;
  }
  const words = tokensOf(command).map((token) => token.toLowerCase());
  if (words.includes('setup') && /lazylocal|apps[/\\]cli/i.test(command)) {
    return '"lazylocal setup" creates cloud resources; report the step as NOT RUN';
  }
  return null;
}

// --- Entry point -------------------------------------------------------------------------------------------

function block(why) {
  writeSync(2, `Blocked by scripts/agent-guard.mjs (${mode}): ${why}\n`);
  process.exit(2);
}

function shellProblem(tool, command) {
  const secret = secretsMention(command);
  if (secret) {
    return `the command names a secrets file, or something that could expand to one (${secret}); helpers never read or copy them`;
  }
  if (mode === 'git-read') return gitReadProblem(tool, command);
  if (mode === 'check') return checkProblem(tool, command);
  return installProblem(command);
}

function readProblem(args) {
  for (const key of ['file_path', 'path', 'glob']) {
    const value = String(args[key] || '');
    if (secretsMention(value)) return `${value} is, or could match, a secrets file`;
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
  problem = shellProblem(tool, String(args.command || ''));
} else if (tool === 'Read' || tool === 'Grep') {
  problem = readProblem(args);
}

if (problem) block(problem);
process.exit(0);
