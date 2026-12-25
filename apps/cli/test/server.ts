import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach } from 'vitest';
import { type Served, serve } from '../src/serve.ts';
import { config, home } from './sandbox.ts';

// For each test of the file that imports this: `lazylocal serve` on a free port, with a home of its own, and the
// sender's config file pointing to it. So the sender's own store must stay empty.
export let served: Served;
export let adminKey: string;
let serverHome: string;

beforeEach(async () => {
  serverHome = path.join(home, '..', 'server');
  const serverConfig = path.join(serverHome, 'config.json');
  served = await serve(serverConfig, 0);
  adminKey = JSON.parse(readFileSync(serverConfig, 'utf8')).adminKey;
  mkdirSync(home);
  writeFileSync(config, JSON.stringify({ server: served.url, adminKey }));
});
afterEach(() => served.close());

/** A file in the server's store. */
export const onServer = (...parts: string[]): string => path.join(serverHome, 'store', ...parts);
