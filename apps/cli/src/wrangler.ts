// Everything `lazylocal setup` knows about Wrangler, Cloudflare's command line tool: how to start it, its options, its
// output and its errors. Read in the source of 4.177.0. A move to another tool should only need this file.
import { spawn } from 'node:child_process';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';

/** A program written in JavaScript, and the folder it works in. */
export interface Program {
  script: string;
  folder: string;
}

export const LOGIN = 'pnpm --filter @lazylocal/worker exec wrangler login';
const NOT_ENABLED = 10042;
const NO_SUCH_WORKER = [10007, 10090];
const REFUSED = [9106, 10000];

/**
 * The file to start a package with. Started with Node itself: on Windows, Node does not start the `.cmd` file of an
 * installed command without a shell. `owner` is a file of the workspace package that depends on it.
 */
export function findProgram(name: string, owner: string, folder: string): Program {
  const require = createRequire(owner);
  let file: string;
  try {
    file = require.resolve(`${name}/package.json`);
  } catch (cause) {
    throw new Error(`${name} is not installed. Run \`pnpm install\` in the folder you cloned`, {
      cause,
    });
  }
  return { script: path.join(path.dirname(file), require(file).bin[name]), folder };
}

export function findWrangler(): Program {
  const owner = fileURLToPath(import.meta.resolve('@lazylocal/worker'));
  return findProgram('wrangler', owner, path.join(path.dirname(owner), '..'));
}

/** What builds the page. It is not part of Wrangler, but it is found the same way. */
export function findVite(): Program {
  const owner = fileURLToPath(import.meta.resolve('@lazylocal/web/package.json'));
  return findProgram('vite', owner, path.dirname(owner));
}

interface Ended {
  isGood: boolean;
  stdout: string;
  stderr: string;
}

/**
 * Runs a program to its end, without a terminal: it can ask nothing. Once `stop` is aborted, it is not started, or
 * ended early, and its result does not count: this throws the reason of `stop`.
 */
export async function run(
  { script, folder }: Program,
  args: string[],
  env: NodeJS.ProcessEnv,
  stop: AbortSignal,
): Promise<Ended> {
  stop.throwIfAborted();
  return new Promise((resolve, reject) => {
    // No `windowsHide`: it would give the program a console of its own, where Ctrl+C does not reach it.
    const child = spawn(process.execPath, [script, ...args], {
      cwd: folder,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    // Wrangler's launcher passes SIGTERM on to its own child process, but not SIGHUP. On Windows a kill would end only
    // the launcher; there, the console tells every process itself.
    const end = () => {
      if (process.platform !== 'win32') child.kill('SIGTERM');
    };
    stop.addEventListener('abort', end);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (part) => {
      stdout += part;
    });
    child.stderr.setEncoding('utf8').on('data', (part) => {
      stderr += part;
    });
    child.on('error', ({ message }) => {
      const advice = 'Run `pnpm install` in the folder you cloned, then try again';
      reject(new Error(`Cannot start ${script} (${message}). ${advice}`));
    });
    child.on('close', (code) => {
      stop.removeEventListener('abort', end);
      if (stop.aborted) return reject(stop.reason);
      const plain = (text: string) => stripVTControlCharacters(text).trim();
      resolve({ isGood: code === 0, stdout: plain(stdout), stderr: plain(stderr) });
    });
  });
}

const PASSED_ON = new Set([
  ...['PATH', 'PATHEXT', 'SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'COMSPEC', 'OS'],
  ...['HOME', 'USER', 'LOGNAME', 'USERNAME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH'],
  ...['APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'TEMP', 'TMP', 'TMPDIR', 'LANG'],
  ...['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY', 'NODE_USE_ENV_PROXY'],
  ...['NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE', 'SSL_CERT_DIR'],
  ...['CF_API_TOKEN', 'CF_API_KEY', 'CF_EMAIL', 'CF_ACCOUNT_ID'], // older names that still work
  ...['DBUS_SESSION_BUS_ADDRESS', 'NPM_CONFIG_PREFIX'], // to find the keyring, where the login can be
]);
const PASSED_ON_PREFIXES = ['CLOUDFLARE_', 'WRANGLER_', 'XDG_', 'LC_'];
/** These would deploy another Worker than the one in the config file. */
const NOT_PASSED_ON = ['CLOUDFLARE_ENV', 'WRANGLER_CI_OVERRIDE_NAME'];

/**
 * A list of what is let through, not of what is kept out. Wrangler registers a workers.dev subdomain without asking
 * when it finds the variable of an AI agent, and the names of those change.
 */
export function wranglerEnv(from: NodeJS.ProcessEnv, output: string): NodeJS.ProcessEnv {
  const own = {
    WRANGLER_OUTPUT_FILE_PATH: output,
    // No log files, and no request contents in the output, whatever the environment says: the admin key is in one.
    WRANGLER_WRITE_LOGS: 'false',
    WRANGLER_LOG_SANITIZE: 'true',
    WRANGLER_LOG: 'log', // a quieter one leaves out what `requireLogin` looks for
  };
  const passed = Object.entries(from).filter(([name]) => {
    const upper = name.toUpperCase(); // Windows ignores case
    if (upper in own || NOT_PASSED_ON.includes(upper)) return false;
    return PASSED_ON.has(upper) || PASSED_ON_PREFIXES.some((prefix) => upper.startsWith(prefix));
  });
  return { ...Object.fromEntries(passed), ...own };
}

/** A line of Wrangler's machine-readable output. */
interface Entry {
  type?: string;
  targets?: string[];
  code?: number;
  message?: string;
}

/** Nothing for half a line, which a Wrangler that was killed can leave. */
function toEntry(line: string): Entry[] {
  try {
    return [JSON.parse(line)];
  } catch {
    return [];
  }
}

/** Why Wrangler stopped. */
class WranglerError extends Error {
  readonly code: number | undefined;
  readonly stdout: string;

  constructor(text: string, code: number | undefined, stdout: string) {
    super(text);
    this.code = code;
    this.stdout = stdout;
  }
}

export class Wrangler {
  readonly #program: Program;
  readonly #scratch: string;
  readonly #stop: AbortSignal;

  /**
   * `scratch` is a private folder for the files that Wrangler reads and writes. The admin key is in one of them, so
   * the caller removes it, however this ends.
   */
  constructor(program: Program, scratch: string, stop: AbortSignal) {
    this.#program = program;
    this.#scratch = scratch;
    this.#stop = stop;
  }

  async requireLogin(): Promise<void> {
    // What it prints on success has the user's e-mail address in it, so it goes nowhere.
    await this.#call(['whoami', '--json']).catch((error) => {
      if (error instanceof WranglerError && /"loggedIn":\s*false/.test(error.stdout)) {
        throw new Error(
          `You are not logged in to Cloudflare. Log in with this command, then run setup again:\n\n  ${LOGIN}`,
        );
      }
      throw explain(error, 'check your Cloudflare login');
    });
  }

  /** Asked before the deploy: that one hides this error, goes on, and fails with another one. */
  async requireStorage(): Promise<void> {
    await this.#call(['r2', 'bucket', 'list']).catch((error) => {
      throw explain(error, 'look at the storage (R2) of your Cloudflare account');
    });
  }

  /** Whether the account has a Worker with the name in our config file. A deploy would replace it without asking. */
  async hasWorker(): Promise<boolean> {
    try {
      await this.#call(['deployments', 'list', '--json']);
      return true;
    } catch (error) {
      if (error instanceof WranglerError && NO_SUCH_WORKER.includes(error.code ?? 0)) return false;
      throw explain(error, 'look for the Worker in your Cloudflare account');
    }
  }

  /** Creates or updates the Worker and its bucket. Gives the Worker's address, `https://<host>`. */
  async deploy(adminKey: string): Promise<string> {
    const secrets = path.join(this.#scratch, 'secrets.json');
    // JSON, because the other format it takes replaces $NAME. It cannot be written in place of something else.
    await writeFile(secrets, JSON.stringify({ ADMIN_KEY: adminKey }), { mode: 0o600, flag: 'wx' });
    const entries = await this.#call(['deploy', '--secrets-file', secrets]).catch((error) => {
      throw explain(error, 'deploy', adminKey);
    });
    const targets = entries.find((entry) => entry.type === 'deploy')?.targets ?? [];
    const address = targets.find(isWorkersDev);
    if (!address) throw new Error('Wrangler deployed, but gave no workers.dev address');
    return new URL(address).origin;
  }

  async #call(args: string[]): Promise<Entry[]> {
    const output = path.join(this.#scratch, 'output.jsonl');
    await rm(output, { force: true });
    const config = path.join(this.#program.folder, 'wrangler.jsonc');
    // Without --env-file it reads .env files itself, and what `wranglerEnv` keeps out could come back in. The file
    // must exist: Node takes this option for its own, also behind the name of the script.
    const empty = path.join(this.#scratch, 'empty.env');
    await writeFile(empty, '');
    const fixed = ['--config', config, '--env-file', empty];
    const env = wranglerEnv(process.env, output);
    const ended = await run(this.#program, [...args, ...fixed], env, this.#stop);
    const lines = (await readFile(output, 'utf8').catch(() => '')).split('\n').filter(Boolean);
    const entries = lines.flatMap(toEntry);
    if (ended.isGood) return entries;
    const failure = entries.find((entry) => entry.type === 'command-failed');
    // Its message is often only "a request failed", and what it printed has the reason. Not its normal output: after a
    // refused login that has the user's e-mail address and accounts.
    const text = [failure?.message, ended.stderr].filter(Boolean).join('\n\n');
    throw new WranglerError(text || 'It ended without saying why', failure?.code, ended.stdout);
  }
}

/** A target can also be a route or a domain of the user's own, with or without https:// in front. */
const isWorkersDev = (target: string): boolean =>
  URL.canParse(target) &&
  target.startsWith('https://') &&
  new URL(target).hostname.endsWith('.workers.dev');

/** Says what to do about a failure, when that is known. Otherwise it repeats Wrangler's text, without the key. */
function explain(error: unknown, attempt: string, secret?: string): Error {
  if (!(error instanceof WranglerError)) return error as Error;
  const { code } = error;
  let { message } = error;
  if (secret) {
    // As it is, and as JSON writes it.
    for (const form of [secret, JSON.stringify(secret).slice(1, -1)]) {
      message = message.replaceAll(form, '[admin key]');
    }
  }
  if (code === NOT_ENABLED || /enable R2/i.test(message)) {
    return new Error(
      'Storage (R2) is not enabled in your Cloudflare account. Open https://dash.cloudflare.com, then ' +
        'Storage & databases > R2 > Overview, and complete the checkout. It is free up to a limit, but Cloudflare ' +
        'asks for a payment method. Then run setup again',
    );
  }
  if (/register a workers\.dev subdomain/i.test(message)) {
    const address = /https:\/\/dash\.cloudflare\.com\/[\w/-]+/.exec(message)?.[0];
    return new Error(
      'Your Cloudflare account has no workers.dev address yet. It is the first part of your share links, so choose ' +
        `one you don't mind sharing: ${address ?? 'https://dash.cloudflare.com, Workers & Pages'}\nThen run setup again`,
    );
  }
  if (/More than one account/i.test(message)) {
    // Its list has a line for each: `name`: `id`.
    const accounts = new Set(message.match(/^\s*`.*`: `[0-9a-f]+`$/gm)?.map((line) => line.trim()));
    return new Error(
      'Your login has several Cloudflare accounts. Put the id of the one to use in the environment variable ' +
        `CLOUDFLARE_ACCOUNT_ID, then run setup again:\n\n  ${[...accounts].join('\n  ')}`,
    );
  }
  if (REFUSED.includes(code ?? 0)) {
    return new Error(
      `Cloudflare did not let Wrangler ${attempt}. Log in again with this command, then run setup again:\n\n  ` +
        `${LOGIN}\n\nIf you use an API token instead, it must be allowed to edit Workers and R2`,
    );
  }
  return new Error(`Wrangler could not ${attempt}. It said:\n\n${message}`);
}
