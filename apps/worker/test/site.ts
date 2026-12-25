import { ErrorResponseSchema } from '@lazylocal/contracts';
import { expect, test } from 'vitest';

type Handle = (request: Request) => Promise<Response>;

const origin = 'https://example.com';
const POLICY =
  "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** The page and its files, as the built page in `apps/web/dist` has them. */
export function siteTests(getHandle: () => Handle) {
  const get = (path: string, method = 'GET') =>
    getHandle()(new Request(`${origin}${path}`, { method }));

  async function page(path: string) {
    const response = await get(path);
    expect(response.status, path).toBe(200);
    expect(response.headers.get('Content-Type')).toMatch(/^text\/html/);
    expect(response.headers.get('Content-Security-Policy')).toBe(POLICY);
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(response.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(response.headers.get('Cache-Control')).toBe('no-cache');
    return response.text();
  }

  test('every pack id gets the same page, whether the pack exists or not', async () => {
    const html = await page('/p/pk_7f3k2m9x');
    expect(html).toContain('<title>Lazy Local</title>');
    expect(await page('/p/pk_00000000?from=an-app')).toBe(html);
    expect(await page('/p/not-a-pack-id')).toBe(html);
  });

  test('the page gets its script and its style, which never change', async () => {
    const html = await page('/p/pk_7f3k2m9x');
    const files = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1]);
    expect(files.map((file) => file?.split('.').pop()).sort()).toEqual(['css', 'js']);
    for (const file of files) {
      const response = await get(String(file));
      expect(response.status, file).toBe(200);
      expect(response.headers.get('Content-Type')).toMatch(
        file?.endsWith('.js') ? /^text\/javascript/ : /^text\/css/,
      );
      expect(response.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
      expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
      expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(1000);
    }
  });

  test.each([
    '/',
    '/p',
    '/p/',
    '/p/a/b',
    '/nope',
    '/assets',
    '/assets/nope.js',
    '/.hidden',
    '/%2e%2e/package.json',
    '/assets/..%2f..%2fpackage.json',
    '/assets/..%5c..%5cpackage.json',
  ])('nothing else is there: %s', async (path) => {
    const response = await get(path);
    expect(response.status).toBe(404);
    expect(response.headers.get('Content-Security-Policy')).toBe(POLICY);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  test('the page can only be read', async () => {
    const response = await get('/p/pk_7f3k2m9x', 'POST');
    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBe('GET, HEAD');
    const head = await get('/p/pk_7f3k2m9x', 'HEAD');
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
  });

  test('the API answers for itself', async () => {
    const response = await get('/api/v1/nope');
    expect(response.status).toBe(404);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    ErrorResponseSchema.parse(await response.json());
  });
}
