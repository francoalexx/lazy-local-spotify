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
import { inspect } from 'node:util';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { setup, type Tools } from '../src/setup.ts';
import { findProgram, findVite, findWrangler, wranglerEnv } from '../src/wrangler.ts';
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
  /** Removes a link, or copies a folder into dist, as a build does. */
  removes?: string;
  copies?: string;
  /** Written to Wrangler's output file. */
  entry?: object;
  /** Ends itself with a signal, waits for one, or takes a second. */
  end?: 'killed' | 'waits' | 'lingers';
}
type Scenario = Record<'whoami' | 'r2' | 'deployments' | 'deploy' | 'build', Answer>;

interface Call {
  args: string[];
  /** Only a few variables: the others can be the developer's own secrets. */
  env: Record<string, string>;
  /** Whether KEY is anywhere in the environment. */
  hasKey: boolean;
  cwd: string;
  /** What the secrets file held. */
  secrets?: string;
}

const STAND_IN = `
const fs = require('node:fs'), path = require('node:path');
const args = process.argv.slice(2);
const at = args.indexOf('--secrets-file');
const secrets = at < 0 ? undefined : fs.readFileSync(args[at + 1], 'utf8');
const names = ['WRANGLER_LOG', 'WRANGLER_LOG_SANITIZE', 'WRANGLER_WRITE_LOGS', 'CLAUDECODE'];
const env = Object.fromEntries(names.map((name) => [name, process.env[name]]));
const hasKey = Object.values(process.env).some((value) => value.includes(${JSON.stringify(KEY)}));
const call = { args, env, hasKey, cwd: process.cwd(), secrets };
fs.appendFileSync(path.join(__dirname, 'calls.jsonl'), JSON.stringify(call) + '\\n');
const answer = JSON.parse(fs.readFileSync(path.join(__dirname, 'scenario.json'), 'utf8'))[args[0]];
const output = process.env.WRANGLER_OUTPUT_FILE_PATH;
if (args[0] !== 'build') fs.appendFileSync(output, '{"type":"wrangler-session"}\\n');
if (answer.entry) fs.appendFileSync(output, JSON.stringify(answer.entry) + '\\n');
if (answer.removes) fs.rmSync(answer.removes, { recursive: true });
if (answer.copies) fs.cpSync(answer.copies, 'dist/copy', { recursive: true });
process.stdout.write(answer.stdout ?? '');
process.stderr.write(answer.stderr ?? '');
process.exitCode = answer.exit ?? 0;
if (answer.end === 'killed') {
  fs.appendFileSync(output, '{"type":"dep');
  process.kill(process.pid, 'SIGKILL');
}
if (answer.end === 'waits') setTimeout(() => {}, 60_000);
if (answer.end === 'lingers') setTimeout(() => {}, 1_000);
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
  expect(inspect(error, { depth: null })).not.toContain(KEY);
  return error?.message ?? '';
};
const scratch = () => path.join(home, `.lazylocal-setup-${process.pid}.tmp`);
/** What every command line for Wrangler ends with. */
const fixed = () => [
  ...['--config', path.join(tools.wrangler.folder, 'wrangler.jsonc')],
  ...['--env-file', path.join(scratch(), 'empty.env')],
];

describe('a first run', () => {
  test('asks before it changes anything, deploys, and fills the config file', async () => {
    await run();
    expect(calls().map((call) => call.args)).toEqual([
      ['whoami', '--json', ...fixed()],
      ['r2', 'bucket', 'list', ...fixed()],
      ['deployments', 'list', '--json', ...fixed()],
      ['build'],
      ['deploy', '--secrets-file', path.join(scratch(), 'secrets.json'), ...fixed()],
    ]);
    expect(settings()).toMatchObject({ server: SERVER, packs: [] });
    expect(settings().adminKey).toMatch(/^[\w-]{43}$/);
    expect(JSON.parse(calls()[4]?.secrets ?? '')).toEqual({ ADMIN_KEY: settings().adminKey });
    expect(readdirSync(home)).toEqual(['config.json']);
    expect(lines.join('\n')).toContain(`Your server is ${SERVER}`);
    expect(lines.join('\n')).not.toContain('kim@example.com');
    expect(lines.join('\n')).not.toContain(settings().adminKey);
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
    expect(lines.join('\n')).not.toContain(KEY);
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

  test('removes the files that a killed run left, and nothing else', async () => {
    configure({ adminKey: KEY });
    const killed = path.join(home, '.lazylocal-setup-999999999.tmp'); // no system has so many processes
    const others = ['.lazylocal-setup-mine.tmp', '.lazylocal-setup.tmp'];
    for (const folder of [killed, scratch(), ...others.map((name) => path.join(home, name))]) {
      mkdirSync(folder);
      writeFileSync(path.join(folder, 'secrets.json'), 'old');
    }
    play({ whoami: { exit: 1 } });
    await failure();
    expect(readdirSync(home).sort()).toEqual([...others, 'config.json'].sort());
  });

  test('stops when another one is still busy, and leaves its files alone', async () => {
    const other = path.join(home, `.lazylocal-setup-${process.ppid}.tmp`);
    mkdirSync(other, { recursive: true });
    expect(await failure()).toContain(`Another setup is running (process ${process.ppid})`);
    expect(calls()).toEqual([]);
    expect(readdirSync(home)).toEqual([path.basename(other)]);
  });
});

describe('the admin key', () => {
  test('is in no argument, no environment variable and no line, also when Wrangler repeats it', async () => {
    configure({ adminKey: KEY });
    vi.stubEnv('CLAUDECODE', '1');
    vi.stubEnv('WRANGLER_LOG_SANITIZE', 'false');
    vi.stubEnv('WRANGLER_LOG', 'none');
    vi.stubEnv('WRANGLER_WRITE_LOGS', 'true');
    const leak = `body: ${JSON.stringify({ ADMIN_KEY: KEY })}, plain: ${KEY}`;
    play({ deploy: failed(leak, undefined, leak) });
    const message = await failure();
    expect(message).toContain('body: {"ADMIN_KEY":"[admin key]"}, plain: [admin key]');
    expect(calls()).toHaveLength(4);
    for (const { args, hasKey } of calls()) {
      expect(args.join('\n')).not.toContain(KEY);
      expect(hasKey).toBe(false);
    }
    for (const call of calls().filter(({ args }) => args[0] !== 'build')) {
      expect(call.env).toEqual({
        WRANGLER_LOG: 'log',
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
        CF_API_TOKEN: 'def',
        https_proxy: 'http://proxy',
      },
      'out',
    );
    expect(env).toEqual({
      Path: '/bin',
      CLOUDFLARE_ACCOUNT_ID: 'abc',
      CF_API_TOKEN: 'def',
      https_proxy: 'http://proxy',
      WRANGLER_OUTPUT_FILE_PATH: 'out',
      WRANGLER_WRITE_LOGS: 'false',
      WRANGLER_LOG_SANITIZE: 'true',
      WRANGLER_LOG: 'log',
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
      { whoami: { exit: 1, stdout: '{\n  "loggedIn": false\n}' } },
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
      'the login is refused: without the account details that Wrangler prints then',
      { r2: { ...failed('Authentication error', 10000), stdout: 'the email kim@example.com' } },
      /^((?!kim@).)*did not let Wrangler look at the storage.*wrangler login((?!kim@).)*$/s,
      'r2',
    ],
    [
      'any other failure: without what Wrangler prints as its result',
      { r2: { ...failed('Broken'), stdout: 'the email kim@example.com' } },
      /It said:\n\nBroken$/,
      'r2',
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
      /could not deploy.*without saying why$/s,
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
    play({ deployments: failed('Too busy', 10001) });
    expect(await failure()).toMatch(/could not look for the Worker.*Too busy/s);
    expect(existsSync(config)).toBe(false);
  });

  test('the other code for a Worker that is not there', async () => {
    play({ deployments: failed('No such Worker', 10090) });
    await run();
    expect(steps().at(-1)).toBe('deploy');
  });

  test('Wrangler or Vite is not installed, or does not start', async () => {
    const owner = path.resolve(import.meta.dirname, '../package.json');
    expect(() => findProgram('no-such-program', owner, bench)).toThrow(
      'no-such-program is not installed. Run `pnpm install`',
    );
    tools.wrangler.folder = path.join(bench, 'gone');
    expect(await failure()).toMatch(/^Cannot start .*Run `pnpm install`/);
    expect(existsSync(config)).toBe(false);
  });

  test('a config file in the page folder, also behind a link', async () => {
    const link = path.join(bench, 'link');
    symlinkSync(tools.vite.folder, link, 'junction');
    const outward = path.join(tools.vite.folder, 'outward');
    symlinkSync(path.join(bench, 'worker'), outward, 'junction');
    for (const folder of [tools.vite.folder, link, outward]) {
      const set = setup(path.join(folder, 'config.json'), () => {}, tools);
      await expect(set).rejects.toThrow('must be outside');
    }
    expect(calls()).toEqual([]);
  });

  test('a build that brings the config file among the public files', async () => {
    configure({ adminKey: KEY });
    play({ build: { copies: home } });
    expect(await failure()).toMatch(/admin key is in .*copy.config\.json.*Nothing was deployed/);
    expect(steps().at(-1)).toBe('build');
    expect(readdirSync(home)).toEqual(['config.json']);
  });

  test('a build that removes a link on the way to the config file', async () => {
    const [link, dist] = [path.join(bench, 'link'), path.join(tools.vite.folder, 'dist')];
    mkdirSync(dist);
    symlinkSync(dist, link, 'junction');
    symlinkSync(path.join(bench, 'worker'), path.join(dist, 'outward'), 'junction');
    play({ build: { removes: path.join(dist, 'outward') } });
    // The new config file is made in dist now.
    const set = setup(path.join(link, 'outward', 'config.json'), () => {}, tools);
    await expect(set).rejects.toThrow('Your admin key is in');
    expect(steps().at(-1)).toBe('build');
    expect(readdirSync(path.join(bench, 'worker'))).toEqual([]);
  });

  test.each([
    ['Checking', []],
    ['Building', ['whoami', 'r2']],
    ['Deploying', ['whoami', 'r2', 'build']],
  ])('Ctrl+C between two steps, at "%s": the next one does not start', async (at, done) => {
    configure({ adminKey: KEY });
    const listeners = process.listenerCount('SIGINT');
    const log = (line: string) => line.startsWith(at) && process.emit('SIGINT');
    await expect(setup(config, log, tools)).rejects.toThrow('Stopped. Run setup again');
    expect(steps()).toEqual(done);
    expect(readdirSync(home)).toEqual(['config.json']);
    expect(process.listenerCount('SIGINT')).toBe(listeners);
  });

  test('Ctrl+C while Wrangler deploys: a good result does not count any more', async () => {
    configure({ adminKey: KEY });
    play({ deploy: { entry: DEPLOYED, end: 'lingers' } });
    const ended = failure();
    await expect.poll(() => steps().at(-1), { timeout: 20_000 }).toBe('deploy');
    process.emit('SIGINT');
    expect(await ended).toMatch(/^Stopped/);
    expect(settings()).toEqual({ adminKey: KEY });
    expect(readdirSync(home)).toEqual(['config.json']);
  });

  // On Windows a program cannot send these: the receiver would just end.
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
      expect(readdirSync(home)).toContain(`.lazylocal-setup-${child.pid}.tmp`);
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
