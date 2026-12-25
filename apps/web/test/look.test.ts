import AxeBuilder from '@axe-core/playwright';
import { expect, PACK_URL, test } from './stub.ts';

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
});
