import { access } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import { fileURLToPath } from 'node:url';
import { createHandler } from '@lazylocal/worker';
import { localAssets, localStorage } from '@lazylocal/worker/local';
import { createSite } from '@lazylocal/worker/site';
import { loadConfig, requireAdminKey } from './config.ts';

/** This computer only. A phone could not use the page over plain http anyway. */
const HOST = '127.0.0.1';

export interface Served {
  /** `http://127.0.0.1:<port>` */
  url: string;
  store: string;
  /** True when this run made the admin key and saved it in the config file. */
  isNewAdminKey: boolean;
  close(): Promise<void>;
}

async function pageFolder(): Promise<string> {
  const web = path.dirname(fileURLToPath(import.meta.resolve('@lazylocal/web/package.json')));
  const folder = path.join(web, 'dist');
  await access(path.join(folder, 'index.html')).catch(() => {
    throw new Error('The page is not built yet. Run: pnpm --filter @lazylocal/web build');
  });
  return folder;
}

/** Runs the Worker's API and the page from the local folder store, without Cloudflare. Port 0: any free port. */
export async function serve(configFile: string, port: number): Promise<Served> {
  const config = await loadConfig(configFile);
  const store = path.resolve(path.dirname(path.resolve(configFile)), config.store);
  const page = await pageFolder();
  const { adminKey, isNew } = await requireAdminKey(configFile);
  const site = createSite(createHandler(localStorage(store), adminKey), localAssets(page));

  const server = createServer((request, response) => {
    answer(site, origin, request, response).catch(() => {
      // An address that is not one, or the other side went away half-way. The handler logs its own faults.
      if (response.headersSent) response.destroy();
      else response.writeHead(400).end();
    });
  });
  let origin = '';
  await new Promise<void>((resolve, reject) => {
    server.once('error', (error: NodeJS.ErrnoException) => {
      const isTaken = error.code === 'EADDRINUSE';
      reject(isTaken ? new Error(`Port ${port} is in use. Choose another with --port`) : error);
    });
    server.listen(port, HOST, resolve);
  });
  // As a URL writes it (port 80 is left out), so that it can be the config file's "server" as it is.
  origin = new URL(`http://${HOST}:${(server.address() as AddressInfo).port}`).origin;

  return {
    url: origin,
    store,
    isNewAdminKey: isNew,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      }),
  };
}

/** Passes one Node request through the Worker's handler, which works with web requests and answers. */
async function answer(
  site: (request: Request) => Promise<Response>,
  origin: string,
  incoming: IncomingMessage,
  outgoing: ServerResponse,
): Promise<void> {
  const { method = 'GET', url = '' } = incoming;
  // Anything else could turn the address below into another host's.
  if (!url.startsWith('/')) throw new Error('Not a path');
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    for (const one of [value].flat()) if (one !== undefined) headers.append(name, one);
  }
  const hasBody = method !== 'GET' && method !== 'HEAD';
  // The address is this server's own, whatever the Host header says: share links are built from it.
  const request = new Request(`${origin}${url}`, {
    method,
    headers,
    body: hasBody ? (Readable.toWeb(incoming) as ReadableStream<Uint8Array>) : null,
    duplex: 'half',
  });
  const response = await site(request);
  const start = () => {
    outgoing.statusCode = response.status;
    outgoing.setHeaders(response.headers);
  };
  const reader = response.body?.getReader();
  if (!reader) {
    start();
    outgoing.end();
    return;
  }
  // The first part is read before anything is sent: a file that cannot be read is still a proper 500.
  let part: Awaited<ReturnType<typeof reader.read>>;
  try {
    part = await reader.read();
  } catch (error) {
    console.error('Request failed:', method, url.split('?')[0], error);
    outgoing.writeHead(500).end();
    return;
  }
  const parts = async function* () {
    try {
      for (; !part.done; part = await reader.read()) yield part.value;
    } finally {
      // The other side went away, or the file broke half-way: let go of it.
      await reader.cancel().catch(() => {});
    }
  };
  start();
  await pipeline(Readable.from(parts()), outgoing);
}
