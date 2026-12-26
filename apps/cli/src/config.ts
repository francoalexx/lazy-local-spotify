import { randomBytes, randomInt } from 'node:crypto';
import { readFile, realpath, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { isPackId } from '@lazylocal/contracts';
import { isMissing, messageOf, writeAtomic } from './files.ts';

export const DEFAULT_CONFIG_FILE = path.join(homedir(), '.lazylocal', 'config.json');

export interface Pack {
  id: string;
  title: string;
  /** The source folder, as an absolute path. This is how a later run finds the pack again. */
  folder: string;
}

export interface Config {
  /** The local folder store. A relative path starts at the config file's folder. */
  store: string;
  /** A program name on PATH, or an absolute path. */
  ffmpeg: string;
  ffprobe: string;
  /** Where packs are uploaded: `https://<host>`, or `lazylocal serve` on this computer. `null`: nowhere. */
  server: string | null;
  /** The sender's secret for that server. `lazylocal serve` makes one when there is none. */
  adminKey: string | null;
  packs: Pack[];
}

const DEFAULTS: Config = {
  store: 'store',
  ffmpeg: 'ffmpeg',
  ffprobe: 'ffprobe',
  server: null,
  adminKey: null,
  packs: [],
};

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/** `https://<host>` with nothing after it. Plain http only on this computer: the admin key travels with it. */
function isServer(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  const isSafe =
    url.protocol === 'https:' || (url.protocol === 'http:' && LOCAL_HOSTS.includes(url.hostname));
  return isSafe && url.origin === value;
}

const isText = (value: unknown): boolean => typeof value === 'string' && value !== '';

// path.relative knows that Windows ignores case. An id is compared as it is: it is always lower case.
const isSame = (a: string, b: string): boolean => path.relative(a, b) === '';

function check(config: Config): void {
  const unknown = Object.keys(config).filter((key) => !(key in DEFAULTS));
  if (unknown.length > 0) throw new Error(`unknown setting: ${unknown.join(', ')}`);
  for (const key of ['store', 'ffmpeg', 'ffprobe'] as const) {
    if (!isText(config[key])) throw new Error(`"${key}" must be a text`);
  }
  if (config.server !== null && !(isText(config.server) && isServer(config.server))) {
    throw new Error(
      '"server" must be an address like https://example.com, with nothing after it (http only for localhost)',
    );
  }
  if (config.adminKey !== null && !isText(config.adminKey)) {
    throw new Error('"adminKey" must be a text');
  }
  const isPack = (pack: Partial<Pack> | null): boolean =>
    isPackId(String(pack?.id)) && isText(pack?.title) && isText(pack?.folder);
  if (!Array.isArray(config.packs) || !config.packs.every(isPack)) {
    throw new Error('"packs" must be a list of { "id": "pk_…", "title", "folder" }');
  }
  for (const key of ['id', 'folder'] as const) {
    const values = config.packs.map((pack) => pack[key]);
    const repeated = values.find((a, index) => values.findIndex((b) => isSame(a, b)) !== index);
    if (repeated) throw new Error(`two packs have the ${key} ${repeated}`);
  }
}

/** The settings as written in the file, over the defaults. No file yet: the defaults. */
export async function loadConfig(file: string): Promise<Config> {
  try {
    const config: Config = { ...DEFAULTS, ...JSON.parse(await readFile(file, 'utf8')) };
    check(config);
    return config;
  } catch (error) {
    if (isMissing(error)) return DEFAULTS;
    // A JSON error quotes the text around it, and that can be the admin key.
    const reason = error instanceof SyntaxError ? 'it is not valid JSON' : messageOf(error);
    throw new Error(`Cannot use the config file ${file}: ${reason}`);
  }
}

export const findPack = (config: Config, folder: string): Pack | undefined =>
  config.packs.find((pack) => isSame(pack.folder, folder));

/** The pack a command names: its id, or its folder, which may be gone by now. */
export async function resolvePack(config: Config, target: string): Promise<Pack | undefined> {
  if (isPackId(target)) return config.packs.find((pack) => pack.id === target);
  return findPack(config, await realpath(target).catch(() => path.resolve(target)));
}

/** Changes the file as it is now: another command, or the user, may have changed it since it was read. */
async function changeConfig(file: string, change: (config: Config) => Config): Promise<Config> {
  const current = await loadConfig(file);
  const config = change(current);
  if (config === current) return current;
  // Only the user may read it: it can hold the admin key.
  const text = `${JSON.stringify(config, null, 2)}\n`;
  await writeAtomic(file, (temporary) => writeFile(temporary, text, { mode: 0o600 }));
  return config;
}

export async function addPack(file: string, pack: Pack): Promise<void> {
  await changeConfig(file, (config) => {
    if (findPack(config, pack.folder)) {
      throw new Error(`Another send has just registered ${pack.folder}. Send again`);
    }
    return { ...config, packs: [...config.packs, pack] };
  });
}

/** The admin key in the file. When there is none, a new one is made and saved. */
export async function requireAdminKey(file: string): Promise<{ adminKey: string; isNew: boolean }> {
  let isNew = false;
  const config = await changeConfig(file, (current) => {
    isNew = current.adminKey === null;
    return isNew ? { ...current, adminKey: randomBytes(32).toString('base64url') } : current;
  });
  return { adminKey: config.adminKey as string, isNew };
}

/** Sets the server's address. Gives the one that was there. */
export async function setServer(file: string, server: string): Promise<string | null> {
  let previous: string | null = null;
  await changeConfig(file, (config) => {
    previous = config.server;
    return previous === server ? config : { ...config, server };
  });
  return previous;
}

export function newPack(folder: string): Pack {
  const random = Array.from({ length: 8 }, () => randomInt(36).toString(36)).join('');
  // The root of a drive has no name of its own.
  return { id: `pk_${random}`, title: path.basename(folder) || folder, folder };
}
