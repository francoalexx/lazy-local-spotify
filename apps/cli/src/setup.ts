import { mkdir, readdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { loadConfig, requireAdminKey, setServer } from './config.ts';
import { isInside, isMissing, realTarget } from './files.ts';
import { findVite, findWrangler, type Program, run, Wrangler } from './wrangler.ts';

/** The programs that setup starts. The tests give stand-ins. */
export interface Tools {
  wrangler: Program;
  vite: Program;
}

/**
 * Deploys the Worker and the page to the user's own Cloudflare account, and makes the config file ready for `send`.
 * Safe to run again: it keeps the admin key, and Wrangler finds the bucket and the Worker by their names.
 */
export async function setup(
  configFile: string,
  log: (line: string) => void,
  tools: Tools = { wrangler: findWrangler(), vite: findVite() },
): Promise<void> {
  const file = path.resolve(configFile);
  await requireOutside(tools.vite.folder, file);

  // The key is in temporary files for a moment. A signal must not end this process while they are there.
  const stop = new AbortController();
  const onSignal = () => stop.abort(new Error('Stopped. Run setup again to finish'));
  for (const signal of SIGNALS) process.on(signal, onSignal);
  let scratch: string | undefined;
  try {
    scratch = await claimScratch(await realTarget(path.dirname(file)));
    await deploy(file, log, tools, scratch, stop.signal);
  } finally {
    if (scratch) await rm(scratch, { recursive: true, force: true });
    for (const signal of SIGNALS) process.off(signal, onSignal);
  }
}

const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

async function deploy(
  file: string,
  log: (line: string) => void,
  tools: Tools,
  scratch: string,
  stop: AbortSignal,
): Promise<void> {
  const config = await loadConfig(file);
  const wrangler = new Wrangler(tools.wrangler, scratch, stop);
  log('Checking your Cloudflare account…');
  await wrangler.requireLogin();
  await wrangler.requireStorage();
  // With a key, this is a second run, or one after a run that stopped half-way.
  if (config.adminKey === null && (await wrangler.hasWorker())) {
    throw new Error(
      `Your Cloudflare account already has a Worker called lazylocal, and ${file} has no admin key for it. ` +
        'If you set it up on another computer, copy the config file from there. ' +
        'If it is something else, delete or rename it first. Nothing was changed',
    );
  }

  log('Building the page…');
  const built = await run(tools.vite, ['build'], process.env, stop);
  if (!built.isGood) {
    const said = `${built.stdout}\n${built.stderr}`.trim();
    throw new Error(`The page could not be built:\n\n${said}`);
  }

  // Saved before the deploy: a run that stops after it must not lose the key.
  const { adminKey, isNew } = await requireAdminKey(file);
  if (isNew) log(`Made an admin key and saved it in ${file}. Keep that file to yourself.`);

  await requirePrivate(adminKey, path.join(tools.vite.folder, 'dist'));

  log('Deploying the Worker "lazylocal" and its storage. This can take a minute…');
  const server = await wrangler.deploy(adminKey);
  const previous = await setServer(file, server);
  log(`Your server is ${server}`);
  if (previous !== null && previous !== server) {
    log(`${file} now names it as "server", in place of ${previous}.`);
  } else {
    log(`${file} names it as "server".`);
  }
  log('A new address can take a few minutes to work. Then: lazylocal send <folder>');
}

/**
 * The build empties a folder in the page's folder, and the deploy makes that one public. So the config file may not be
 * there: not by its name, not by where its own folder really is, and not by where it links to.
 */
async function requireOutside(page: string, file: string): Promise<void> {
  const parent = await realTarget(path.dirname(file));
  const places = [file, path.join(parent, path.basename(file)), await realTarget(file)];
  const real = await realTarget(page);
  if (places.some((place) => isInside(page, place) || isInside(real, place))) {
    throw new Error(`The config file ${file} must be outside ${page}`);
  }
}

/**
 * The last look before the deploy: is the key in a file that would become public? A link in the page's folder can
 * bring the config file there, whatever its path says: the build copies what a link leads to, and removes links.
 */
async function requirePrivate(adminKey: string, built: string): Promise<void> {
  const files = await readdir(built, { recursive: true, withFileTypes: true }).catch((error) => {
    if (isMissing(error)) return []; // Wrangler says so itself
    throw error;
  });
  const written = JSON.stringify(adminKey).slice(1, -1);
  for (const entry of files.filter((entry) => entry.isFile())) {
    const file = path.join(entry.parentPath, entry.name);
    const text = await readFile(file, 'utf8');
    if (text.includes(adminKey) || text.includes(written)) {
      throw new Error(
        `Your admin key is in ${file}, and a deploy would make that file public. Nothing was deployed. ` +
          "The page's folder has a link to your config file or its folder: remove that link",
      );
    }
  }
}

/**
 * Makes an empty folder that only the user can open. It has the id of this process in its name, so it also shows other
 * runs that this one is busy: two at once could each make an admin key. One that a killed run left, with the key in
 * it, is removed.
 */
async function claimScratch(parent: string): Promise<string> {
  const own = path.join(parent, `.lazylocal-setup-${process.pid}.tmp`);
  await rm(own, { recursive: true, force: true });
  await mkdir(parent, { recursive: true });
  await mkdir(own, { mode: 0o700 });
  for (const name of await readdir(parent)) {
    const other = path.join(parent, name);
    const id = Number(/^\.lazylocal-setup-(\d+)\.tmp$/.exec(name)?.[1]);
    if (!id || other === own) continue;
    if (isRunning(id)) {
      await rm(own, { recursive: true });
      throw new Error(
        `Another setup is running (process ${id}). Wait for it. If there is none, delete ${other}`,
      );
    }
    await rm(other, { recursive: true, force: true });
  }
  return own;
}

function isRunning(id: number): boolean {
  try {
    process.kill(id, 0); // sends nothing
    return true;
  } catch (error) {
    // It is there, but it is not ours to signal.
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}
