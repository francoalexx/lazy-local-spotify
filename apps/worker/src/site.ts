// The page and its files, around the API. The same code runs on Cloudflare and in `lazylocal serve`.

/** Gives the built file at the request's path, or a 404. On Cloudflare this is the assets binding. */
export type Assets = (request: Request) => Promise<Response>;

// The page loads its own script and style and calls its own API. Nothing else is allowed.
const POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

export function createSite(api: (request: Request) => Promise<Response>, assets: Assets) {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return api(request);

    const headers = new Headers({
      'Content-Security-Policy': POLICY,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
    });
    const { method } = request;
    if (method !== 'GET' && method !== 'HEAD') {
      headers.set('Allow', 'GET, HEAD');
      return new Response('Method not allowed', { status: 405, headers });
    }
    // One page for every pack id, real or not: it shows nothing until the API has accepted the link's token.
    // Its files are the only other thing here. The page has no address of its own.
    const isHashed = url.pathname.startsWith('/assets/');
    if (/^\/p\/[^/]+$/.test(url.pathname)) url.pathname = '/index.html';
    else if (!isHashed) return new Response('Not found', { status: 404, headers });
    const found = await assets(new Request(url, { method, headers: request.headers }));
    if (found.status === 404) return new Response('Not found', { status: 404, headers });

    for (const [name, value] of found.headers) if (!headers.has(name)) headers.set(name, value);
    // Vite puts a hash of the content in these names, so a file never changes. The page itself is checked each time.
    headers.set('Cache-Control', isHashed ? 'public, max-age=31536000, immutable' : 'no-cache');
    return new Response(method === 'HEAD' ? null : found.body, { status: found.status, headers });
  };
}
