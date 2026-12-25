// Test table for scripts/agent-guard.mjs. Run: node --test scripts/agent-guard.test.mjs
// Each case pipes one hook JSON into the guard and checks the exit code: 0 = allowed, 2 = blocked.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const guard = fileURLToPath(new URL('./agent-guard.mjs', import.meta.url));

// Spawning Node is slow on Windows, so the cases of a mode run a few at a time.
const CONCURRENCY = 8;

function run(mode, stdin) {
  const args = mode === undefined ? [guard] : [guard, mode];
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { stdio: ['pipe', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (status) => resolve({ status, stderr }));
    child.stdin.end(stdin);
  });
}

function hook(tool, toolInput) {
  return JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: toolInput });
}

const bash = (command) => ['Bash', { command }];
const powershell = (command) => ['PowerShell', { command }];
const read = (path) => ['Read', { file_path: path }];

const ALLOW = 0;
const BLOCK = 2;

const gitReads = [
  [ALLOW, bash('git diff main...HEAD')],
  [ALLOW, bash('git diff --stat main...HEAD')],
  [ALLOW, bash('git diff main...HEAD -- packages/contracts')],
  [ALLOW, bash('git log main..HEAD')],
  [ALLOW, bash('git show HEAD:docs/plan.md')],
  [ALLOW, bash('git status')],
  [ALLOW, bash('git -C apps/cli status --short')],
  [ALLOW, powershell('git log --oneline -5')],
  [BLOCK, bash('git diff; rm -rf .')],
  [BLOCK, bash('git diff && git push')],
  [BLOCK, bash('git log | head -5')],
  [BLOCK, bash('git show $(cat notes.txt)')],
  [BLOCK, bash('git show `cat notes.txt`')],
  [BLOCK, bash('git diff > out.txt')],
  [BLOCK, bash('git diff\nrm -rf .')],
  [BLOCK, bash('git diff --output=x')],
  [BLOCK, bash('git diff --ext-diff')],
  [BLOCK, bash('git log -p --textconv')],
  [BLOCK, bash('git commit -m x')],
  [BLOCK, bash('git push')],
  [BLOCK, bash('git -c core.pager=less diff')],
  [BLOCK, bash('git show HEAD:.env')],
  [BLOCK, bash('cat .env')],
  [BLOCK, powershell('Get-Content .env.local')],
];

const everyMode = [
  [ALLOW, read('docs/plan.md')],
  [ALLOW, read('apps/cli/src/environment.ts')],
  [ALLOW, ['Grep', { pattern: 'schemaVersion', path: 'apps' }]],
  [ALLOW, ['Glob', { pattern: '**/*.ts' }]],
  [BLOCK, read('.env')],
  [BLOCK, read('.env.local')],
  [BLOCK, read('apps/worker/.dev.vars')],
  [BLOCK, read('apps/worker/.dev.vars.production')],
  [BLOCK, ['Grep', { pattern: 'KEY', path: 'apps/worker/.dev.vars' }]],
  [BLOCK, ['Grep', { pattern: 'KEY', glob: '**/.env' }]],
  [BLOCK, ['Write', { file_path: 'docs/notes.md', content: 'x' }]],
  [BLOCK, ['Edit', { file_path: 'README.md', old_string: 'a', new_string: 'b' }]],
  [BLOCK, ['MultiEdit', { file_path: 'README.md', edits: [] }]],
  [BLOCK, ['NotebookEdit', { notebook_path: 'x.ipynb', new_source: '' }]],
];

const cases = {
  'git-read': [
    ...gitReads,
    ...everyMode,
    [BLOCK, bash('pnpm test')],
    [BLOCK, bash('ls -la')],
    [BLOCK, bash('')],
  ],
  check: [
    ...gitReads,
    ...everyMode,
    [ALLOW, bash('pnpm check')],
    [ALLOW, bash('pnpm lint')],
    [ALLOW, bash('pnpm typecheck')],
    [ALLOW, bash('pnpm test')],
    [ALLOW, bash('pnpm --filter @lazylocal/cli test')],
    [ALLOW, bash('pnpm --filter=@lazylocal/web typecheck')],
    [ALLOW, bash('pnpm -F @lazylocal/worker typecheck')],
    [ALLOW, bash('pnpm -r test')],
    [ALLOW, powershell('pnpm run check')],
    [BLOCK, bash('pnpm test -- -u')],
    [BLOCK, bash('pnpm test --update')],
    [BLOCK, bash('pnpm lint --write')],
    [BLOCK, bash('pnpm lint --fix')],
    [BLOCK, bash('pnpm test --outputFile=report.json')],
    [BLOCK, bash('pnpm format')],
    [BLOCK, bash('pnpm install')],
    [BLOCK, bash('pnpm add zod')],
    [BLOCK, bash('pnpm test && git push')],
    [BLOCK, bash('pnpm test; rm -rf .')],
    [BLOCK, bash('pnpm test > out.txt')],
    [BLOCK, bash('pnpm exec wrangler deploy')],
    [BLOCK, bash('npx wrangler deploy')],
    [BLOCK, bash('node scripts/sync-agent-skills.mjs')],
    [BLOCK, bash('ls -la')],
  ],
  install: [
    ...everyMode,
    [ALLOW, bash('pnpm install')],
    [ALLOW, bash('pnpm check')],
    [ALLOW, bash('node -v && pnpm -v')],
    [ALLOW, bash('ffmpeg -version | head -1')],
    [ALLOW, bash('git status')],
    [ALLOW, bash('git log --oneline -3')],
    [ALLOW, bash('git branch --show-current')],
    [ALLOW, bash('pnpm --filter @lazylocal/cli test')],
    [ALLOW, bash('pnpm exec wrangler --version')],
    [ALLOW, bash('lazylocal send ./music')],
    [ALLOW, bash('lazylocal serve ./store')],
    [ALLOW, powershell('pnpm install; pnpm check')],
    [BLOCK, bash('npx wrangler deploy')],
    [BLOCK, bash('npx wrangler@latest deploy')],
    [BLOCK, bash('pnpm exec wrangler r2 bucket create x')],
    [BLOCK, bash('pnpm dlx wrangler login')],
    [BLOCK, bash('pnpm wrangler secret put ADMIN_KEY')],
    [BLOCK, bash('wrangler publish')],
    [BLOCK, bash('pnpm --filter @lazylocal/worker exec wrangler --config wrangler.jsonc deploy')],
    [BLOCK, bash('git commit -m x')],
    [BLOCK, bash('git push')],
    [BLOCK, bash('git add .')],
    [BLOCK, bash('git -C ../other checkout main')],
    [BLOCK, bash('git stash')],
    [BLOCK, bash('git tag v1')],
    [BLOCK, bash('git branch -D old')],
    [BLOCK, bash('git worktree add ../x')],
    [BLOCK, bash('pnpm install && git reset --hard')],
    [BLOCK, bash('cat .env')],
    [BLOCK, bash('cp .env.example .env')],
    [BLOCK, bash('cat apps/worker/.dev.vars')],
    [BLOCK, bash('lazylocal setup')],
    [BLOCK, bash('pnpm --filter @lazylocal/cli exec lazylocal setup')],
  ],
};

for (const [mode, rows] of Object.entries(cases)) {
  describe(mode, { concurrency: CONCURRENCY }, () => {
    for (const [expected, [tool, toolInput]] of rows) {
      const what =
        toolInput.command ?? toolInput.file_path ?? toolInput.path ?? toolInput.pattern ?? '';
      const label = `${expected === ALLOW ? 'allows' : 'blocks'} ${tool} ${JSON.stringify(what)}`;
      test(label, async () => {
        const result = await run(mode, hook(tool, toolInput));
        assert.equal(result.status, expected, result.stderr);
        if (expected === BLOCK) {
          assert.match(
            result.stderr,
            new RegExp(`^Blocked by scripts/agent-guard\\.mjs \\(${mode}\\): `),
          );
        } else {
          assert.equal(result.stderr, '');
        }
      });
    }
  });
}

describe('bad input', { concurrency: CONCURRENCY }, () => {
  test('an unknown mode is blocked', async () => {
    const result = await run('nope', hook('Bash', { command: 'git status' }));
    assert.equal(result.status, BLOCK);
    assert.match(result.stderr, /unknown mode/);
  });

  test('a missing mode is blocked', async () => {
    const result = await run(undefined, hook('Bash', { command: 'git status' }));
    assert.equal(result.status, BLOCK);
    assert.match(result.stderr, /unknown mode/);
  });

  for (const [name, stdin] of [
    ['text that is not JSON', 'not json'],
    ['empty input', ''],
    ['JSON null', 'null'],
  ]) {
    test(`unreadable stdin is blocked: ${name}`, async () => {
      const result = await run('git-read', stdin);
      assert.equal(result.status, BLOCK);
      assert.match(result.stderr, /could not read the hook input/);
    });
  }
});
