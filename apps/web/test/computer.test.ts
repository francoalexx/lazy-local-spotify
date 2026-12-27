import { readFile } from 'node:fs/promises';
import { crc32 } from 'node:zlib';
import AxeBuilder from '@axe-core/playwright';
import linkRevoked from '@lazylocal/contracts/fixtures/error.valid-link-revoked.json' with {
  type: 'json',
};
import type { Page } from '@playwright/test';
import { type Answer, bytesOf, expect, PACK_URL, sharesOf, test } from './stub.ts';

// The page on a Mac or a Windows PC: one ZIP file, and the way to Apple Music.

const WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36 Edg/145.0.0.0';
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const COMPUTER = {
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1,
  isMobile: false,
  hasTouch: false,
};
const SERVER_FAULT: Answer = { status: 500, body: 'Internal Server Error' };

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const status = (page: Page) => page.getByRole('status');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const save = (page: Page) => button(page, 'Download the songs');

/** Notes each download where the share stub notes shares: it knows whether a real click's handler is still running. */
const noteClicks = (page: Page) =>
  page.addInitScript(() => {
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      void navigator.share({ files: [] });
      click.call(this);
    };
  });

async function downloadZip(page: Page) {
  const downloading = page.waitForEvent('download');
  await save(page).click();
  const download = await downloading;
  return {
    name: download.suggestedFilename(),
    files: unzip(await readFile(await download.path())),
  };
}

/** Reads a ZIP the way other programs do: from the list at its end. Checks what it says on the way. */
function unzip(zip: Buffer): { name: string; bytes: Buffer }[] {
  const end = zip.length - 22;
  expect(zip.readUInt32LE(end)).toBe(0x06054b50);
  const count = zip.readUInt16LE(end + 10);
  const start = zip.readUInt32LE(end + 16);
  expect(start + zip.readUInt32LE(end + 12)).toBe(end);
  let at = start;
  const files = Array.from({ length: count }, () => {
    expect(zip.readUInt32LE(at)).toBe(0x02014b50);
    const nameLength = zip.readUInt16LE(at + 28);
    const name = zip.subarray(at + 46, at + 46 + nameLength);
    const local = zip.readUInt32LE(at + 42);
    expect(zip.readUInt32LE(local)).toBe(0x04034b50);
    // From "version needed" to the length of the extra field, both say the same.
    expect(zip.subarray(local + 4, local + 30)).toEqual(zip.subarray(at + 6, at + 32));
    expect(zip.subarray(local + 30, local + 30 + nameLength)).toEqual(name);
    const size = zip.readUInt32LE(at + 24);
    const bytes = zip.subarray(local + 30 + nameLength, local + 30 + nameLength + size);
    expect(crc32(bytes)).toBe(zip.readUInt32LE(at + 16));
    at += 46 + nameLength;
    return { name: name.toString('utf8'), bytes };
  });
  expect(at).toBe(end);
  return files;
}

for (const [name, userAgent, own, other] of [
  ['Windows', WINDOWS, 'Add Folder to Library', 'Add To Library'],
  ['a Mac', MAC, 'Add To Library', 'Add Folder to Library'],
] as const) {
  test.describe(`on ${name}`, () => {
    test.use({ ...COMPUTER, userAgent });

    test('one ZIP with every new song, then nothing new', async ({ page, server }) => {
      server.setSongs(7);
      server.saved = { [server.hash(1)]: '2026-12-26T02:11:09Z' };
      const [, second] = server.manifest.tracks;
      if (!second) throw new Error('No track');
      second.filename = 'Zoë - 夜の散歩.mp3';
      await page.goto(PACK_URL);

      await expect(heading(page)).toHaveText('Road trip'); // no guide: that one is about Spotify
      await expect(status(page)).toHaveText('6 songs ready to download (1 MB).');
      await expect(page.getByText(own, { exact: true })).toBeVisible();
      await expect(page.getByText(other, { exact: true })).toBeHidden();
      await expect(page.getByText('Spotify').filter({ visible: true })).toHaveCount(0);

      const zip = await downloadZip(page);
      expect(zip.name).toBe('Road trip.zip');
      expect(zip.files).toEqual(
        [2, 3, 4, 5, 6, 7].map((n) => ({
          name: n === 2 ? second.filename : `Artist - Song ${n}.mp3`,
          bytes: bytesOf(n),
        })),
      );
      await expect(status(page)).toHaveText(
        'All done. Now add the songs to Apple Music: the steps are below.',
      );
      await expect(page.getByText(own, { exact: true })).toBeVisible();
      await expect
        .poll(() => server.posts)
        .toEqual([[2, 3, 4, 5, 6, 7].map((n) => server.hash(n))]);
      expect(await sharesOf(page)).toEqual([]);

      await page.reload();
      await expect(status(page)).toHaveText('Nothing new. You already have every song.');
    });

    test('accessibility, and very large text', async ({ page, server }) => {
      server.saved = { [server.hash(1)]: '2026-12-26T02:11:09Z' };
      await page.goto(PACK_URL);
      await expect(save(page)).toBeEnabled();
      await page.getByText('Already saved (1)').click();
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      await page.setViewportSize({ width: 400, height: 700 });
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '40px';
      });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  });
}

test.describe('on a computer', () => {
  test.use({ ...COMPUTER, userAgent: WINDOWS });

  test('a browser that cannot share files is good enough', async ({ page, server }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'canShare', { value: undefined });
    });
    await page.goto(PACK_URL);
    await expect(status(page)).toHaveText('2 songs ready to download (1 MB).');
    expect(server.count('GET', server.track(2))).toBe(1);
  });

  test('Download all again gives every song once more', async ({ page, server }) => {
    server.setSongs(3);
    server.saved = Object.fromEntries(
      [1, 2, 3].map((n) => [server.hash(n), '2026-12-26T02:11:09Z'] as const),
    );
    await page.goto(PACK_URL);
    await expect(status(page)).toHaveText(/^Nothing new/);
    await page.getByText('Already saved (3)').click();
    await button(page, 'Download all again').click();
    await expect(status(page)).toBeFocused();
    await expect(status(page)).toHaveText('3 songs ready to download (1 MB).');
    expect((await downloadZip(page)).files).toHaveLength(3);
  });

  test('a song that cannot be fetched does not hold up the others', async ({ page, server }) => {
    let isBroken = true;
    server.intercept = (_, path) =>
      isBroken && path === server.track(1) ? SERVER_FAULT : undefined;
    await page.goto(PACK_URL);
    await expect(status(page)).toHaveText(
      '1 song ready to download (1 MB). 1 song could not be downloaded.',
    );
    expect((await downloadZip(page)).files.map((file) => file.name)).toEqual([
      'Artist - Song 2.mp3',
    ]);
    await expect(status(page)).toHaveText('1 song could not be downloaded.');
    isBroken = false;
    await button(page, 'Try the download again').click();
    await expect(status(page)).toHaveText('1 song ready to download (1 MB).');
  });

  test('more than 1 GB comes in more than one file', async ({ page, server }) => {
    server.setSongs(5);
    // Only the manifest says so: the files stay small.
    const tracks = server.manifest.tracks.map((track) => ({ ...track, sizeBytes: 400_000_000 }));
    server.manifest = { ...server.manifest, tracks };
    await page.goto(PACK_URL);
    await expect(status(page)).toHaveText('2 songs ready to download (800 MB). 3 more after this.');
    expect((await downloadZip(page)).files).toHaveLength(2);
    await expect(status(page)).toHaveText('2 songs ready to download (800 MB). 1 more after this.');
    expect((await downloadZip(page)).files).toHaveLength(2);
    await expect(status(page)).toHaveText('1 song ready to download (400 MB).');
    expect((await downloadZip(page)).files.map((file) => file.bytes)).toEqual([bytesOf(5)]);
    await expect(status(page)).toHaveText(/^All done/);
    await expect
      .poll(() => server.posts.flat())
      .toEqual([1, 2, 3, 4, 5].map((n) => server.hash(n)));
  });

  test('a very long list is recorded in parts of 500', async ({ page, server }) => {
    server.setSongs(503);
    // Without the stub's wait for each song.
    const songs = new Map(
      server.manifest.tracks.map(({ sha256 }, i) => [
        `tracks/${sha256}`,
        bytesOf(i + 1).toString(),
      ]),
    );
    server.intercept = (_, path) => {
      const body = songs.get(path);
      return body ? { status: 200, body } : undefined;
    };
    await page.goto(PACK_URL);
    await expect(save(page)).toBeEnabled({ timeout: 20_000 });
    expect((await downloadZip(page)).files).toHaveLength(503);
    await expect.poll(() => server.posts.map((hashes) => hashes.length)).toEqual([500, 3]);
    expect(server.posts.flat()).toEqual(server.manifest.tracks.map((track) => track.sha256));
    await expect(page.getByRole('alert')).toBeHidden();
  });

  test('the download starts inside the click, with nothing left to do first', async ({
    page,
    server,
  }) => {
    server.setSongs(3);
    await noteClicks(page);
    await page.goto(PACK_URL);
    await expect(save(page)).toBeEnabled();
    await downloadZip(page);
    expect(await sharesOf(page)).toEqual([{ isInsideTap: true, files: [] }]);
  });

  test('Download all again, while a new song is ready, comes right after it', async ({
    page,
    server,
  }) => {
    server.saved = { [server.hash(1)]: '2026-12-26T02:11:09Z' };
    await page.goto(PACK_URL);
    await expect(status(page)).toHaveText('1 song ready to download (1 MB).');
    await page.getByText('Already saved (1)').click();
    await button(page, 'Download all again').click();
    await expect(status(page)).toHaveText('1 song ready to download (1 MB). 1 more after this.');
    expect((await downloadZip(page)).files.map((file) => file.bytes)).toEqual([bytesOf(2)]);
    await expect(status(page)).toHaveText('1 song ready to download (1 MB).');
    expect((await downloadZip(page)).files.map((file) => file.bytes)).toEqual([bytesOf(1)]);
    await expect(status(page)).toHaveText(/^All done/);
  });

  test('no memory for the ZIP: try again, and then a click of its own', async ({
    page,
    server,
  }) => {
    server.manifest = { ...server.manifest, title: ' AC/DC: "Live"... ' };
    await noteClicks(page);
    await page.addInitScript(() => {
      const RealBlob = window.Blob;
      let hasFailed = false;
      window.Blob = class extends RealBlob {
        constructor(parts?: BlobPart[], options?: BlobPropertyBag) {
          if (options?.type === 'application/zip' && !hasFailed) {
            hasFailed = true;
            throw new Error('No memory');
          }
          super(parts, options);
        }
      };
    });
    await page.goto(PACK_URL);
    await expect(status(page)).toHaveText(
      /^That did not work\. The songs are still here: try again/,
    );
    await expect(save(page)).toBeDisabled();
    expect(server.posts).toEqual([]);

    await button(page, 'Try the download again').click();
    await expect(status(page)).toHaveText('2 songs ready to download (1 MB).');
    expect(server.posts).toEqual([]);
    expect(server.count('GET', server.track(1))).toBe(1); // the songs were kept
    expect((await downloadZip(page)).name).toBe('ACDC Live.zip'); // no characters that Windows refuses
    expect(await sharesOf(page)).toEqual([{ isInsideTap: true, files: [] }]);
  });

  test('a dead link and a lost connection speak of a computer', async ({ page, server }) => {
    server.intercept = () => 'offline';
    await page.goto(PACK_URL);
    await expect(page.locator('#message-text')).toContainText('Check that your computer is online');
    server.intercept = () => ({ status: 403, body: linkRevoked });
    await button(page, 'Try again').click();
    await expect(heading(page)).toHaveText('This link was turned off');
    await expect(page.locator('#message-text')).toContainText('stay on your computer');
  });
});

test.describe('not a computer', () => {
  test('an iPhone says where to open the link for Apple Music', async ({ page, server }) => {
    server.setSongs(6);
    await page.goto(PACK_URL);
    await expect(page.locator('#guide')).toContainText('Using Apple Music instead?');
    await button(page, 'Continue').tap();
    await expect(page.getByText('Using Apple Music instead?').last()).toBeVisible();
    await expect(page.locator('#apple-music')).toBeHidden();
    await expect(status(page)).toHaveText('5 songs ready to save (1 MB). 1 more after this.');
    await expect(button(page, 'Save to Spotify')).toBeEnabled();
  });

  test.describe('an iPad, which calls itself a Mac', () => {
    test.use({ userAgent: MAC });
    test('keeps the share sheet', async ({ page, server }) => {
      server.setSongs(6);
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 });
      });
      await page.goto(PACK_URL);
      await expect(heading(page)).toHaveText('Get Spotify ready');
      await button(page, 'Continue').tap();
      await expect(status(page)).toHaveText('5 songs ready to save (1 MB). 1 more after this.');
      await expect(page.locator('#apple-music')).toBeHidden();
      await button(page, 'Save to Spotify').tap();
      await expect(status(page)).toHaveText('1 song ready to save (1 MB).');
      const [share] = await sharesOf(page);
      expect(share?.isInsideTap).toBe(true);
      expect(share?.files).toHaveLength(5);
    });
  });
});
