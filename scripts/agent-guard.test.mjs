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

const grep = (input) => ['Grep', { pattern: 'KEY', ...input }];

// Allowed and blocked in both git-read and check.
const gitReads = [
  [ALLOW, bash('git diff main...HEAD')],
  [ALLOW, bash('git diff --stat main...HEAD')],
  [ALLOW, bash('git diff main...HEAD -- packages/contracts')],
  [ALLOW, bash('git log main..HEAD')],
  [ALLOW, bash('git log --extended-regexp --grep=fix main..HEAD')],
  [ALLOW, bash('git show HEAD:docs/plan.md')],
  [ALLOW, bash('git show stash@{0}')],
  [ALLOW, bash('git status')],
  [ALLOW, bash('git -C apps/cli status --short')],
  [ALLOW, bash('git --no-pager diff main...HEAD')],
  [ALLOW, bash('git --no-pager log --oneline -5')],
  [ALLOW, bash('git -C apps/cli --no-pager log -3')],
  [ALLOW, bash('git show HEAD:apps/worker/example.dev.vars')],
  [ALLOW, powershell('git log --oneline -5')],
  [BLOCK, bash('git diff; rm -rf .')],
  [BLOCK, bash('git diff && git push')],
  [BLOCK, bash('git log | head -5')],
  [BLOCK, bash('git show $(cat notes.txt)')],
  [BLOCK, bash('git show `cat notes.txt`')],
  [BLOCK, bash('git diff > out.txt')],
  [BLOCK, bash('git diff\nrm -rf .')],
  [BLOCK, bash('git log --format="%an <%ae>" -1')],
  [BLOCK, bash('git diff --output=x')],
  [BLOCK, bash('git diff --out""put=x')],
  [BLOCK, bash('git -C x diff --output=f')],
  [BLOCK, bash('git diff --ext-diff')],
  [BLOCK, bash('git diff --ext')],
  [BLOCK, bash('git log -p --textconv')],
  [BLOCK, bash('git diff --no-index /dev/null README.md')],
  [BLOCK, bash('git diff "--no-index" /dev/null README.md')],
  [BLOCK, bash('git diff --no-ind /dev/null README.md')],
  [BLOCK, bash('git commit -m x')],
  [BLOCK, bash('git push')],
  [BLOCK, bash('git -c core.pager=less diff')],
  [BLOCK, bash('git show HEAD:.env')],
  [BLOCK, bash('git diff -- .en*')],
  [BLOCK, bash('git diff -- .e""nv')],
  [BLOCK, bash('git diff -- .e\\nv')],
  [BLOCK, bash('git log -p -- apps/worker/.dev.var?')],
  [BLOCK, bash('git show HEAD:{.e,x}nv')],
  [BLOCK, bash('cat .env')],
  [BLOCK, powershell('Get-Content .env.local')],
  [BLOCK, powershell('git status (Remove-Item README.md)')],
  [BLOCK, powershell('git status @(Remove-Item README.md)')],
  [BLOCK, powershell('git status {ri x}')],
  [BLOCK, powershell('git show stash@{0}')],
];

// Allowed and blocked in every mode.
const everyMode = [
  [ALLOW, read('docs/plan.md')],
  [ALLOW, read('apps/cli/src/environment.ts')],
  [ALLOW, read('example.env')],
  [ALLOW, read('apps/worker/example.dev.vars')],
  [ALLOW, read('.envrc')],
  [ALLOW, grep({ path: 'apps' })],
  [ALLOW, grep({ glob: '**/*.ts' })],
  [ALLOW, grep({ glob: '*.{ts,mjs}' })],
  [ALLOW, grep({ path: 'apps/worker', glob: '**' })],
  [ALLOW, ['Glob', { pattern: '**/*.ts' }]],
  [BLOCK, read('.env')],
  [BLOCK, read('.env.local')],
  [BLOCK, read('.ENV')],
  [BLOCK, read('apps/worker/.dev.vars')],
  [BLOCK, read('apps\\worker\\.dev.vars')],
  [BLOCK, read('apps/worker/.dev.vars.production')],
  [BLOCK, grep({ path: 'apps/worker/.dev.vars' })],
  [BLOCK, grep({ glob: '**/.env' })],
  [BLOCK, grep({ glob: '**/.env.*' })],
  [BLOCK, grep({ glob: '**/.env*' })],
  [BLOCK, grep({ glob: '.env*' })],
  [BLOCK, grep({ glob: '**/.e*' })],
  [BLOCK, grep({ glob: '.*' })],
  [BLOCK, grep({ glob: '*.vars' })],
  [BLOCK, grep({ glob: '**/*env*' })],
  [BLOCK, grep({ glob: '{.env,.dev.vars}' })],
  [BLOCK, grep({ glob: '[.]e[n]v' })],
  [BLOCK, grep({ glob: '.d*' })],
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
    [ALLOW, bash('pnpm test test/skeleton.test.ts')],
    [ALLOW, powershell('pnpm run check')],
    [BLOCK, bash('pnpm test -- -u')],
    [BLOCK, bash('pnpm test --update')],
    [BLOCK, bash('pnpm test "--update"')],
    [BLOCK, bash("pnpm test '-u'")],
    [BLOCK, bash('pnpm lint --write')],
    [BLOCK, bash('pnpm lint "--write"')],
    [BLOCK, bash('pnpm lint --wri""te')],
    [BLOCK, bash('pnpm lint --wri\\te')],
    [BLOCK, bash('pnpm lint --fix')],
    [BLOCK, bash('pnpm test --outputFile=report.json')],
    [BLOCK, bash('pnpm format')],
    [BLOCK, bash('pnpm run format')],
    [BLOCK, bash('pnpm exec biome check --write .')],
    [BLOCK, bash('pnpm install')],
    [BLOCK, bash('pnpm add zod')],
    [BLOCK, bash('pnpm test && git push')],
    [BLOCK, bash('pnpm test; rm -rf .')],
    [BLOCK, bash('pnpm test > out.txt')],
    [BLOCK, bash('pnpm exec wrangler deploy')],
    [BLOCK, bash('npx wrangler deploy')],
    [BLOCK, bash('node scripts/sync-agent-skills.mjs')],
    [BLOCK, bash('ls -la')],
    [BLOCK, powershell('pnpm test (Remove-Item README.md)')],
  ],
  install: [
    ...everyMode,
    // The shell is open: installs, builds and local runs.
    [ALLOW, bash('pnpm install')],
    [ALLOW, bash('pnpm check')],
    [ALLOW, bash('pnpm format')],
    [ALLOW, bash('rm -rf node_modules')],
    [ALLOW, bash('node -v && pnpm -v')],
    [ALLOW, bash('ffmpeg -version | head -1')],
    [ALLOW, bash('node -e "console.log(process.env.PATH)"')],
    [ALLOW, bash('cat example.env')],
    [ALLOW, bash('cat apps/worker/example.dev.vars')],
    [ALLOW, bash('tar cf out.tar dist')],
    [ALLOW, bash('pnpm --filter @lazylocal/cli test')],
    [ALLOW, bash('lazylocal send ./music')],
    [ALLOW, bash('lazylocal serve ./store')],
    [ALLOW, powershell('pnpm install; pnpm check')],
    // git: read-only subcommands only.
    [ALLOW, bash('git status')],
    [ALLOW, bash('git log --oneline -3')],
    [ALLOW, bash('git --no-pager log -3')],
    [ALLOW, bash('git -C . status --short')],
    [ALLOW, bash('git rev-parse --show-toplevel')],
    [ALLOW, bash('git ls-files')],
    [ALLOW, bash('git describe --tags')],
    [ALLOW, bash('git --version')],
    [ALLOW, bash('which git')],
    [BLOCK, bash('git commit -m x')],
    [BLOCK, bash('git push')],
    [BLOCK, bash('git add .')],
    [BLOCK, bash('git -C ../other checkout main')],
    [BLOCK, bash('git stash')],
    [BLOCK, bash('git tag v1')],
    [BLOCK, bash('git branch --show-current')],
    [BLOCK, bash('git branch -D old')],
    [BLOCK, bash('git branch -Df old')],
    [BLOCK, bash('git branch -f x')],
    [BLOCK, bash('git branch -m y')],
    [BLOCK, bash('git worktree add ../x')],
    [BLOCK, bash('git clone . ../copy')],
    [BLOCK, bash('git apply fix.patch')],
    [BLOCK, bash('git am fix.patch')],
    [BLOCK, bash('git revert HEAD')],
    [BLOCK, bash('git cherry-pick abc123')],
    [BLOCK, bash('git mv a b')],
    [BLOCK, bash('git config user.name x')],
    [BLOCK, bash('git init')],
    [BLOCK, bash('git remote add other ../x')],
    [BLOCK, bash('git fetch origin main:main')],
    [BLOCK, bash('git update-ref -d refs/heads/x')],
    [BLOCK, bash('git -P commit -m a')],
    [BLOCK, bash('git -c user.name=x commit -m a')],
    [BLOCK, bash('git.exe push')],
    [BLOCK, bash('"git" push')],
    [BLOCK, bash('g\\it push')],
    [BLOCK, bash('/usr/bin/git push')],
    [BLOCK, bash('echo $(git push)')],
    [BLOCK, bash('bash -c "git push"')],
    [BLOCK, bash('pnpm install && git reset --hard')],
    // wrangler: dev (local), types, help and version only.
    [ALLOW, bash('pnpm exec wrangler --version')],
    [ALLOW, bash('npx wrangler --help')],
    [ALLOW, bash('pnpm exec wrangler dev')],
    [ALLOW, bash('pnpm exec wrangler dev --persist-to .wrangler/state/r2')],
    [ALLOW, bash('pnpm --filter @lazylocal/worker exec wrangler --config wrangler.jsonc types')],
    [ALLOW, bash('pnpm why wrangler')],
    [BLOCK, bash('npx wrangler deploy')],
    [BLOCK, bash('npx wrangler@latest deploy')],
    [BLOCK, bash('wrangler.cmd deploy')],
    [BLOCK, bash('pnpm exec wrangler2 deploy')],
    [BLOCK, bash('pnpm exec wrangler2 r2 bucket create x')],
    [BLOCK, bash('pnpm exec wrangler r2 bucket create x')],
    [BLOCK, bash('pnpm dlx wrangler login')],
    [BLOCK, bash('pnpm wrangler secret put ADMIN_KEY')],
    [BLOCK, bash('wrangler publish')],
    [BLOCK, bash('wrangler delete')],
    [BLOCK, bash('wrangler rollback')],
    [BLOCK, bash('wrangler versions upload')],
    [BLOCK, bash('wrangler versions deploy')],
    [BLOCK, bash('wrangler pages deploy dist')],
    [BLOCK, bash('wrangler d1 create x')],
    [BLOCK, bash('wrangler kv namespace create X')],
    [BLOCK, bash('wrangler whoami')],
    [BLOCK, bash('wrangler dev --remote')],
    [BLOCK, bash('pnpm --filter @lazylocal/worker exec wrangler --config wrangler.jsonc deploy')],
    [BLOCK, powershell('npx wrangler deploy')],
    // The cf CLI, and package scripts that deploy or publish.
    [BLOCK, bash('cf deploy')],
    [BLOCK, bash('npx cf@latest deploy')],
    [BLOCK, bash('pnpm exec cf deploy')],
    [BLOCK, bash('pnpm run deploy')],
    [BLOCK, bash('pnpm --filter @lazylocal/worker run deploy')],
    [BLOCK, bash('pnpm deploy')],
    [BLOCK, bash('npm publish')],
    // lazylocal setup.
    [BLOCK, bash('lazylocal setup')],
    [BLOCK, bash('pnpm --filter @lazylocal/cli exec lazylocal setup')],
    [BLOCK, bash('node apps/cli/src/index.ts setup')],
    [BLOCK, bash('pnpm --filter @lazylocal/cli test -- setup')],
    // Secrets files, also behind a wildcard, a quote or an escape.
    [BLOCK, bash('cat .env')],
    [BLOCK, bash('cp .env.example .env')],
    [BLOCK, bash('cat apps/worker/.dev.vars')],
    [BLOCK, bash('cat .en*')],
    [BLOCK, bash('cat .e""nv')],
    [BLOCK, bash('cat .e\\nv')],
    [BLOCK, bash('cat apps/worker/.dev.var?')],
    [BLOCK, powershell('Get-Content apps\\worker\\.dev.vars')],
  ],
};

for (const [mode, rows] of Object.entries(cases)) {
  describe(mode, { concurrency: CONCURRENCY }, () => {
    for (const [expected, [tool, toolInput]] of rows) {
      const what =
        toolInput.command ??
        toolInput.file_path ??
        toolInput.glob ??
        toolInput.path ??
        toolInput.pattern ??
        '';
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
