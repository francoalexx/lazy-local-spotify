import badRequest from '@lazylocal/contracts/fixtures/error.valid-bad-request.json' with {
  type: 'json',
};
import invalidToken from '@lazylocal/contracts/fixtures/error.valid-invalid-token.json' with {
  type: 'json',
};
import linkExpired from '@lazylocal/contracts/fixtures/error.valid-link-expired.json' with {
  type: 'json',
};
import linkRevoked from '@lazylocal/contracts/fixtures/error.valid-link-revoked.json' with {
  type: 'json',
};
import notInPack from '@lazylocal/contracts/fixtures/error.valid-not-in-pack.json' with {
  type: 'json',
};
import type { Page } from '@playwright/test';
import { type Answer, bytesOf, expect, openPack, PACK_URL, sharesOf, TOKEN, test } from './stub.ts';

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const status = (page: Page) => page.getByRole('status');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const save = (page: Page) => button(page, 'Save to Spotify');
const waits = (page: Page) => page.evaluate(() => window.phone.waits);
const SERVER_FAULT: Answer = { status: 500, body: 'Internal Server Error' };

test.describe('saving', () => {
  test('first visit: the guide, then two batches, then nothing new', async ({ page, server }) => {
    server.setSongs(7);
    const downloads = () => server.calls.filter((call) => call.path.startsWith('tracks/'));
    // Holds the first downloads until three are waiting, so that a busy machine cannot spread them out.
    const held = Promise.withResolvers<undefined>();
    server.intercept = (_, path) => (path.startsWith('tracks/') ? held.promise : undefined);
    await page.goto(PACK_URL);
    await expect(heading(page)).toHaveText('Get Spotify ready');
    await button(page, 'Continue').tap();

    await expect(heading(page)).toHaveText('Road trip');
    await expect.poll(() => downloads().length).toBe(3);
    await expect(page.locator('#new-songs li', { hasText: 'Downloading' })).toHaveCount(3);
    await expect(status(page)).toHaveText('Downloading 5 songs (1 MB)… 2 more after this.');
    held.resolve(undefined);
    await expect(status(page)).toHaveText('5 songs ready to save (1 MB). 2 more after this.');
    expect(downloads()).toHaveLength(5);
    expect(server.mostDownloadsAtOnce).toBe(3);

    await save(page).tap();
    await expect(status(page)).toHaveText('2 songs ready to save (1 MB).');
    await save(page).tap();
    await expect(status(page)).toHaveText(/^All done/);
    await expect(save(page)).toBeHidden();

    const song = (number: number) => ({
      name: `Artist - Song ${number}.mp3`,
      type: 'audio/mpeg',
      hash: server.hash(number),
    });
    expect(await sharesOf(page)).toEqual([
      { isInsideTap: true, files: [1, 2, 3, 4, 5].map(song) },
      { isInsideTap: true, files: [6, 7].map(song) },
    ]);
    // The page says "All done" while the last post may still be on its way.
    await expect
      .poll(() => server.posts)
      .toEqual([[1, 2, 3, 4, 5].map((n) => server.hash(n)), [6, 7].map((n) => server.hash(n))]);

    await page.reload();
    await expect(heading(page)).toHaveText('Road trip'); // the guide does not come back
    await expect(status(page)).toHaveText('Nothing new. You already have every song.');
  });

  test('only tracks that are not in the ledger are offered', async ({ page, server }) => {
    server.saved = { [server.hash(1)]: '2026-12-26T02:11:09Z' };
    await openPack(page);
    await expect(status(page)).toHaveText('1 song ready to save (1 MB).');
    await expect(page.getByText('Already saved (1)')).toBeVisible();
    expect(server.count('GET', server.track(1))).toBe(0);
  });

  test('a cancelled share keeps the files, and a second tap shares them', async ({
    page,
    server,
  }) => {
    await openPack(page);
    await page.evaluate(() => window.phone.outcomes.push('cancel', 'fail'));
    await save(page).tap();
    await expect(status(page)).toHaveText(/^Not saved yet/);
    await save(page).tap();
    await expect(status(page)).toHaveText(/^That did not work/);
    expect(server.posts).toEqual([]);

    await save(page).tap();
    await expect(status(page)).toHaveText(/^All done/);
    const [first, , third] = await sharesOf(page);
    expect(third).toEqual(first);
    expect(server.count('GET', server.track(1))).toBe(1);
    expect(server.posts).toHaveLength(1);
  });

  test('until the first save, the way to the folder is above the button', async ({
    page,
    server,
  }) => {
    server.setSongs(6);
    await openPack(page);
    const steps = page.locator('#way').getByRole('listitem');
    const names = ['Save to Files', 'On My iPhone', 'Spotify', 'Save'];
    const isAboveButton = () =>
      page.evaluate(() => {
        const [way, share] = ['way', 'share'].map((id) => document.getElementById(id) as Element);
        const isFirst = Node.DOCUMENT_POSITION_FOLLOWING;
        return Boolean((way as Element).compareDocumentPosition(share as Element) & isFirst);
      });
    const more = page.getByText('It does not say Spotify?');
    const once = page.getByText('You normally need all four only once');

    await expect(steps.locator('strong')).toHaveText(names);
    await expect(steps.nth(1)).toContainText('Not there? Tap the arrow at the top left.');
    await expect(steps.first()).toBeVisible();
    expect(await isAboveButton()).toBe(true);
    await expect(once).toBeVisible();
    await expect(once).toContainText(/your iPhone usually opens the same folder/);
    await expect(more).toBeHidden();

    // Under the open share sheet, the line at the top says it too. A cancelled share is not a save.
    await page.evaluate(() => {
      const share = navigator.share.bind(navigator);
      navigator.share = () => {
        navigator.share = share;
        return new Promise((_, reject) => {
          window.addEventListener('end-share', () => reject(new DOMException('', 'AbortError')));
        });
      };
    });
    await save(page).tap();
    await expect(status(page)).toHaveText(
      'Save to Files, then On My iPhone, then Spotify, then Save.',
    );
    await page.evaluate(() => window.dispatchEvent(new Event('end-share')));
    await expect(status(page)).toHaveText(/^Not saved yet/);
    await expect(steps.first()).toBeVisible();

    // The next batch of the same visit is already a later save.
    await save(page).tap();
    await expect(status(page)).toHaveText('1 song ready to save (1 MB).');
    await expect(once).toBeHidden();
    await expect(steps.first()).toBeHidden();
    await more.tap();
    await expect(steps.locator('strong')).toHaveText(names);
    await expect(steps.last()).toBeVisible();
    expect(await isAboveButton()).toBe(false);
  });

  test('a later visit has the button first and the way folded', async ({ page, server }) => {
    server.saved = { [server.hash(1)]: '2026-12-26T02:11:09Z' };
    await openPack(page);
    await expect(save(page)).toBeEnabled();
    await expect(page.getByText('On the next screens')).toBeHidden();
    await expect(page.locator('#way')).toBeHidden();
    await expect(page.locator('#save-again .hint')).toBeVisible();
    await expect(page.locator('#save-again .hint')).toHaveText(
      /Choose Save to Files\. Check that it says Spotify, then tap\s+Save\./,
    );
    await page.evaluate(() => window.phone.outcomes.push('hang'));
    await save(page).tap();
    await expect(status(page)).toHaveText('Waiting for you to save the songs…');
  });

  test('the size is that of the songs the text is about', async ({ page, server }) => {
    server.setSongs(6);
    // Only the manifest says so: the files stay small.
    const tracks = server.manifest.tracks.map((track) => ({ ...track, sizeBytes: 8_350_000 }));
    server.manifest = { ...server.manifest, tracks };
    const held = Promise.withResolvers<undefined>();
    server.intercept = async (_, path) => {
      if (path.startsWith('tracks/')) await held.promise;
      return path === server.track(1) ? SERVER_FAULT : undefined;
    };
    await openPack(page);
    await expect(status(page)).toHaveText('Downloading 5 songs (42 MB)… 1 more after this.');
    held.resolve(undefined);
    await expect(status(page)).toHaveText(
      '4 songs ready to save (34 MB). 1 song could not be downloaded. 1 more after this.',
    );
    const heldAgain = Promise.withResolvers<undefined>();
    server.intercept = () => heldAgain.promise;
    await button(page, 'Try the download again').tap();
    await expect(status(page)).toHaveText('Downloading 1 song (9 MB)… 1 more after this.');
    heldAgain.resolve(undefined);
    await expect(status(page)).toHaveText(/^5 songs ready/);
  });

  test('a share without success says what to check, and from the second time on, try Safari', async ({
    page,
    server,
  }) => {
    server.setSongs(6);
    const again = 'Your songs are still here: tap again.';
    const once = `That did not work. ${again} Also check that your iPhone has enough free space.`;
    const twice = `${once} Still not working? Open this link in Safari.`;
    const cancelled = `Not saved yet. ${again}`;
    const steps = [
      ['fail', once],
      ['fail', twice],
      ['fail', twice],
      ['cancel', `${cancelled} Does nothing open? Open this link in Safari.`],
    ] as const;
    await openPack(page);
    const tapFor = async (outcome: 'fail' | 'cancel', text: string) => {
      await page.evaluate((next) => window.phone.outcomes.push(next), outcome);
      await save(page).tap();
      await expect(status(page)).toHaveText(text);
    };
    for (const [outcome, text] of steps) await tapFor(outcome, text);
    await save(page).tap(); // this one works, so the next one is a first one again
    await expect(status(page)).toHaveText('1 song ready to save (1 MB).');
    await tapFor('cancel', cancelled);
  });

  test('Send again offers a saved track once more', async ({ page, server }) => {
    server.saved = Object.fromEntries(
      [1, 2].map((n) => [server.hash(n), '2026-12-26T02:11:09Z'] as const),
    );
    await openPack(page);
    await expect(status(page)).toHaveText(/^Nothing new/);
    await page.getByText('Already saved (2)').tap();
    await expect(page.getByText('a file is already there')).toHaveText(
      /choose Replace for the same\s+song, or Keep Both for a different one/,
    );
    await button(page, 'Send again: Song 2, Artist').tap();
    await expect(status(page)).toBeFocused();
    await expect(status(page)).toHaveText('1 song ready to save (1 MB).');

    await save(page).tap();
    await expect(status(page)).toHaveText(/^All done/);
    await expect(page.getByText('Already saved (2)')).toBeVisible();
    const [share] = await sharesOf(page);
    expect(share?.files.map((file) => file.hash)).toEqual([server.hash(2)]);
  });
});

test.describe('downloads that fail', () => {
  test('a wrong hash is retried by itself, with a growing wait', async ({ page, server }) => {
    server.intercept = (_, path) =>
      path === server.track(1) && server.count('GET', path) <= 2
        ? { status: 200, body: 'not the right bytes' }
        : undefined;
    await openPack(page);
    await expect(status(page)).toHaveText('2 songs ready to save (1 MB).');
    expect(server.count('GET', server.track(1))).toBe(3);
    expect(await page.evaluate(() => window.phone.waits)).toEqual([1000, 3000]);
  });

  test('a track that stays damaged is never shared and does not block the rest', async ({
    page,
    server,
  }) => {
    let isDamaged = true;
    server.intercept = (_, path) =>
      isDamaged && path === server.track(1) ? { status: 200, body: 'damaged' } : undefined;
    await openPack(page);
    await expect(status(page)).toHaveText(
      '1 song ready to save (1 MB). 1 song could not be downloaded.',
    );
    await save(page).tap();
    await expect(status(page)).toHaveText('1 song could not be downloaded.');
    const [share] = await sharesOf(page);
    expect(share?.files.map((file) => file.hash)).toEqual([server.hash(2)]);
    expect(server.posts).toEqual([[server.hash(2)]]);

    isDamaged = false;
    await button(page, 'Try the download again').tap();
    await expect(status(page)).toHaveText('1 song ready to save (1 MB).');
    await save(page).tap();
    await expect(status(page)).toHaveText(/^All done/);
  });

  test('trying again in the same batch keeps the files that are ready', async ({
    page,
    server,
  }) => {
    let isBroken = true;
    server.intercept = (_, path) =>
      isBroken && path === server.track(2) ? SERVER_FAULT : undefined;
    await openPack(page);
    await expect(status(page)).toHaveText(/1 song could not be downloaded/);
    isBroken = false;
    await button(page, 'Try the download again').tap();
    await expect(status(page)).toHaveText('2 songs ready to save (1 MB).');
    expect(server.count('GET', server.track(1))).toBe(1);
  });

  test('no failed track is asked for again before the others had a turn', async ({
    page,
    server,
  }) => {
    server.setSongs(6);
    let isSixBroken = true;
    server.intercept = (_, path) =>
      path.startsWith('tracks/') && (isSixBroken || path !== server.track(6))
        ? SERVER_FAULT
        : undefined;
    await openPack(page);
    const retry = button(page, 'Try the download again');
    await retry.tap(); // 6, 1, 2, 3, 4
    await expect(status(page)).toHaveText(/^The download did not work/);
    await expect(page.locator('#new-songs li').first()).toContainText('Song 6');
    isSixBroken = false;
    await retry.tap(); // 5, 6, 1, 2, 3
    await expect(status(page)).toHaveText(/^1 song ready to save/);
  });

  test('a batch that is broken as a whole goes to the end of the line', async ({
    page,
    server,
  }) => {
    server.setSongs(6);
    const broken = [1, 2, 3, 4, 5].map((n) => server.track(n));
    server.intercept = (_, path) => (broken.includes(path) ? SERVER_FAULT : undefined);
    await openPack(page);
    await expect(status(page)).toHaveText(/^The download did not work/);
    await expect(save(page)).toBeDisabled();
    await button(page, 'Try the download again').tap();
    await expect(status(page)).toHaveText(/^1 song ready to save \(1 MB\)\. 4 songs could not/);
    await expect(page.locator('#new-songs li').first()).toContainText('Song 6');
  });
});

test.describe('a connection that stalls or drops', () => {
  const bytes = bytesOf(1);
  const half = bytes.length / 2;
  const passTime = (page: Page, seconds: number) =>
    page.evaluate((ms) => window.phone.passTime(ms), seconds * 1000);
  const runningTimers = (page: Page) => page.evaluate(() => window.phone.timers.size);
  const received = (page: Page) =>
    page.locator('#progress').evaluate((bar) => (bar as HTMLProgressElement).value);

  test('a server that never answers: three tries, then the button', async ({ page, songLine }) => {
    const { responses, url } = songLine;
    await openPack(page, url);
    for (const count of [1, 2, 3]) {
      await expect.poll(() => responses.length).toBe(count);
      await passTime(page, 29);
      expect(responses[count - 1]?.closed).toBe(false);
      await passTime(page, 1);
      await expect.poll(() => responses[count - 1]?.closed).toBe(true); // the request itself ended
    }
    await expect(status(page)).toHaveText(/^The download did not work/);
    expect(await waits(page)).toEqual([1000, 3000]);
    expect(await runningTimers(page)).toBe(0);

    await button(page, 'Try the download again').tap();
    await expect.poll(() => responses.length).toBe(4);
    responses[3]?.end(bytes);
    await expect(status(page)).toHaveText('1 song ready to save (1 MB).');
    expect(await runningTimers(page)).toBe(0);
  });

  test('a stall half-way ends that request, and the next try starts from zero', async ({
    page,
    songLine,
  }) => {
    const { responses, url } = songLine;
    await openPack(page, url);
    await expect.poll(() => responses.length).toBe(1);
    responses[0]?.write(bytes.subarray(0, half));
    await expect.poll(() => received(page)).toBe(half);
    await passTime(page, 30);
    await expect.poll(() => responses[0]?.closed).toBe(true);
    await expect.poll(() => responses.length).toBe(2);
    await expect.poll(() => received(page)).toBe(0);
    responses[1]?.end(bytes);
    await expect(status(page)).toHaveText('1 song ready to save (1 MB).');
    expect(await waits(page)).toEqual([1000]);
    expect(await runningTimers(page)).toBe(0);
  });

  test('a slow download is never cut off', async ({ page, songLine }) => {
    const { responses, url } = songLine;
    await openPack(page, url);
    await expect.poll(() => responses.length).toBe(1);
    const part = bytes.length / 4;
    for (const start of [0, 1, 2, 3].map((n) => n * part)) {
      await passTime(page, 29);
      responses[0]?.write(bytes.subarray(start, start + part));
      await expect.poll(() => received(page)).toBe(start + part);
    }
    responses[0]?.end();
    await expect(status(page)).toHaveText('1 song ready to save (1 MB).');
    expect(responses).toHaveLength(1);
  });

  test('a connection that is cut half-way is tried again', async ({ page, songLine }) => {
    const { responses, url } = songLine;
    await openPack(page, url);
    await expect.poll(() => responses.length).toBe(1);
    responses[0]?.setHeader('Content-Length', bytes.length);
    responses[0]?.write(bytes.subarray(0, half));
    await expect.poll(() => received(page)).toBe(half);
    responses[0]?.destroy();
    await expect.poll(() => responses.length).toBe(2);
    responses[1]?.end(bytes);
    await expect(status(page)).toHaveText('1 song ready to save (1 MB).');
    expect(await waits(page)).toEqual([1000]);
    expect(await runningTimers(page)).toBe(0);
  });
});

test.describe('a page that is out of step', () => {
  const comeBackFromHistory = (page: Page) =>
    page.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });

  test('coming back from the history loads the list again', async ({ page, server }) => {
    await openPack(page);
    await expect(status(page)).toHaveText('2 songs ready to save (1 MB).');
    server.saved = { [server.hash(1)]: '2026-12-26T02:11:09Z' }; // by another visit
    await comeBackFromHistory(page);
    await expect(status(page)).toHaveText('1 song ready to save (1 MB).');
  });

  test('but not before a share that worked is recorded', async ({ page, server }) => {
    let isDown = true;
    server.intercept = (method) => (isDown && method === 'POST' ? SERVER_FAULT : undefined);
    await openPack(page);
    await save(page).tap();
    await expect(page.getByRole('alert')).toBeVisible();
    await comeBackFromHistory(page);
    await expect.poll(() => server.count('POST', 'saved')).toBe(6);
    await expect(page.getByRole('alert')).toBeVisible();
    expect(server.count('GET', 'manifest')).toBe(1);

    isDown = false;
    await button(page, 'Record it now').tap();
    await expect(status(page)).toHaveText(/^Nothing new/);
    expect(server.count('GET', 'manifest')).toBe(2);
  });

  test('a share that never ends can be left', async ({ page, server }) => {
    await openPack(page);
    await expect(save(page)).toBeEnabled();
    const startOver = button(page, 'Nothing happening? Start over');
    await expect(startOver).toBeHidden();
    await page.evaluate(() => window.phone.outcomes.push('hang'));
    await save(page).tap();
    await expect(save(page)).toBeDisabled();
    await startOver.tap();
    await expect(status(page)).toHaveText('2 songs ready to save (1 MB).');
    await expect(startOver).toBeHidden();
    expect(server.posts).toEqual([]);
  });

  test('Start over does not interrupt a later share', async ({ page, server }) => {
    server.setSongs(6);
    const post = Promise.withResolvers<undefined>();
    server.intercept = (method) => (method === 'POST' ? post.promise : undefined);
    await openPack(page);
    await expect(save(page)).toBeEnabled();
    await save(page).tap();
    await expect(status(page)).toHaveText('1 song ready to save (1 MB).');
    // The second share can be ended from here; the third one hangs.
    await page.evaluate(() => {
      const share = navigator.share.bind(navigator);
      navigator.share = () => {
        navigator.share = share;
        window.phone.outcomes.push('hang');
        return new Promise((_, reject) => {
          window.addEventListener('end-share', () => reject(new DOMException('', 'AbortError')));
        });
      };
    });
    await save(page).tap();
    await button(page, 'Nothing happening? Start over').tap();
    await page.evaluate(() => window.dispatchEvent(new Event('end-share')));
    await expect(status(page)).toHaveText('Not saved yet. Your songs are still here: tap again.');
    await save(page).tap();
    await expect(status(page)).toHaveText('Waiting for you to save the songs…');
    post.resolve(undefined);
    await expect.poll(() => server.posts.length).toBe(1);
    await page.waitForTimeout(300);
    expect(server.count('GET', 'manifest')).toBe(1);
    await expect(status(page)).toHaveText('Waiting for you to save the songs…');
  });

  test('Start over says so before it forgets a share that is not recorded', async ({
    page,
    server,
  }) => {
    server.setSongs(6);
    await openPack(page);
    await expect(save(page)).toBeEnabled();
    const held = Promise.withResolvers<undefined>();
    let posts = 0;
    // The first round of tries waits, so that nothing has failed yet when Start over is tapped.
    server.intercept = async (method) => {
      if (method !== 'POST') return undefined;
      posts += 1;
      await held.promise;
      return SERVER_FAULT;
    };
    await save(page).tap();
    await expect(status(page)).toHaveText('1 song ready to save (1 MB).');
    await page.evaluate(() => window.phone.outcomes.push('hang'));
    await save(page).tap();
    const startOver = button(page, 'Nothing happening? Start over');
    await startOver.tap();
    held.resolve(undefined);
    await expect(page.locator('#record-problem')).toBeVisible();
    await expect.poll(() => posts).toBe(3);
    await page.waitForTimeout(300);
    expect(server.count('GET', 'manifest')).toBe(1);
    await startOver.tap();
    await expect.poll(() => server.count('GET', 'manifest')).toBe(2);
  });

  test('another link to the same pack, opened in the same tab, is used', async ({
    page,
    server,
  }) => {
    await openPack(page);
    await expect(save(page)).toBeEnabled();
    const otherToken = TOKEN.replace('q83', 'A83');
    server.calls.length = 0;
    await page.goto(PACK_URL.replace(TOKEN, otherToken));
    await expect.poll(() => server.count('GET', server.track(2))).toBe(1);
    for (const call of server.calls) expect(call.authorization).toBe(`Bearer ${otherToken}`);
  });

  test('a browser that cannot run the script gets a useful text', async ({ page, server }) => {
    await page.route('**/*.js', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: 'export {}; // stands for a parse error',
      }),
    );
    await page.goto(PACK_URL);
    const text = page.locator('#message-text');
    await expect(text).toContainText('update your iPhone in Settings');
    await expect(text).toBeVisible({ timeout: 6000 }); // it waits 4 seconds
    expect(server.calls).toEqual([]);
  });
});

test.describe('telling the server', () => {
  test('a failed post is retried alone, and nothing is offered again', async ({ page, server }) => {
    server.setSongs(6);
    let isDown = true;
    server.intercept = (method) => (isDown && method === 'POST' ? SERVER_FAULT : undefined);
    await openPack(page);
    await save(page).tap();
    await expect(page.getByRole('alert')).toContainText('Your songs were saved');
    // The next batch goes on meanwhile.
    await expect(status(page)).toHaveText('1 song ready to save (1 MB).');
    await expect(page.getByText('Already saved (5)')).toBeVisible();

    isDown = false;
    await button(page, 'Record it now').tap();
    await expect(page.getByRole('alert')).toBeHidden();
    await expect.poll(() => server.posts).toEqual([[1, 2, 3, 4, 5].map((n) => server.hash(n))]);
    expect(await sharesOf(page)).toHaveLength(1);
    expect(server.count('GET', server.track(1))).toBe(1);
  });

  test('when the pack changed meanwhile, only tracks still in it are posted', async ({
    page,
    server,
  }) => {
    await openPack(page);
    await expect(save(page)).toBeEnabled();
    server.setSongs(1);
    await save(page).tap();
    await expect.poll(() => server.posts).toEqual([[server.hash(1)]]);
    await expect(status(page)).toHaveText(/^All done/);
    await expect(page.getByRole('alert')).toBeHidden();
  });

  test('a batch on its way stays as it is when the pack changes', async ({ page, server }) => {
    server.setSongs(6);
    const post = Promise.withResolvers<undefined>();
    server.intercept = (method) => (method === 'POST' ? post.promise : undefined);
    await openPack(page);
    await save(page).tap();
    await expect(status(page)).toHaveText('1 song ready to save (1 MB).');
    server.setSongs(7);
    const gone = [server.hash(1), server.hash(6)];
    const left = server.manifest.tracks.filter((track) => !gone.includes(track.sha256));
    server.manifest = { ...server.manifest, tracks: left };
    post.resolve(undefined);
    await expect.poll(() => server.posts).toEqual([[2, 3, 4, 5].map((n) => server.hash(n))]);

    // What the page lists is what it shares.
    await expect(page.locator('#new-songs li')).toHaveText([/Song 6.*Ready/]);
    await save(page).tap();
    await expect(status(page)).toHaveText(/^All done/);
    const [, second] = await sharesOf(page);
    expect(second?.files.map((file) => file.hash)).toEqual([server.hash(6)]);

    await page.reload();
    await expect(status(page)).toHaveText('1 song ready to save (1 MB).');
    await expect(page.locator('#new-songs li')).toHaveText([/Song 7/]);
  });

  test('a track that left the pack is skipped, and the ones after it still come', async ({
    page,
    server,
  }) => {
    server.setSongs(8);
    await openPack(page);
    await expect(save(page)).toBeEnabled();
    const left = server.manifest.tracks.filter((track) => track.sha256 !== server.hash(6));
    server.manifest = { ...server.manifest, tracks: left };
    await save(page).tap();
    await expect(status(page)).toHaveText(
      '2 songs ready to save (1 MB). 1 song could not be downloaded.',
    );
    await save(page).tap();
    const [, second] = await sharesOf(page);
    expect(second?.files.map((file) => file.hash)).toEqual([server.hash(7), server.hash(8)]);
  });

  test('a link that ends in the middle says so', async ({ page, server }) => {
    server.intercept = (method) =>
      method === 'POST' ? { status: 403, body: linkRevoked } : undefined;
    await openPack(page);
    await save(page).tap();
    await expect(heading(page)).toHaveText('This link was turned off');
    await expect(page.getByText('Songs you already saved stay on your phone.')).toBeVisible();
  });
});

test.describe('screens instead of the pack', () => {
  const holdWaits = (page: Page) =>
    page.addInitScript(() => {
      window.holdWaits = true;
    });
  /** The link is dead: the wait is over without a new try, and no other timer is left. */
  const expectNoOtherTry = async (page: Page) => {
    await expect.poll(() => page.evaluate(() => window.phone.timers.size)).toBe(0);
    await page.waitForTimeout(300); // time enough for a request, if there were one
    expect(await waits(page)).toEqual([1000]);
  };

  const ANSWERS: [name: string, answer: Answer | 'offline', title: string, canRetry: boolean][] = [
    ['invalid_token', { status: 401, body: invalidToken }, 'This link does not work', false],
    ['link_revoked', { status: 403, body: linkRevoked }, 'This link was turned off', false],
    ['link_expired', { status: 403, body: linkExpired }, 'This link has expired', false],
    ['not_in_pack', { status: 404, body: notInPack }, 'Something went wrong', true],
    ['bad_request', { status: 400, body: badRequest }, 'Something went wrong', true],
    ['a plain-text 500', SERVER_FAULT, 'Something went wrong', true],
    ['a body that is not a manifest', { status: 200, body: {} }, 'Something went wrong', true],
    ['no network', 'offline', 'No connection', true],
  ];
  for (const [name, answer, title, canRetry] of ANSWERS) {
    test(name, async ({ page, server }) => {
      server.intercept = (_, path) => (path === 'manifest' ? answer : undefined);
      await openPack(page);
      await expect(heading(page)).toHaveText(title);
      await expect(heading(page)).toBeFocused();
      await expect(page.locator('#message-text')).toBeVisible({ timeout: 1000 });
      await expect(button(page, 'Try again')).toBeVisible({ visible: canRetry });
      if (!canRetry) return;
      server.intercept = () => undefined;
      await button(page, 'Try again').tap();
      await expect(status(page)).toHaveText('2 songs ready to save (1 MB).');
    });
  }

  test('a link that expires during a download', async ({ page, server }) => {
    server.intercept = (_, path) =>
      path === server.track(2) ? { status: 403, body: linkExpired } : undefined;
    await openPack(page);
    await expect(heading(page)).toHaveText('This link has expired');
  });

  test('after that, a failed download is not tried again', async ({ page, server }) => {
    const expiry = Promise.withResolvers<undefined>();
    server.intercept = async (_, path) => {
      if (path === server.track(2)) return SERVER_FAULT;
      if (path !== server.track(1)) return undefined;
      await expiry.promise;
      return { status: 403, body: linkExpired };
    };
    await holdWaits(page);
    await openPack(page);
    await expect.poll(() => waits(page)).toEqual([1000]); // the link expires during this one
    expiry.resolve(undefined);
    await expect(heading(page)).toHaveText('This link has expired');
    await expectNoOtherTry(page);
    expect(server.count('GET', server.track(2))).toBe(1);
  });

  test('nor is the saved list, when the song list says that the link is dead', async ({
    page,
    server,
  }) => {
    const expiry = Promise.withResolvers<undefined>();
    server.intercept = async (_, path) => {
      if (path === 'saved') return SERVER_FAULT;
      await expiry.promise;
      return { status: 403, body: linkExpired };
    };
    await holdWaits(page);
    await openPack(page);
    await expect.poll(() => waits(page)).toEqual([1000]);
    expiry.resolve(undefined);
    await expect(heading(page)).toHaveText('This link has expired');
    await expectNoOtherTry(page);
    expect(server.count('GET', 'saved')).toBe(1);
  });

  test('nor is a post, when a download says that the link is dead', async ({ page, server }) => {
    server.setSongs(6);
    const revoked = Promise.withResolvers<undefined>();
    server.intercept = async (method, path) => {
      if (method === 'POST') return SERVER_FAULT;
      if (path !== server.track(6)) return undefined;
      await revoked.promise;
      return { status: 403, body: linkRevoked };
    };
    await holdWaits(page);
    await openPack(page);
    await save(page).tap();
    await expect.poll(() => waits(page)).toEqual([1000]);
    revoked.resolve(undefined);
    await expect(heading(page)).toHaveText('This link was turned off');
    await expectNoOtherTry(page);
    expect(server.count('POST', 'saved')).toBe(1);
  });

  test('nor is the song list asked for, when the answer to a post comes after that', async ({
    page,
    server,
  }) => {
    server.setSongs(6);
    const revoked = Promise.withResolvers<undefined>();
    const late = Promise.withResolvers<undefined>();
    server.intercept = async (method, path) => {
      if (method === 'POST') {
        await late.promise;
        return { status: 404, body: notInPack };
      }
      if (path !== server.track(6)) return undefined;
      await revoked.promise;
      return { status: 403, body: linkRevoked };
    };
    await openPack(page);
    await save(page).tap();
    await expect.poll(() => server.count('POST', 'saved')).toBe(1);
    revoked.resolve(undefined);
    await expect(heading(page)).toHaveText('This link was turned off');
    const answered = page.waitForResponse((response) => response.request().method() === 'POST');
    late.resolve(undefined);
    await answered;
    await page.waitForTimeout(300); // time enough for a request, if there were one
    expect(server.count('GET', 'manifest')).toBe(1);
  });

  test('after that, running downloads are cut off and no other starts', async ({
    page,
    server,
  }) => {
    server.setSongs(5);
    const others = Promise.withResolvers<undefined>();
    server.intercept = (_, path) => {
      if (path === server.track(1)) return { status: 403, body: linkExpired };
      return path.startsWith('tracks/') ? others.promise : undefined;
    };
    const cutOff = Promise.all(
      [2, 3].map((n) =>
        page.waitForEvent('requestfailed', (request) => request.url().endsWith(server.hash(n))),
      ),
    );
    await openPack(page);
    await expect(heading(page)).toHaveText('This link has expired');
    await cutOff;
    expect(await page.evaluate(() => window.phone.timers.size)).toBe(0);
    others.resolve(undefined);
    await page.waitForTimeout(300); // time enough for a fourth request, if there were one
    expect(server.calls.filter((call) => call.path.startsWith('tracks/'))).toHaveLength(3);
    await expect(page.locator('#new-songs li', { hasText: 'Ready' })).toHaveCount(0);
  });

  test('an empty pack', async ({ page, server }) => {
    server.setSongs(0);
    await openPack(page);
    await expect(heading(page)).toHaveText('No songs yet');
  });

  for (const url of [
    '/p/pk_7f3k2m9x',
    '/p/pk_7f3k2m9x#t=tooshort',
    `/p/nope#t=${TOKEN}`,
    `/p/#t=${TOKEN}`,
  ]) {
    test(`a malformed link: ${url.replace(TOKEN, '<token>')}`, async ({ page, server }) => {
      await page.goto(url);
      await expect(heading(page)).toHaveText('This link is not complete');
      expect(server.calls).toEqual([]);
    });
  }

  test('a query added by another app does not break the link', async ({ page, server }) => {
    server.setSongs(1);
    await page.addInitScript(() => localStorage.setItem('lazylocal-guide-seen', '1'));
    await page.goto(PACK_URL.replace('#', '?from=chat#'));
    await expect(status(page)).toHaveText('1 song ready to save (1 MB).');
  });

  for (const support of ['says no', 'is missing']) {
    test(`canShare ${support}: open in Safari, nothing downloaded`, async ({ page, server }) => {
      await page.addInitScript((isMissing) => {
        const canShare = isMissing ? undefined : () => false;
        Object.defineProperty(navigator, 'canShare', { value: canShare });
      }, support === 'is missing');
      await page.goto(PACK_URL);
      await expect(heading(page)).toHaveText('Open this link in Safari');
      expect(server.calls).toEqual([]);
    });
  }
});

test.describe('privacy', () => {
  test('the token is only ever in the Authorization header', async ({ page, server }) => {
    const urls: string[] = [];
    const logs: string[] = [];
    page.on('request', (request) => urls.push(request.url(), request.headers().referer ?? ''));
    page.on('console', (message) => logs.push(message.text()));
    server.intercept = (method) => (method === 'POST' ? SERVER_FAULT : undefined);
    await page.goto(PACK_URL);
    await button(page, 'Continue').tap();
    await save(page).tap();
    await expect(page.getByRole('alert')).toBeVisible();

    expect(server.calls.length).toBeGreaterThan(4);
    for (const call of server.calls) expect(call.authorization).toBe(`Bearer ${TOKEN}`);
    // The first address is the page's own. Browsers do not send the part after the #.
    const requested = urls.filter((url) => !url.endsWith(PACK_URL));
    expect(requested.length).toBeGreaterThan(4);
    expect(requested.join('\n')).not.toContain(TOKEN);
    expect(logs.join('\n')).not.toContain(TOKEN);

    const kept = await page.evaluate(async () => ({
      local: { ...localStorage },
      session: { ...sessionStorage },
      cookies: document.cookie,
      databases: await indexedDB.databases(),
      caches: await caches.keys(),
      history: history.state,
      html: document.documentElement.outerHTML,
    }));
    expect(kept.html).not.toContain(TOKEN);
    expect({ ...kept, html: '' }).toEqual({
      local: { 'lazylocal-guide-seen': '1' },
      session: {},
      cookies: '',
      databases: [],
      caches: [],
      history: null,
      html: '',
    });
  });

  test('text from the manifest is shown as text', async ({ page, server }) => {
    const nasty = '<img src=x onerror="alert(1)"><b>bold</b>';
    const [track] = server.manifest.tracks;
    if (!track) throw new Error('No track');
    server.manifest = {
      ...server.manifest,
      title: nasty,
      tracks: [{ ...track, title: nasty, artist: nasty }],
    };
    await openPack(page);
    await expect(heading(page)).toHaveText(nasty);
    await expect(page.locator('#new-songs li')).toContainText(nasty);
    await expect(page.locator('main img, main b')).toHaveCount(0);
  });

  test('blocked storage does not stop the page', async ({ page, server }) => {
    server.setSongs(1);
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('Blocked', 'SecurityError');
        },
      });
    });
    await page.goto(PACK_URL);
    await button(page, 'Continue').tap();
    await save(page).tap();
    await expect(status(page)).toHaveText(/^All done/);
  });
});
