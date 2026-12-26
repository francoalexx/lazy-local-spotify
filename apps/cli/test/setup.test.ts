import { spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { setup, type Tools } from '../src/setup.ts';
import { findVite, findWrangler, wranglerEnv } from '../src/wrangler.ts';
import { config, home } from './sandbox.ts';

// Nothing here starts Wrangler or builds the page: small scripts stand in for both. They note what they were given,
// and answer as the scenario says.

const SERVER = 'https://lazylocal.example.workers.dev';
const DEPLOYED = { type: 'deploy', version: 1, targets: ['https://example.com/*', SERVER] };
/** Quotes, a dollar sign and a backslash: each is special somewhere on the way. */
const KEY = 'k"e$HOME\\y ü';

interface Answer {
  exit?: number;
  stdout?: string;
  stderr?: string;
  /** Written to Wrangler's output file. */
  entry?: object;
  /** Ends itself with a signal, or waits for one. */
  end?: 'killed' | 'waits';
}
type Scenario = Record<'whoami' | 'r2' | 'deployments' | 'deploy' | 'build', Answer>;

interface Call {
  args: string[];
  env: Record<string, string>;
  cwd: string;
  /** What the secrets file held, and the files beside it. */
  secrets?: string;
}

const STAND_IN = `
const fs = require('node:fs'), path = require('node:path');
const args = process.argv.slice(2);
const at = args.indexOf('--secrets-file');
const secrets = at < 0 ? undefined : fs.readFileSync(args[at + 1], 'utf8');
const call = { args, env: process.env, cwd: process.cwd(), secrets };
fs.appendFileSync(path.join(__dirname, 'calls.jsonl'), JSON.stringify(call) + '\\n');
const answer = JSON.parse(fs.readFileSync(path.join(__dirname, 'scenario.json'), 'utf8'))[args[0]];
const output = process.env.WRANGLER_OUTPUT_FILE_PATH;
if (args[0] !== 'build') fs.appendFileSync(output, '{"type":"wrangler-session"}\\n');
if (answer.entry) fs.appendFileSync(output, JSON.stringify(answer.entry) + '\\n');
process.stdout.write(answer.stdout ?? '');
process.stderr.write(answer.stderr ?? '');
process.exitCode = answer.exit ?? 0;
if (answer.end === 'killed') {
  fs.appendFileSync(output, '{"type":"dep');
  process.kill(process.pid, 'SIGKILL');
}
if (answer.end === 'waits') setTimeout(() => {}, 60_000);
`;

const failed = (message: string, code?: number, stderr = ''): Answer => ({
  exit: 1,
  stderr,
  entry: { type: 'command-failed', version: 1, code, message },
});

let tools: Tools;
let bench: string;
let lines: string[];

beforeEach(() => {
  bench = path.join(home, '..', 'bench');
  lines = [];
  mkdirSync(path.join(bench, 'worker'), { recursive: true });
  mkdirSync(path.join(bench, 'web'));
  const script = path.join(bench, 'stand-in.cjs');
  writeFileSync(script, STAND_IN);
  tools = {
    wrangler: { script, folder: path.join(bench, 'worker') },
    vite: { script, folder: path.join(bench, 'web') },
  };
  play({});
});
afterEach(() => vi.unstubAllEnvs());

/** The scenario: a first deploy that works, apart from `changes`. */
function play(changes: Partial<Scenario>): void {
  const scenario: Scenario = {
    whoami: { stdout: '{"loggedIn":true,"email":"kim@example.com"}' },
    r2: { stdout: 'Listing buckets...' },
    deployments: failed('A request to the Cloudflare API failed.', 10007),
    build: {},
    deploy: { stdout: 'Uploaded lazylocal', entry: DEPLOYED },
    ...changes,
  };
  writeFileSync(path.join(bench, 'scenario.json'), JSON.stringify(scenario));
}

const run = () => setup(config, (line) => lines.push(line), tools);
const calls = (): Call[] =>
  existsSync(path.join(bench, 'calls.jsonl'))
    ? readFileSync(path.join(bench, 'calls.jsonl'), 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
    : [];
const steps = () => calls().map((call) => call.args[0]);
const settings = () => JSON.parse(readFileSync(config, 'utf8'));
function configure(values: object): void {
  mkdirSync(home, { recursive: true });
  writeFileSync(config, JSON.stringify(values));
}
/** Runs a setup that must fail, and gives its message. */
const failure = async (): Promise<string> => {
  const error = await run().then(
    () => undefined,
    (error: Error) => error,
  );
  expect(error).toBeInstanceOf(Error);
  return error?.message ?? '';
};

describe('a first run', () => {
  test('asks before it changes anything, deploys, and fills the config file', async () => {
    await run();
    const wranglerConfig = ['--config', path.join(tools.wrangler.folder, 'wrangler.jsonc')];
    const secretsFile = calls()[4]?.args[2] as string;
    expect(calls().map((call) => call.args)).toEqual([
      ['whoami', '--json', ...wranglerConfig],
      ['r2', 'bucket', 'list', ...wranglerConfig],
      ['deployments', 'list', '--json', ...wranglerConfig],
      ['build'],
      ['deploy', '--secrets-file', secretsFile, ...wranglerConfig],
    ]);
    expect(settings()).toMatchObject({ server: SERVER, packs: [] });
    expect(settings().adminKey).toMatch(/^[\w-]{43}$/);
    expect(JSON.parse(calls()[4]?.secrets ?? '')).toEqual({ ADMIN_KEY: settings().adminKey });
    expect(readdirSync(home)).toEqual(['config.json']);
    expect(lines.join('\n')).toContain(`Your server is ${SERVER}`);
    expect(lines.join('\n')).not.toContain('kim@example.com');
  });

  test('the page is built in its own folder, Wrangler runs in the Worker folder', async () => {
    await run();
    const folders = calls().map((call) => path.basename(call.cwd));
    expect(folders).toEqual(['worker', 'worker', 'worker', 'web', 'worker']);
  });

  test('a Worker that is already there and has no key here is left alone', async () => {
    play({ deployments: { stdout: '[]' } });
    expect(await failure()).toMatch(/already has a Worker called lazylocal.*copy the config file/s);
    expect(steps()).toEqual(['whoami', 'r2', 'deployments']);
    expect(existsSync(config)).toBe(false);
  });
});

describe('another run', () => {
  const pack = { id: 'pk_00000000', title: 'A', folder: path.resolve('/a') };

  test('keeps the key, the packs and the settings, and does not write the file', async () => {
    configure({ adminKey: KEY, server: SERVER, store: 'elsewhere', packs: [pack] });
    const before = statSync(config).mtimeMs;
    await run();
    expect(steps()).toEqual(['whoami', 'r2', 'build', 'deploy']);
    expect(JSON.parse(calls()[3]?.secrets ?? '')).toEqual({ ADMIN_KEY: KEY });
    expect(settings()).toEqual({
      adminKey: KEY,
      server: SERVER,
      store: 'elsewhere',
      packs: [pack],
    });
    expect(statSync(config).mtimeMs).toBe(before);
  });

  test('after `lazylocal serve`: its key is used, and its address is replaced', async () => {
    configure({ adminKey: KEY, server: 'http://127.0.0.1:8787' });
    await run();
    expect(settings()).toMatchObject({ adminKey: KEY, server: SERVER });
    expect(lines.join('\n')).toContain('in place of http://127.0.0.1:8787');
  });

  test('after one that stopped half-way: the same key again', async () => {
    play({ deploy: failed('The connection broke') });
    await failure();
    const { adminKey, server } = settings();
    expect(server).toBeNull();
    play({ deployments: { stdout: '[]' } });
    await run();
    expect(settings()).toMatchObject({ adminKey, server: SERVER });
  });

  test('removes a secrets file that a killed run left', async () => {
    configure({ adminKey: KEY });
    const left = path.join(home, '.lazylocal-setup.tmp');
    mkdirSync(left);
    writeFileSync(path.join(left, 'secrets.json'), 'old');
    play({ whoami: failed('{"loggedIn":false}') });
    await failure();
    expect(readdirSync(home)).toEqual(['config.json']);
  });
});

describe('the admin key', () => {
  test('is in no argument, no environment variable and no line, also when Wrangler repeats it', async () => {
    configure({ adminKey: KEY });
    vi.stubEnv('WRANGLER_LOG_SANITIZE', 'false');
    vi.stubEnv('WRANGLER_WRITE_LOGS', 'true');
    const leak = `body: ${JSON.stringify({ ADMIN_KEY: KEY })}, plain: ${KEY}`;
    play({ deploy: failed(leak, undefined, leak) });
    const message = await failure();
    expect(message).toContain('body: {"ADMIN_KEY":"[admin key]"}, plain: [admin key]');
    for (const { args, env } of calls()) {
      expect(args.join('\n')).not.toContain(KEY);
      expect(Object.values(env).join('\n')).not.toContain(KEY);
    }
    for (const call of calls().filter(({ args }) => args[0] !== 'build')) {
      expect(call.env).toMatchObject({
        WRANGLER_LOG_SANITIZE: 'true',
        WRANGLER_WRITE_LOGS: 'false',
      });
    }
    expect(lines.join('\n')).not.toContain(KEY);
  });

  test('Wrangler is not told that an AI agent runs it, nor to use another name', () => {
    const env = wranglerEnv(
      {
        Path: '/bin',
        CLAUDECODE: '1',
        CODEX_THREAD_ID: 'x',
        cloudflare_env: 'other',
        WRANGLER_CI_OVERRIDE_NAME: 'other',
        Wrangler_Write_Logs: 'true',
        CLOUDFLARE_ACCOUNT_ID: 'abc',
        https_proxy: 'http://proxy',
      },
      'out',
    );
    expect(env).toEqual({
      Path: '/bin',
      CLOUDFLARE_ACCOUNT_ID: 'abc',
      https_proxy: 'http://proxy',
      WRANGLER_OUTPUT_FILE_PATH: 'out',
      WRANGLER_WRITE_LOGS: 'false',
      WRANGLER_LOG_SANITIZE: 'true',
    });
  });

  test.skipIf(process.platform === 'win32')('only the user can read its file', async () => {
    writeFileSync(
      tools.wrangler.script,
      `${STAND_IN}
if (at > 0) fs.writeFileSync(path.join(__dirname, 'modes'), [args[at + 1], path.dirname(args[at + 1])]
  .map((file) => (fs.statSync(file).mode & 0o777).toString(8)).join());`,
    );
    await run();
    expect(readFileSync(path.join(bench, 'modes'), 'utf8')).toBe('600,700');
  });
});

describe('a failure says what to do, keeps "server" and leaves no secrets file', () => {
  const accounts =
    'Available accounts are (`<name>`: `<account_id>`):\n  `Kim`: `0a1b`\n  `Sam`: `2c3d`';
  const onboarding = 'https://dash.cloudflare.com/0a1b/workers/onboarding';
  const cases: [name: string, changes: Partial<Scenario>, message: RegExp, last: string][] = [
    [
      'not logged in',
      { whoami: failed('{"loggedIn":false}') },
      /not logged in.*exec wrangler login/s,
      'whoami',
    ],
    [
      'R2 is not enabled',
      { r2: failed('A request to the Cloudflare API failed.', 10042) },
      /R2.*is not enabled.*Overview.*payment method/s,
      'r2',
    ],
    [
      'several accounts',
      { r2: failed(`More than one account available but unable to select one.\n${accounts}`) },
      /CLOUDFLARE_ACCOUNT_ID.*\n\n {2}`Kim`: `0a1b`\n {2}`Sam`: `2c3d`$/s,
      'r2',
    ],
    [
      'no workers.dev subdomain',
      { deploy: failed(`or register a workers.dev subdomain here:\n${onboarding}`) },
      new RegExp(`no workers\\.dev address yet.*${onboarding}\n`, 's'),
      'deploy',
    ],
    [
      'the page cannot be built',
      { build: { exit: 1, stderr: 'no such module' } },
      /page could not be built:\n\nno such module/,
      'build',
    ],
    [
      'anything else: what Wrangler said',
      { deploy: failed('A request failed.', 10013, 'internal error [code: 10013]') },
      /could not deploy\. It said:\n\nA request failed\.\n\ninternal error \[code: 10013\]/,
      'deploy',
    ],
    [
      'Wrangler says nothing',
      { deploy: { exit: 1 } },
      /could not deploy.*without saying why/s,
      'deploy',
    ],
    ['Wrangler is killed', { deploy: { end: 'killed' } }, /could not deploy/, 'deploy'],
    ['Wrangler ends well without a result', { deploy: {} }, /no workers\.dev address/, 'deploy'],
    [
      'only an address that is not on workers.dev',
      {
        deploy: { entry: { ...DEPLOYED, targets: ['workers.dev.example.com', 'https://a.com/*'] } },
      },
      /no workers\.dev address/,
      'deploy',
    ],
  ];
  test.each(cases)('%s', async (_, changes, message, last) => {
    const server = 'https://old.example.com';
    configure({ adminKey: KEY, server });
    play(changes);
    expect(await failure()).toMatch(message);
    expect(steps().at(-1)).toBe(last);
    expect(settings()).toEqual({ adminKey: KEY, server });
    expect(readdirSync(home)).toEqual(['config.json']);
  });

  test('looking for the Worker fails for another reason', async () => {
    play({ deployments: failed('Not allowed', 10000) });
    expect(await failure()).toMatch(/could not look for the Worker.*Not allowed/s);
    expect(existsSync(config)).toBe(false);
  });

  test('a config file in the page folder, also behind a link', async () => {
    const link = path.join(bench, 'link');
    symlinkSync(tools.vite.folder, link, 'junction');
    for (const folder of [tools.vite.folder, link]) {
      const file = path.join(folder, 'dist', 'config.json');
      await expect(setup(file, () => {}, tools)).rejects.toThrow('must be outside');
    }
    expect(calls()).toEqual([]);
  });

  // On Windows a signal sent by a program ends the receiver at once, so there is nothing to clean up with.
  test.skipIf(process.platform === 'win32').each(['SIGINT', 'SIGTERM', 'SIGHUP'] as const)(
    '%s to lazylocal itself',
    async (signal) => {
      configure({ adminKey: KEY });
      play({ deploy: { end: 'waits' } });
      const url = pathToFileURL(path.resolve(import.meta.dirname, '../src/setup.ts')).href;
      const code = `import { setup } from ${JSON.stringify(url)};
        await setup(${JSON.stringify(config)}, () => {}, ${JSON.stringify(tools)})
          .catch((error) => console.log(error.message));`;
      const child = spawn(process.execPath, ['--input-type=module', '-e', code]);
      let said = '';
      child.stdout.on('data', (part) => {
        said += part;
      });
      const ended = new Promise((resolve) => child.on('close', resolve));
      await expect.poll(() => steps().at(-1), { timeout: 20_000 }).toBe('deploy');
      expect(readdirSync(home)).toContain('.lazylocal-setup.tmp');
      child.kill(signal);
      await ended;
      expect(said).toMatch(/^Stopped/);
      expect(readdirSync(home)).toEqual(['config.json']);
    },
  );
});

test('the real programs are where setup looks for them', () => {
  const [wrangler, vite] = [findWrangler(), findVite()];
  expect(wrangler.script).toMatch(/wrangler[\\/]bin[\\/]wrangler\.js$/);
  expect(vite.script).toMatch(/vite[\\/]bin[\\/]vite\.js$/);
  expect(existsSync(wrangler.script) && existsSync(vite.script)).toBe(true);
  // The Worker that the messages name.
  const worker = readFileSync(path.join(wrangler.folder, 'wrangler.jsonc'), 'utf8');
  expect(worker).toContain('"name": "lazylocal"');
  expect(readdirSync(vite.folder)).toContain('index.html');
});
