import AxeBuilder from '@axe-core/playwright';
import { expect, openPack, PACK_URL, test } from './stub.ts';

for (const colorScheme of ['light', 'dark'] as const) {
  test(`accessibility, ${colorScheme}: every screen of a visit`, async ({ page, server }) => {
    await page.emulateMedia({ colorScheme });
    server.setSongs(6);
    server.intercept = (method, path) =>
      method === 'POST' || path === server.track(1)
        ? { status: 500, body: 'Internal Server Error' }
        : undefined;

    const check = async () => {
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      for (const target of await page.locator('button:visible, summary:visible').all()) {
        const box = await target.boundingBox();
        expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
      }
    };

    await page.goto(PACK_URL);
    await expect(page.getByRole('heading', { name: 'Get Spotify ready' })).toBeFocused();
    await check();
    await page.getByRole('button', { name: 'Continue' }).tap();
    await expect(page.getByRole('status')).toHaveText(/^4 songs ready to save/);
    await check();
    await page.getByRole('button', { name: 'Save to Spotify' }).tap();
    await expect(page.getByRole('alert')).toBeVisible();
    await page.getByText('Already saved (4)').tap();
    await page.getByText('It does not say Spotify?').tap();
    await check();
    await page.getByRole('button', { name: 'How to get Spotify ready' }).tap();
    await expect(page.getByRole('heading', { name: 'Get Spotify ready' })).toBeFocused();
    server.intercept = () => 'offline';
    await page.reload();
    await expect(page.getByRole('heading', { name: 'No connection' })).toBeVisible();
    await check();
  });
}

test('very large text does not make the page scroll sideways', async ({ page, server }) => {
  server.saved = { [server.hash(1)]: '2026-12-26T02:11:09Z' };
  await page.goto(PACK_URL);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '40px';
  });
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Continue' }).tap();
  await page.getByText('Already saved (1)').tap();
  expect(await overflow()).toBeLessThanOrEqual(0);

  const row = page.locator('#saved-songs li');
  const [rowBox, title, artist, button] = await Promise.all(
    [row, row.locator('.title'), row.locator('.artist'), row.getByRole('button')].map((part) =>
      part.boundingBox(),
    ),
  );
  if (!rowBox || !title || !artist || !button) throw new Error('A part of the row is not shown');
  for (const text of [title, artist]) {
    expect(text.width).toBeGreaterThan(rowBox.width / 2);
    const isBeside = text.x + text.width <= button.x;
    const isAbove = text.y + text.height <= button.y;
    expect(isBeside || isAbove).toBe(true);
  }
});

test('the way to the folder: nothing is cut off at the largest text size', async ({
  page,
  server,
}) => {
  server.setSongs(6);
  await page.setViewportSize({ width: 320, height: 454 });
  await openPack(page);
  await expect(page.getByRole('button', { name: 'Save to Spotify' })).toBeEnabled();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '53px'; // the largest that iOS sets
  });
  const check = async () => {
    for (const step of await page.locator('#way li').all()) {
      const [icon, text, card] = await Promise.all(
        [step.locator('svg'), step.locator('strong'), page.locator('#sending')].map((part) =>
          part.boundingBox(),
        ),
      );
      if (!icon || !text || !card) throw new Error('A part of a step is not shown');
      expect(icon.x + icon.width).toBeLessThanOrEqual(text.x);
      expect(text.x + text.width).toBeLessThanOrEqual(card.x + card.width);
      // No word is broken in two: the longest one fits on a line.
      const isTooNarrow = await step.locator('strong').evaluate((element) => {
        element.style.overflowWrap = 'normal';
        return element.scrollWidth > element.clientWidth;
      });
      expect(isTooNarrow).toBe(false);
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  };
  await check();
  await page.evaluate(() => window.phone.outcomes.push('cancel'));
  await page.getByRole('button', { name: 'Save to Spotify' }).tap();
  await expect(page.getByRole('status')).toHaveText(/^Not saved yet/);
  await check();

  // The next batch: the steps are in the part that opens.
  await page.getByRole('button', { name: 'Save to Spotify' }).tap();
  await expect(page.getByRole('status')).toHaveText(/^1 song ready/);
  await page.getByText('It does not say Spotify?').tap();
  await check();
});

test('on a small iPhone, the first visit shows the way and the button without scrolling', async ({
  page,
  server,
}) => {
  server.setSongs(5);
  await page.setViewportSize({ width: 375, height: 547 });
  await openPack(page);
  const share = page.getByRole('button', { name: 'Save to Spotify' });
  await expect(share).toBeEnabled();
  await expect(page.locator('#way')).toBeInViewport({ ratio: 1 });
  await expect(share).toBeInViewport({ ratio: 1 });
});

test('glass: blurred panels over a dark page, and solid ones on request', async ({
  page,
  server,
}) => {
  server.saved = { [server.hash(1)]: '2026-12-26T02:11:09Z' };
  await page.emulateMedia({ colorScheme: 'light' });
  await openPack(page);
  const surface = (selector: string) =>
    page.locator(selector).evaluate((element) => {
      const { backdropFilter, backgroundColor } = getComputedStyle(element);
      return { isBlurred: backdropFilter.includes('blur'), backgroundColor };
    });
  expect((await surface('body')).backgroundColor).toBe('rgb(5, 6, 10)');
  expect(await surface('#sending')).toEqual({
    isBlurred: true,
    backgroundColor: 'rgba(14, 15, 21, 0.45)',
  });
  // Blur costs work for every pixel: never on a list, and never twice for the same one.
  expect((await surface('#new-songs')).isBlurred).toBe(false);
  expect((await surface('#saved-section')).isBlurred).toBe(false);
  await expect(page.locator('.glass .glass, .glass .sheet, .sheet .glass')).toHaveCount(0);

  await page.emulateMedia({ contrast: 'more' });
  const light = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    return ['--pool', '--band', '--band-cool'].map((name) => style.getPropertyValue(name).trim());
  });
  // The build writes `transparent` in a shorter way.
  for (const value of light) expect(value).toMatch(/^(0%|transparent|#0000)$/);
  expect(await surface('#sending')).toEqual({
    isBlurred: false,
    backgroundColor: 'rgb(18, 19, 25)',
  });
  for (const list of ['#new-songs', '#saved-section']) {
    expect((await surface(list)).backgroundColor).toBe('rgb(10, 11, 15)');
  }
});
