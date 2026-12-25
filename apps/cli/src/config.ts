import { randomInt } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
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
  packs: Pack[];
}

const DEFAULTS: Config = { store: 'store', ffmpeg: 'ffmpeg', ffprobe: 'ffprobe', packs: [] };

const isText = (value: unknown): boolean => typeof value === 'string' && value !== '';

// path.relative knows that Windows ignores case. An id is compared as it is: it is always lower case.
const isSame = (a: string, b: string): boolean => path.relative(a, b) === '';

function check(config: Config): void {
  const unknown = Object.keys(config).filter((key) => !(key in DEFAULTS));
  if (unknown.length > 0) throw new Error(`unknown setting: ${unknown.join(', ')}`);
  for (const key of ['store', 'ffmpeg', 'ffprobe'] as const) {
    if (!isText(config[key])) throw new Error(`"${key}" must be a text`);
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
    throw new Error(`Cannot use the config file ${file}: ${messageOf(error)}`);
  }
}

export const findPack = (config: Config, folder: string): Pack | undefined =>
  config.packs.find((pack) => isSame(pack.folder, folder));

/** Adds the pack to the file as it is now: another send, or the user, may have changed it during this one. */
export async function addPack(file: string, pack: Pack): Promise<void> {
  const config = await loadConfig(file);
  if (findPack(config, pack.folder)) {
    throw new Error(`Another send has just registered ${pack.folder}. Send again`);
  }
  const text = JSON.stringify({ ...config, packs: [...config.packs, pack] }, null, 2);
  await writeAtomic(file, (temporary) => writeFile(temporary, `${text}\n`));
}

export function newPack(folder: string): Pack {
  const random = Array.from({ length: 8 }, () => randomInt(36).toString(36)).join('');
  // The root of a drive has no name of its own.
  return { id: `pk_${random}`, title: path.basename(folder) || folder, folder };
}
