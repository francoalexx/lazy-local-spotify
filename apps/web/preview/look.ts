// `pnpm --filter @lazylocal/web look`: the page with made-up songs, for this computer and a phone on the same Wi-Fi.
// Nothing here is part of the built page. Why it works this way: docs/glass-look.md, "Seeing it: the preview".
import { createSocket } from 'node:dgram';
import { readdir, readFile } from 'node:fs/promises';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { type ErrorCode, ErrorCodeSchema, type Track } from '@lazylocal/contracts';
import { build } from 'vite';
import { HUES, manifestOf, SITUATIONS, type Situation } from './situations.ts';

const ROOT = path.join(import.meta.dirname, '..');
const BUILD = path.join(ROOT, 'node_modules/.cache/look');
const FIRST_PORT = 4180;
/** Any token of the right form: the preview does not check it. */
const TOKEN = 'A'.repeat(43);
/** What apps/worker/src/site.ts sends. */
const PAGE_POLICY =
  "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; " +
  "form-action 'none'; frame-ancestors 'none'";
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

async function buildPage(): Promise<void> {
  await build({
    root: ROOT,
    logLevel: 'warn',
    // The page takes only https links, or ones to the same computer. A phone would open http://192.168.…
    define: { 'location.origin': JSON.stringify('https://preview.example') },
    build: { outDir: BUILD, emptyOutDir: true },
    plugins: [
      {
        name: 'preview-phone',
        transformIndexHtml: {
          order: 'pre',
          handler: () => [
            {
              tag: 'script',
              attrs: { type: 'module', src: '/preview/phone.ts' },
              injectTo: 'head-prepend',
            },
          ],
        },
      },
    ],
  });
}

/** By URL path. Only these files can be asked for, so a phone on the Wi-Fi sees nothing else of this computer. */
async function readBuild(): Promise<Map<string, Buffer>> {
  const files = await readdir(BUILD, { recursive: true, withFileTypes: true });
  const entries = files
    .filter((file) => file.isFile())
    .map(async (file): Promise<[string, Buffer]> => {
      const full = path.join(file.parentPath, file.name);
      return [`/${path.relative(BUILD, full).replaceAll('\\', '/')}`, await readFile(full)];
    });
  return new Map(await Promise.all(entries));
}

function linkTo({ packId, isFirstVisit, fails }: Situation, hue: string): string {
  const first = isFirstVisit ? '&first' : '';
  const sharing = fails === 'sharing' ? '&cannot-share' : '';
  const token = fails === 'half a link' ? '' : TOKEN;
  return `/p/${packId}?hue=${hue}${first}${sharing}#t=${token}`;
}

function listPage(): string {
  const items = SITUATIONS.map((situation) => {
    const links = HUES.map(
      (hue) => `<a class="${hue}" href="${linkTo(situation, hue)}">${hue}</a>`,
    );
    const note = situation.note ? `<p>${situation.note}</p>` : '';
    return `<li><h2>${situation.name}</h2>${note}<div>${links.join('')}</div></li>`;
  });
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Lazy Local: preview</title>
<style>
  body { max-width: 34rem; margin: 0 auto; padding: 24px 20px 60px; background: #05060a; color: #ececf1;
    font: 17px/1.45 system-ui, sans-serif; }
  h1, h2, p { margin: 0 } h1 { font-size: 26px } h2 { font-size: 17px } p { color: #b6b7c4; font-size: 15px }
  ul { margin: 20px 0 0; padding: 0; list-style: none } li { padding: 16px 0; border-top: 1px solid #26272e }
  div { display: flex; gap: 10px; margin-top: 10px }
  a { flex: 1; padding: 11px 0; border-radius: 10px; color: #0b0b0f; font-weight: 600; text-align: center;
    text-decoration: none }
  .violet { background: #a78bfa } .orange { background: #fb923c } .teal { background: #2dd4bf }
</style>
<h1>Lazy Local: preview</h1><p>Invented songs. Nothing is saved or sent anywhere.</p>
<ul>${items.join('\n')}</ul></html>`;
}

function sendJson(response: ServerResponse, status: number, body: object): void {
  response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
}

function refuse(response: ServerResponse, status: number, code: ErrorCode) {
  sendJson(response, status, { error: { code, message: 'From the preview' } });
}

/** At the pace of a phone's connection, so that the progress bar can be seen. It starts with its hash: phone.ts. */
async function sendSong(response: ServerResponse, { sha256, sizeBytes }: Track): Promise<void> {
  const PARTS = 20;
  const song = Buffer.alloc(sizeBytes);
  song.write(sha256);
  response.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': sizeBytes });
  for (let part = 0; part < PARTS && !response.destroyed; part += 1) {
    const at = (share: number) => Math.round((sizeBytes * share) / PARTS);
    response.write(song.subarray(at(part), at(part + 1)));
    await pause(80);
  }
  response.end();
}

async function answerApi(
  response: ServerResponse,
  method: string,
  situation: Situation,
  what: string,
): Promise<void> {
  const { fails, saved } = situation;
  if (fails === 'connection') {
    response.destroy();
    return;
  }
  const { data: code } = ErrorCodeSchema.safeParse(fails);
  if (code) return refuse(response, 400, code);
  const manifest = manifestOf(situation);
  const { tracks } = manifest;
  if (what === 'manifest') return sendJson(response, 200, manifest);
  if (what === 'saved' && method === 'POST') {
    if (fails === 'recording') return refuse(response, 400, 'bad_request');
    response.writeHead(204).end();
    return;
  }
  if (what === 'saved') {
    const entries = tracks.slice(0, saved).map(({ sha256 }) => [sha256, '2026-12-25T18:04:11Z']);
    return sendJson(response, 200, { saved: Object.fromEntries(entries) });
  }
  const index = tracks.findIndex(({ sha256 }) => what === `tracks/${sha256}`);
  const track = tracks[index];
  // This error is one the page does not try again by itself, so the result shows at once.
  if (!track || (fails === 'one song' && index === 1)) return refuse(response, 404, 'not_in_pack');
  await sendSong(response, track);
}

/** The address a phone on the same network can use: the one this computer uses itself. Sends nothing. */
function ownAddress(): Promise<string | null> {
  return new Promise((resolve) => {
    const socket = createSocket('udp4');
    const end = (address: string | null) => {
      socket.close();
      resolve(address);
    };
    socket.once('error', () => end(null));
    // An address kept free for examples. Choosing the way to it is enough to learn the address at this end.
    socket.connect(9, '192.0.2.1', () => end(socket.address().address));
  });
}

await buildPage();
const files = await readBuild();
const page = files.get('/index.html') as Buffer;
files.delete('/index.html'); // like the Worker, only at a link's address

const server = createServer((request, response) => {
  const url = URL.parse(request.url ?? '', 'http://preview.example');
  if (!url) {
    response.writeHead(400).end();
    return;
  }
  const { pathname } = url;
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  if (pathname === '/') {
    response.writeHead(200, { 'Content-Type': TYPES['.html'] }).end(listPage());
    return;
  }
  const [, packId, what] = /^\/api\/v1\/packs\/([^/]+)\/(.+)$/.exec(pathname) ?? [];
  const situation = SITUATIONS.find((one) => one.packId === packId);
  if (situation && what) {
    request.resume();
    answerApi(response, request.method ?? 'GET', situation, what).catch(() => response.destroy());
    return;
  }
  const isPage = /^\/p\/[^/]+$/.test(pathname);
  const body = isPage ? page : files.get(pathname);
  const headers = {
    'Content-Security-Policy': PAGE_POLICY,
    'Content-Type': (isPage ? TYPES['.html'] : TYPES[path.extname(pathname)]) ?? 'text/plain',
  };
  response.writeHead(body ? 200 : 404, headers).end(body ?? 'Not found');
});

let port = FIRST_PORT;
server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EADDRINUSE' || port >= FIRST_PORT + 20) throw error;
  port += 1; // another preview is running
  server.listen(port);
});
server.on('listening', async () => {
  const { port: open } = server.address() as AddressInfo;
  const address = await ownAddress();
  console.log(`\nOn this computer:            http://localhost:${open}/`);
  if (address) console.log(`On a phone, the same Wi-Fi:  http://${address}:${open}/`);
  else console.log('This computer is not on a network, so a phone cannot open the preview.');
  // With a VPN, a cable or a virtual machine, the first one may not be the Wi-Fi.
  for (const [name, addresses = []] of Object.entries(networkInterfaces())) {
    for (const { address: other, family, internal } of addresses) {
      // 169.254 is what an adapter without a network gives itself.
      const isUsable = family === 'IPv4' && !internal && !other.startsWith('169.254.');
      if (!isUsable || other === address) continue;
      console.log(`  If that does not open:     http://${other}:${open}/ (${name})`);
    }
  }
  console.log('\nIf Windows asks whether to allow it, choose private networks. Ctrl+C stops it.');
});
server.listen(port);
