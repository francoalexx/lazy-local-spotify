import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  type Manifest,
  ManifestSchema,
  PostSavedRequestSchema,
  type Track,
} from '@lazylocal/contracts';
import notInPack from '@lazylocal/contracts/fixtures/error.valid-not-in-pack.json' with {
  type: 'json',
};
import fixture from '@lazylocal/contracts/fixtures/manifest.valid.json' with { type: 'json' };
import { test as base, type Page, type Route } from '@playwright/test';

export const TOKEN = 'q83vEjRWeJCrze8SNFZ4kKvN7xI0VniQq83vEjRWeJA';
export const PACK_URL = `/p/${fixture.packId}#t=${TOKEN}`;

const DIST = new URL('../dist/', import.meta.url);
const API = `/api/v1/packs/${fixture.packId}/`;
// Strict on purpose: it proves that the page needs no inline script or style and no other host.
const PAGE_POLICY =
  "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'";

export const bytesOf = (index: number): Buffer =>
  Buffer.from(`mp3 bytes of song ${index}. `.repeat(500));
const sha256 = (data: Buffer | string): string => createHash('sha256').update(data).digest('hex');

/** Every song a test has made, by hash. */
const songBytes = new Map<string, Buffer>();

/** A valid manifest with `count` tracks: Song 1, Song 2 and so on. */
function makeManifest(count: number): Manifest {
  const tracks = Array.from({ length: count }, (_, i): Track => {
    const bytes = bytesOf(i + 1);
    const hash = sha256(bytes);
    songBytes.set(hash, bytes);
    return {
      ...(fixture.tracks[0] as Track),
      sha256: hash,
      sourceSha256: sha256(`source ${i + 1}`),
      filename: `Artist - Song ${i + 1}.mp3`,
      title: `Song ${i + 1}`,
      sizeBytes: bytes.length,
    };
  });
  return ManifestSchema.parse({ ...fixture, tracks });
}

export interface Answer {
  status: number;
  /** An object is sent as JSON, anything else as plain text. */
  body: object | string;
}

export type Interception = Answer | 'offline' | undefined;

const NOT_IN_PACK: Answer = { status: 404, body: notInPack };

/** Stands in for the Worker. Tests change its fields; `intercept` answers first when it returns something. */
export class StubServer {
  manifest = makeManifest(2);
  saved: Record<string, string> = {};
  intercept: (method: string, path: string) => Interception | Promise<Interception> = () =>
    undefined;
  readonly calls: { method: string; path: string; authorization: string | undefined }[] = [];
  readonly posts: string[][] = [];
  mostDownloadsAtOnce = 0;
  #downloads = 0;

  setSongs(count: number): void {
    this.manifest = makeManifest(count);
  }

  /** The API path of Song `number`. */
  track(number: number): string {
    return `tracks/${this.hash(number)}`;
  }

  hash(number: number): string {
    return sha256(bytesOf(number));
  }

  count(method: string, path: string): number {
    return this.calls.filter((call) => call.method === method && call.path === path).length;
  }

  async handle(route: Route): Promise<void> {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (!pathname.startsWith(API)) return serveBuiltFile(route, pathname);

    const method = request.method();
    const path = pathname.slice(API.length);
    this.calls.push({ method, path, authorization: request.headers().authorization });
    const answer =
      (await this.intercept(method, path)) ?? (await this.#answer(method, path, request));
    if (answer === 'offline') return route.abort('internetdisconnected');
    if (Buffer.isBuffer(answer)) return route.fulfill({ contentType: 'audio/mpeg', body: answer });
    const { status, body } = answer;
    if (typeof body === 'object') return route.fulfill({ status, json: body });
    return route.fulfill({ status, contentType: 'text/plain', body });
  }

  async #answer(
    method: string,
    path: string,
    request: ReturnType<Route['request']>,
  ): Promise<Answer | Buffer> {
    if (path === 'manifest') return { status: 200, body: this.manifest };
    if (path === 'saved' && method === 'GET') return { status: 200, body: { saved: this.saved } };
    if (path === 'saved') {
      const { sha256: hashes } = PostSavedRequestSchema.parse(request.postDataJSON());
      if (!hashes.every((hash) => this.#has(hash))) return NOT_IN_PACK;
      this.posts.push(hashes);
      for (const hash of hashes) this.saved[hash] = '2026-12-26T02:11:09Z';
      return { status: 204, body: '' };
    }
    const hash = path.replace('tracks/', '');
    const bytes = songBytes.get(hash);
    if (!bytes || !this.#has(hash)) return NOT_IN_PACK;
    this.#downloads += 1;
    this.mostDownloadsAtOnce = Math.max(this.mostDownloadsAtOnce, this.#downloads);
    await new Promise((resolve) => setTimeout(resolve, 30));
    this.#downloads -= 1;
    return bytes;
  }

  #has(hash: string): boolean {
    return this.manifest.tracks.some((track) => track.sha256 === hash);
  }
}

async function serveBuiltFile(route: Route, pathname: string): Promise<void> {
  const file = pathname.startsWith('/p/') ? 'index.html' : pathname.slice(1);
  const contentType = file.endsWith('.js')
    ? 'text/javascript'
    : file.endsWith('.css')
      ? 'text/css'
      : 'text/html';
  const body = await readFile(new URL(file, DIST)).catch(() => null);
  if (!body) return route.fulfill({ status: 404, body: 'Not found' });
  return route.fulfill({
    contentType,
    body,
    headers: { 'Content-Security-Policy': PAGE_POLICY },
  });
}

// --- The phone's side: the share sheet and the clock ---

interface PhoneStub {
  shares: { files: File[]; isInsideTap: boolean }[];
  /** What the next share sheets do. Empty: they complete. */
  outcomes: ('cancel' | 'fail' | 'hang')[];
  /** The waits between tries. */
  waits: number[];
  /** Every timer that is running now, with the time it has left. */
  timers: Map<number, { run: () => void; left: number }>;
  /** Moves the timers on. The 30-second one of a download goes off only this way: a test may hold a download. */
  passTime: (ms: number) => void;
}

declare global {
  interface Window {
    phone: PhoneStub;
    /** Set by a test: a wait between tries then ends only through `passTime`, or because the page ends it. */
    holdWaits?: boolean;
  }
}

function installPhoneStub(): void {
  const STALL_MS = 30_000;
  const timers: PhoneStub['timers'] = new Map();
  const passTime = (ms: number) => {
    for (const [id, timer] of [...timers]) {
      timer.left -= ms;
      if (timer.left > 0) continue;
      window.clearTimeout(id);
      timer.run();
    }
  };
  window.phone = { shares: [], outcomes: [], waits: [], timers, passTime };
  // True only while a real tap's click handler runs, up to its first `await`. `window.event` lasts longer than that.
  let isInsideTap = false;
  const realAddEventListener = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    if (type !== 'click' || typeof listener !== 'function') {
      return realAddEventListener.call(this, type, listener, options);
    }
    const wrapped = (event: Event) => {
      isInsideTap = event.isTrusted;
      listener.call(this, event);
      isInsideTap = false;
    };
    return realAddEventListener.call(this, type, wrapped, options);
  };
  navigator.canShare = () => true;
  navigator.share = async (data) => {
    window.phone.shares.push({ files: data?.files ?? [], isInsideTap });
    const outcome = window.phone.outcomes.shift();
    if (outcome === 'hang') await new Promise(() => {});
    if (outcome === 'cancel') throw new DOMException('Share canceled', 'AbortError');
    if (outcome === 'fail') throw new DOMException('Not allowed', 'NotAllowedError');
  };
  // Note the waits between tries, but do not sit through them.
  const realSetTimeout = window.setTimeout;
  const realClearTimeout = window.clearTimeout;
  window.setTimeout = ((run: () => void, wait = 0) => {
    const isStall = wait === STALL_MS;
    if (!isStall) window.phone.waits.push(wait);
    const goOff = () => {
      timers.delete(id);
      run();
    };
    const id = realSetTimeout(goOff, isStall || window.holdWaits ? 2 ** 31 - 1 : wait / 100);
    timers.set(id, { run, left: wait });
    return id;
  }) as typeof window.setTimeout;
  window.clearTimeout = (id) => {
    timers.delete(id as number);
    realClearTimeout(id);
  };
}

/** What each share sheet was given, with the bytes read back as a hash. */
export function sharesOf(page: Page) {
  return page.evaluate(() =>
    Promise.all(
      window.phone.shares.map(async ({ files, isInsideTap }) => ({
        isInsideTap,
        files: await Promise.all(
          files.map(async (file) => {
            const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
            const bytes = Array.from(new Uint8Array(digest));
            const hash = bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('');
            return { name: file.name, type: file.type, hash };
          }),
        ),
      })),
    ),
  );
}

/** Songs over a real connection, answered by the test: `route.fulfill` cannot send half of one. */
interface SongLine {
  url: string;
  /** One for each request, in order. */
  responses: ServerResponse[];
}

export const test = base.extend<{
  server: StubServer;
  songLine: SongLine;
  pageProblems: string[];
}>({
  server: async ({ context }, use) => {
    const server = new StubServer();
    await context.route('**/*', (route) => server.handle(route));
    await context.addInitScript(installPhoneStub);
    await use(server);
  },
  songLine: async ({ page, server }, use) => {
    server.setSongs(1);
    const responses: ServerResponse[] = [];
    const http = createServer((_, response) => responses.push(response));
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
    // `server` still answers everything else, at this address too.
    await page.route('**/tracks/*', (route) => route.continue());
    await use({ url: `http://127.0.0.1:${(http.address() as AddressInfo).port}`, responses });
    http.closeAllConnections();
    http.close();
  },
  // Every test fails on an uncaught error or a Content Security Policy violation.
  pageProblems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(String(error)));
      page.on('console', (message) => {
        if (message.text().includes('Content Security Policy')) problems.push(message.text());
      });
      await use(problems);
      base.expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect } from '@playwright/test';

/** Opens the pack the way a returning recipient does: with the set-up guide already seen. */
export async function openPack(page: Page, origin = ''): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('lazylocal-guide-seen', '1'));
  await page.goto(origin + PACK_URL);
}
