import path from 'node:path';
import { loadConfig, requireAdminKey, setServer } from './config.ts';
import { isInside, realTarget } from './files.ts';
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
  const config = await loadConfig(file);
  // The build empties the page's folder, and a deploy makes public what is in it.
  if (isInside(await realTarget(tools.vite.folder), await realTarget(file))) {
    throw new Error(`The config file ${file} must be outside ${tools.vite.folder}`);
  }

  const wrangler = new Wrangler(
    tools.wrangler,
    path.join(path.dirname(file), '.lazylocal-setup.tmp'),
  );
  try {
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
    const built = await run(tools.vite, ['build'], process.env);
    if (!built.isGood) throw new Error(`The page could not be built:\n\n${built.text}`);

    // Saved before the deploy: a run that stops after it must not lose the key.
    const { adminKey, isNew } = await requireAdminKey(file);
    if (isNew) log(`Made an admin key and saved it in ${file}. Keep that file to yourself.`);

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
  } finally {
    await wrangler.close();
  }
}
