import { readFileSync } from 'node:fs';
import { SavedLedgerSchema, savedKey } from '@lazylocal/contracts';
import { type Browser, devices, webkit } from '@playwright/test';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { revokeLink } from '../src/links.ts';
import { makeAudio } from './media.ts';
import { at, config, folder, run, wide } from './sandbox.ts';
import { onServer } from './server.ts';

// The whole flow with no Cloudflare account: a folder is sent to `lazylocal serve`, and the share link is opened
// in the engine closest to Safari, at iPhone size. Only the share sheet is replaced: it notes what it was given.
// The page's code runs in the browser, so it is written as text here.
const SHARE_SHEET = `
  window.shared = [];
  navigator.canShare = () => true;
  navigator.share = async (data) => {
    window.shared.push(...data.files);
  };
`;
const SHARED_FILES = `Promise.all(
  window.shared.map(async (file) => {
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    return { filename: file.name, type: file.type, sha256 };
  }),
)`;

let browser: Browser;
beforeAll(async () => {
  browser = await webkit.launch();
});
afterAll(() => browser?.close());

test('from a folder to the saved ledger', async () => {
  makeAudio(at('one.wav'), { tone: 300, tags: { title: 'One', artist: 'A' } });
  makeAudio(at('disc', 'two.flac'), { tone: 500, tags: { title: 'Two', artist: 'B' }, art: wide });
  const first = await run();
  const link = first.links?.created ?? '';
  const { packId } = first.manifest;

  const context = await browser.newContext({ ...devices['iPhone 15'] });
  await context.addInitScript(SHARE_SHEET);
  const page = await context.newPage();
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  const text = (exact: string | RegExp) => page.getByText(exact, { exact: true }).waitFor();
  const save = () => page.getByRole('button', { name: 'Save to Spotify', exact: true }).tap();
  const shared = async () => (await page.evaluate(SHARED_FILES)) as { sha256: string }[];
  const filesOf = (tracks: typeof first.manifest.tracks) =>
    tracks.map(({ filename, sha256 }) => ({ filename, type: 'audio/mpeg', sha256 }));
  const savedHashes = () => {
    const ledger = readFileSync(onServer(savedKey(packId, 'lk_1')), 'utf8');
    return Object.keys(SavedLedgerSchema.parse(JSON.parse(ledger)).saved).sort();
  };
  const hashesOf = (tracks: { sha256: string }[]) => tracks.map((track) => track.sha256).sort();

  await page.goto(link);
  await page.getByRole('button', { name: 'Continue' }).tap();
  await page.getByRole('heading', { level: 1, name: first.manifest.title }).waitFor();
  await text('2 songs ready to save (1 MB).');
  await save();
  await text(/^All done/);
  expect(await shared()).toEqual(filesOf(first.manifest.tracks));
  // The page says "All done" while its last message to the server may still be on its way.
  await vi.waitFor(() => expect(savedHashes()).toEqual(hashesOf(first.manifest.tracks)));

  // A new song: only that one is offered.
  makeAudio(at('three.wav'), { tone: 700, tags: { title: 'Three', artist: 'C' } });
  const second = await run();
  expect(second.links).toEqual({ count: 1 });
  await page.reload();
  await text('1 song ready to save (1 MB).');
  await save();
  await text(/^All done/);
  const added = second.manifest.tracks.filter((track) => track.title === 'Three');
  expect(await shared()).toEqual(filesOf(added));
  await vi.waitFor(() => expect(savedHashes()).toEqual(hashesOf(second.manifest.tracks)));

  // Up to here the browser has nothing to complain about, also not under the page's Content Security Policy.
  expect(problems).toEqual([]);

  await revokeLink(config, folder, 'lk_1');
  await page.reload();
  await page.getByRole('heading', { level: 1, name: 'This link was turned off' }).waitFor();
  await context.close();
});
