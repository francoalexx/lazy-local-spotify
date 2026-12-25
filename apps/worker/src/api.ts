import {
  blobKey,
  buildShareLink,
  CreateLinkRequestSchema,
  CreateLinkResponseSchema,
  type ErrorCode,
  ErrorResponseSchema,
  GetManifestResponseSchema,
  GetSavedResponseSchema,
  isLinkId,
  isLinkToken,
  isPackId,
  isSha256,
  LinksFileSchema,
  ListLinksResponseSchema,
  linksKey,
  manifestKey,
  PostSavedRequestSchema,
  PutManifestRequestSchema,
  SavedLedgerSchema,
  savedKey,
} from '@lazylocal/contracts';
import { isAdmin, newToken, tokenHash } from './auth.ts';
import { byteRange } from './range.ts';
import type { Storage } from './storage.ts';

const messages = {
  invalid_token: 'Invalid credentials.',
  link_revoked: 'This link has been revoked.',
  link_expired: 'This link has expired.',
  not_in_pack: 'Track not found in this pack.',
  bad_request: 'Invalid request.',
};

function error(status: number, code: ErrorCode = 'bad_request') {
  const body = ErrorResponseSchema.parse({ error: { code, message: messages[code] } });
  const response = Response.json(body, { status });
  if (status === 401) response.headers.set('WWW-Authenticate', 'Bearer');
  return response;
}

// Grows from about 50 ms to 2 s. The random part keeps writers that collided once from colliding again.
const pause = (count: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, Math.min(2000, 50 * 2 ** (count - 1)) * (0.5 + Math.random()));
  });

async function retry(attempt: () => Promise<Response | false>) {
  for (let count = 0; count < 10; count++) {
    if (count > 0) await pause(count);
    const response = await attempt();
    if (response) return response;
  }
  throw new Error('Write contention');
}

const done = () => new Response(null, { status: 204 });

function linksFile(value: unknown) {
  return LinksFileSchema.parse(value === undefined ? { schemaVersion: 1, links: [] } : value);
}

function ledger(value: unknown) {
  return SavedLedgerSchema.parse(value === undefined ? { schemaVersion: 1, saved: {} } : value);
}

async function track(storage: Storage, key: string, header: string | null) {
  const size = await storage.size(key);
  if (size === null) throw new Error('Missing blob');
  const range = byteRange(header, size);
  if (range === null) {
    const response = error(416);
    response.headers.set('Content-Range', `bytes */${size}`);
    response.headers.set('Accept-Ranges', 'bytes');
    return response;
  }
  const headers = new Headers({
    'Content-Type': 'audio/mpeg',
    'Content-Length': String(range?.length ?? size),
    'Accept-Ranges': 'bytes',
  });
  if (range) {
    const end = range.offset + range.length - 1;
    headers.set('Content-Range', `bytes ${range.offset}-${end}/${size}`);
  }
  return new Response(await storage.readBlob(key, range), { status: range ? 206 : 200, headers });
}

export function createHandler(storage: Storage, adminKey: string | undefined, now = Date.now) {
  // Reapply the change to the latest document when a write is refused: another one came first, or R2's limit.
  function update(
    key: string,
    change: (value: unknown) => Response | { value: unknown; response: Response },
  ) {
    return retry(async () => {
      const current = await storage.readJson(key);
      const result = change(current?.value);
      if (result instanceof Response) return result;
      const isWritten = await storage.writeJson(key, result.value, current?.version ?? null);
      return isWritten && result.response;
    });
  }

  async function admin(request: Request, url: URL) {
    const { method } = request;
    const blob = /^\/api\/v1\/admin\/blobs\/([^/]+)$/.exec(url.pathname)?.[1];
    if (blob && (method === 'HEAD' || method === 'PUT')) {
      if (!isSha256(blob)) return error(400);
      const key = blobKey(blob);
      if (method === 'HEAD') {
        return new Response(null, { status: (await storage.size(key)) === null ? 404 : 200 });
      }
      // R2 refuses a body of unknown length. Checked here so that the local folder refuses it too.
      if (!request.headers.has('Content-Length')) return error(411);
      if (!request.body || !(await storage.writeBlob(key, request.body, blob))) return error(400);
      return done();
    }

    const [, pack, resource, id] =
      /^\/api\/v1\/admin\/packs\/([^/]+)\/(manifest|links)(?:\/([^/]+))?$/.exec(url.pathname) ?? [];
    if (!pack) return error(404);
    if (!isPackId(pack)) return error(400);
    if (resource === 'manifest') {
      if (method === 'GET' && !id) {
        const stored = await storage.readJson(manifestKey(pack));
        if (!stored) return new Response(null, { status: 404 });
        return Response.json(GetManifestResponseSchema.parse(stored.value));
      }
      if (method !== 'PUT' || id) return error(404);
      const parsed = PutManifestRequestSchema.safeParse(await request.json().catch(() => null));
      if (!parsed.success || parsed.data.packId !== pack) return error(400);
      // Overwrites without reading, so that sending again also repairs a damaged manifest.
      return retry(async () => (await storage.writeJson(manifestKey(pack), parsed.data)) && done());
    }

    if (!(await storage.readJson(manifestKey(pack)))) return error(404);
    const key = linksKey(pack);
    if (method === 'GET' && !id) {
      const { links } = linksFile((await storage.readJson(key))?.value);
      return Response.json(
        ListLinksResponseSchema.parse({
          links: links.map(({ tokenSha256: _, ...publicLink }) => publicLink),
        }),
      );
    }
    if (method === 'DELETE' && id && isLinkId(id)) {
      return update(key, (current) => {
        const file = linksFile(current);
        const link = file.links.find((entry) => entry.id === id);
        if (!link) return error(404);
        if (link.revokedAt) return done();
        link.revokedAt = new Date(now()).toISOString();
        return { value: file, response: done() };
      });
    }
    if (method !== 'POST' || id) return error(404);
    const parsed = CreateLinkRequestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return error(400);
    const token = newToken();
    const tokenSha256 = await tokenHash(token);
    let shareUrl: string;
    try {
      shareUrl = buildShareLink({ origin: url.origin, packId: pack, token });
    } catch {
      // The request origin must be HTTPS or local loopback HTTP.
      return error(400);
    }
    const createdAt = new Date(now()).toISOString();
    return update(key, (current) => {
      const file = linksFile(current);
      let next = 1n;
      for (const entry of file.links) {
        const n = BigInt(entry.id.slice(3));
        if (n >= next) next = n + 1n;
      }
      const id = `lk_${next}`;
      file.links.push({ id, tokenSha256, ...parsed.data, createdAt, revokedAt: null });
      return {
        value: file,
        response: Response.json(CreateLinkResponseSchema.parse({ id, url: shareUrl })),
      };
    });
  }

  async function route(request: Request) {
    const url = new URL(request.url);
    const token = /^Bearer +(.+)$/i.exec(request.headers.get('Authorization') ?? '')?.[1] ?? '';
    if (url.pathname.startsWith('/api/v1/admin/')) {
      if (!(await isAdmin(token, adminKey))) return error(401, 'invalid_token');
      return admin(request, url);
    }

    const [, pack, resource, hash] =
      /^\/api\/v1\/packs\/([^/]+)\/(manifest|saved|tracks\/([^/]+))$/.exec(url.pathname) ?? [];
    if (!pack) return error(404);
    if (!isPackId(pack) || !isLinkToken(token)) return error(401, 'invalid_token');
    const { links } = linksFile((await storage.readJson(linksKey(pack)))?.value);
    const digest = await tokenHash(token);
    const link = links.find((entry) => entry.tokenSha256 === digest);
    if (!link) return error(401, 'invalid_token');
    const stored = await storage.readJson(manifestKey(pack));
    if (!stored) return error(401, 'invalid_token');
    if (link.revokedAt) return error(403, 'link_revoked');
    if (link.expiresAt && Date.parse(link.expiresAt) <= now()) return error(403, 'link_expired');

    const manifest = GetManifestResponseSchema.parse(stored.value);
    const { method } = request;
    if (resource === 'manifest' && method === 'GET') return Response.json(manifest);
    const contains = (sha: string) => manifest.tracks.some((t) => t.sha256 === sha);
    if (hash && method === 'GET') {
      if (!isSha256(hash)) return error(400);
      if (!contains(hash)) return error(404, 'not_in_pack');
      return track(storage, blobKey(hash), request.headers.get('Range'));
    }
    if (resource !== 'saved') return error(404);
    const key = savedKey(pack, link.id);
    if (method === 'GET') {
      const { saved } = ledger((await storage.readJson(key))?.value);
      return Response.json(GetSavedResponseSchema.parse({ saved }));
    }
    if (method !== 'POST') return error(404);
    const parsed = PostSavedRequestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return error(400);
    if (!parsed.data.sha256.every(contains)) return error(404, 'not_in_pack');
    const savedAt = new Date(now()).toISOString();
    return update(key, (current) => {
      const file = ledger(current);
      const unsaved = parsed.data.sha256.filter((sha) => !file.saved[sha]);
      if (unsaved.length === 0) return done();
      for (const sha of unsaved) file.saved[sha] = savedAt;
      return { value: file, response: done() };
    });
  }

  return async (request: Request): Promise<Response> => {
    let response: Response;
    try {
      response = await route(request);
    } catch (cause) {
      // The answer says nothing about the fault, so the log has to. No headers and no body: they hold secrets.
      console.error('Request failed:', request.method, new URL(request.url).pathname, cause);
      response = new Response('Internal server error', { status: 500 });
    }
    response.headers.set('Cache-Control', 'private, no-store');
    return request.method === 'HEAD' ? new Response(null, response) : response;
  };
}
