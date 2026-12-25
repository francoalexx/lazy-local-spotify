import {
  CreateLinkResponseSchema,
  type ErrorCode,
  ErrorResponseSchema,
  GetManifestResponseSchema,
  GetSavedResponseSchema,
  LinksFileSchema,
  ListLinksResponseSchema,
  linksKey,
  parseShareLink,
  SavedLedgerSchema,
  savedKey,
} from '@lazylocal/contracts';
import permanent from '@lazylocal/contracts/fixtures/create-link-request.valid.json';
import expiring from '@lazylocal/contracts/fixtures/create-link-request.valid-expiring.json';
import invalidManifest from '@lazylocal/contracts/fixtures/manifest.invalid-unknown-field.json';
import manifest from '@lazylocal/contracts/fixtures/manifest.valid.json';
import batch from '@lazylocal/contracts/fixtures/post-saved-request.valid.json';
import { beforeEach, expect, test, vi } from 'vitest';
import { createHandler } from '../src/api.ts';
import type { Storage } from '../src/storage.ts';

const origin = 'https://example.com:8443';
const pack = `/packs/${manifest.packId}`;
const admin = `/admin${pack}`;
const links = `${admin}/links`;
const bytes = '0123456789';
const sha = '84d89877f0d4041efb6bf91a16f0248f2fd573e6af05c19f96bedb9f882f7882';
const blob = `/admin/blobs/${sha}`;
const track = `${pack}/tracks/${sha}`;
const wrong = 'A'.repeat(43);

async function failure(response: Response, status: number, code: ErrorCode = 'bad_request') {
  expect(response.status).toBe(status);
  const body = ErrorResponseSchema.parse(await response.json());
  expect(body.error.code).toBe(code);
  return body;
}

export function routeTests(makeStore: () => Storage, adminKey: string) {
  let store: Storage;
  let handle: ReturnType<typeof createHandler>;
  let now: number;
  beforeEach(() => {
    store = makeStore();
    now = Date.parse(manifest.generatedAt);
    handle = createHandler(store, adminKey, () => now);
  });

  async function send(
    method: string,
    path: string,
    token?: string,
    data?: unknown,
    range?: string,
  ) {
    const headers = new Headers();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (range) headers.set('Range', range);
    const body = typeof data === 'string' ? data : data === undefined ? null : JSON.stringify(data);
    if (body !== null) headers.set('Content-Length', String(body.length));
    const response = await handle(
      new Request(`${origin}/api/v1${path}`, { method, headers, body }),
    );
    expect(response.headers.get('Cache-Control')).toContain('no-store');
    if (method === 'HEAD' || response.status === 204) expect(response.body).toBeNull();
    return response;
  }

  async function publish(value: unknown = manifest) {
    expect((await send('PUT', `${admin}/manifest`, adminKey, value)).status).toBe(204);
  }

  async function create(request: typeof permanent | typeof expiring = permanent) {
    const response = await send('POST', links, adminKey, request);
    expect(response.status).toBe(200);
    const { id, url } = CreateLinkResponseSchema.parse(await response.json());
    const share = parseShareLink(url);
    if (!share) throw new Error('Invalid share link');
    expect(share.origin).toBe(origin);
    expect(share.packId).toBe(manifest.packId);
    return { id, token: share.token };
  }

  async function list() {
    const response = await send('GET', links, adminKey);
    expect(response.status).toBe(200);
    return ListLinksResponseSchema.parse(await response.json()).links;
  }

  async function saved(token: string) {
    const response = await send('GET', `${pack}/saved`, token);
    expect(response.status).toBe(200);
    return GetSavedResponseSchema.parse(await response.json()).saved;
  }

  test('admin auth fails closed with absent or incorrect credentials', async () => {
    for (const key of [undefined, wrong]) {
      await failure(await send('GET', links, key), 401, 'invalid_token');
      expect((await send('HEAD', blob, key)).status).toBe(401);
    }
    for (const key of [undefined, '']) {
      handle = createHandler(store, key);
      await failure(
        await send('PUT', `${admin}/manifest`, adminKey, manifest),
        401,
        'invalid_token',
      );
    }
  });

  test('rejects bad JSON, invalid schemas, wrong pack IDs and unknown routes', async () => {
    for (const value of ['{', invalidManifest, { ...manifest, packId: 'pk_00000000' }]) {
      await failure(await send('PUT', `${admin}/manifest`, adminKey, value), 400);
    }
    await failure(await send('GET', '/unknown'), 404);
    await failure(await send('PUT', '/admin/blobs/bad', adminKey, bytes), 400);
    await failure(await send('GET', links, adminKey), 404);
    await failure(await send('POST', links, adminKey, permanent), 404);
    await failure(await send('DELETE', `${links}/lk_1`, adminKey), 404);
    await publish();
    await failure(await send('POST', links, adminKey, { label: 'test' }), 400);
    await failure(await send('DELETE', `${links}/lk_1`, adminKey), 404);
    expect(await list()).toEqual([]);
  });

  test('the sender reads the manifest back; only the right key learns that there is none', async () => {
    const path = `${admin}/manifest`;
    const none = await send('GET', path, adminKey);
    expect(none.status).toBe(404);
    expect(none.body).toBeNull();
    const refused = await failure(await send('GET', path, wrong), 401, 'invalid_token');
    await publish();
    expect(await failure(await send('GET', path, wrong), 401, 'invalid_token')).toEqual(refused);
    const response = await send('GET', path, adminKey);
    expect(response.status).toBe(200);
    expect(GetManifestResponseSchema.parse(await response.json())).toEqual(manifest);
    const { token } = await create();
    await failure(await send('GET', path, token), 401, 'invalid_token');
  });

  test('uses only the bearer token for this pack and never lists or stores the raw token', async () => {
    await publish();
    const { token, id } = await create();
    const file = LinksFileSchema.parse((await store.readJson(linksKey(manifest.packId)))?.value);
    expect(JSON.stringify(file)).not.toContain(token);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
    const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    expect(file.links[0]?.tokenSha256).toBe(hex);
    expect(await list()).toEqual([
      { id, ...permanent, createdAt: new Date(now).toISOString(), revokedAt: null },
    ]);
    const path = `${pack}/manifest`;
    const response = await send('GET', path, token);
    expect(response.status).toBe(200);
    expect(GetManifestResponseSchema.parse(await response.json())).toEqual(manifest);
    const unknown = await failure(
      await send('GET', '/packs/pk_00000000/manifest', token),
      401,
      'invalid_token',
    );
    for (const key of [undefined, wrong, adminKey]) {
      expect(await failure(await send('GET', path, key), 401, 'invalid_token')).toEqual(unknown);
    }
    await failure(await send('GET', links, token), 401, 'invalid_token');
    const other = { ...manifest, packId: 'pk_00000000' };
    expect(
      (await send('PUT', `/admin/packs/${other.packId}/manifest`, adminKey, other)).status,
    ).toBe(204);
    await failure(await send('GET', '/packs/pk_00000000/manifest', token), 401, 'invalid_token');
  });

  test('expires at the boundary and preserves the first revoke time, with revoke taking priority', async () => {
    await publish();
    const { id, token } = await create(expiring);
    now = Date.parse(expiring.expiresAt) - 1;
    expect(await saved(token)).toEqual({});
    now++;
    await failure(await send('GET', `${pack}/saved`, token), 403, 'link_expired');
    const revokedAt = new Date(now).toISOString();
    expect((await send('DELETE', `${links}/${id}`, adminKey)).status).toBe(204);
    now++;
    expect((await send('DELETE', `${links}/${id}`, adminKey)).status).toBe(204);
    expect((await list())[0]?.revokedAt).toBe(revokedAt);
    await failure(await send('GET', track, token), 403, 'link_revoked');
    await failure(await send('GET', track, wrong), 401, 'invalid_token');
  });

  test('accepts repeat uploads and never publishes mismatched bytes', async () => {
    await failure(await send('PUT', blob, adminKey, 'wrong'), 400);
    expect((await send('HEAD', blob, adminKey)).status).toBe(404);
    for (let i = 0; i < 2; i++) {
      expect((await send('PUT', blob, adminKey, bytes)).status).toBe(204);
      expect((await send('HEAD', blob, adminKey)).status).toBe(200);
    }
    await failure(await send('PUT', blob, adminKey, 'wrong'), 400);
    await publish();
    const { token } = await create();
    await failure(await send('GET', track, token), 404, 'not_in_pack');
    await publish({
      ...manifest,
      tracks: [{ ...manifest.tracks[0], sha256: sha, sizeBytes: bytes.length }],
    });
    const response = await send('GET', track, token);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('audio/mpeg');
    expect(response.headers.get('Accept-Ranges')).toBe('bytes');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new TextEncoder().encode(bytes));
  });

  test('refuses an upload of unknown length, which R2 cannot store', async () => {
    const request = new Request(`${origin}/api/v1${blob}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminKey}` },
      body: bytes,
    });
    await failure(await handle(request), 411);
    expect((await send('HEAD', blob, adminKey)).status).toBe(404);
  });

  test('the same upload several times at once, during a download, succeeds every time', async () => {
    await publish({
      ...manifest,
      tracks: [{ ...manifest.tracks[0], sha256: sha, sizeBytes: bytes.length }],
    });
    const { token } = await create();
    const uploads = () => Promise.all([1, 2, 3, 4].map(() => send('PUT', blob, adminKey, bytes)));
    expect((await uploads()).map((r) => r.status)).toEqual([204, 204, 204, 204]);
    const download = await send('GET', track, token);
    expect((await uploads()).map((r) => r.status)).toEqual([204, 204, 204, 204]);
    expect(await download.text()).toBe(bytes);
  });

  test('accepts an admin key with spaces and commas', async () => {
    handle = createHandler(store, 'my, long key');
    expect((await send('HEAD', blob, 'my, long key')).status).toBe(404);
    expect((await send('HEAD', blob, 'my,')).status).toBe(401);
  });

  test('serves single ranges and reports unsatisfiable and malformed byte ranges', async () => {
    await publish({
      ...manifest,
      tracks: [{ ...manifest.tracks[0], sha256: sha, sizeBytes: bytes.length }],
    });
    expect((await send('PUT', blob, adminKey, bytes)).status).toBe(204);
    const { token } = await create();
    for (const [range, start, end] of [
      ['bytes=0-1', 0, 1],
      ['bytes=3-5', 3, 5],
      ['bytes=6-', 6, 9],
      ['bytes=-3', 7, 9],
      ['bytes=-99', 0, 9],
      ['bytes=9-99', 9, 9],
    ] as const) {
      const response = await send('GET', track, token, undefined, range);
      expect(response.status).toBe(206);
      expect(response.headers.get('Accept-Ranges')).toBe('bytes');
      expect(response.headers.get('Content-Range')).toBe(`bytes ${start}-${end}/10`);
      expect(response.headers.get('Content-Length')).toBe(String(end - start + 1));
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(
        new TextEncoder().encode(bytes.slice(start, end + 1)),
      );
    }
    for (const range of ['bytes=10-', 'bytes=3-2', 'bytes=-0', 'bytes=no', 'bytes=0-1,3-4']) {
      const response = await send('GET', track, token, undefined, range);
      await failure(response, 416);
      expect(response.headers.get('Content-Range')).toBe('bytes */10');
      expect(response.headers.get('Accept-Ranges')).toBe('bytes');
    }
  });

  test('validates the whole saved batch, keeps first times and isolates ledgers by link', async () => {
    await publish();
    const { token, id } = await create();
    const path = `${pack}/saved`;
    await failure(await send('POST', path, token, { sha256: [] }), 400);
    await failure(
      await send('POST', path, token, { sha256: [...batch.sha256, sha] }),
      404,
      'not_in_pack',
    );
    expect(await saved(token)).toEqual({});
    expect((await send('POST', path, token, batch)).status).toBe(204);
    const expected = Object.fromEntries(
      batch.sha256.map((hash) => [hash, new Date(now).toISOString()]),
    );
    now++;
    expect((await send('POST', path, token, batch)).status).toBe(204);
    expect(await saved(token)).toEqual(expected);
    const ledger = await store.readJson(savedKey(manifest.packId, id));
    expect(SavedLedgerSchema.parse(ledger?.value).saved).toEqual(expected);
    expect(await saved((await create()).token)).toEqual({});
    await publish({ ...manifest, tracks: [] });
    await failure(await send('POST', path, token, batch), 404, 'not_in_pack');
    expect(await saved(token)).toEqual(expected);
  });

  test('simultaneous creates, saves and revokes keep both changes', async () => {
    await publish();
    const [a, b] = await Promise.all([create(), create()]);
    expect(a.id).not.toBe(b.id);
    expect(await list()).toHaveLength(2);
    const posts = await Promise.all(
      batch.sha256.map((hash) => send('POST', `${pack}/saved`, a.token, { sha256: [hash] })),
    );
    expect(posts.map((response) => response.status)).toEqual([204, 204]);
    expect(Object.keys(await saved(a.token)).sort()).toEqual([...batch.sha256].sort());
    const deletes = await Promise.all(
      [a, b].map((link) => send('DELETE', `${links}/${link.id}`, adminKey)),
    );
    expect(deletes.map((response) => response.status)).toEqual([204, 204]);
    expect((await list()).map((link) => link.revokedAt)).toEqual(
      Array(2).fill(new Date(now).toISOString()),
    );
  });

  test('twenty links created at once, with readers, all get their own id', async () => {
    await publish();
    const { token } = await create();
    const reads = Array.from({ length: 20 }, () => saved(token));
    const made = await Promise.all(Array.from({ length: 20 }, () => create()));
    await Promise.all(reads);
    expect(new Set(made.map((link) => link.id)).size).toBe(20);
    expect(await list()).toHaveLength(21);
  }, 20_000); // writers that collide wait up to 3 s before each new try

  test('saving again writes nothing', async () => {
    await publish();
    const { token } = await create();
    const path = `${pack}/saved`;
    expect((await send('POST', path, token, batch)).status).toBe(204);
    const write = vi.spyOn(store, 'writeJson');
    expect((await send('POST', path, token, batch)).status).toBe(204);
    expect(write).not.toHaveBeenCalled();
  });

  test('rejects stale versions even when independent handlers share a store', async () => {
    const key = linksKey(manifest.packId);
    const empty = { schemaVersion: 1, links: [] };
    await publish();
    expect(await store.writeJson(key, empty, null)).toBe(true);
    const previous = await store.readJson(key);
    if (!previous) throw new Error('Missing links');
    const { id } = await create();
    const other = makeStore();
    expect(await other.writeJson(key, empty, null)).toBe(false);
    expect(await other.writeJson(key, empty, previous.version)).toBe(false);
    expect((await list()).map((link) => link.id)).toEqual([id]);
  });

  test('refuses to create a link on an insecure non-loopback origin', async () => {
    await publish();
    const response = await handle(
      new Request(`http://example.com/api/v1${links}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminKey}` },
        body: JSON.stringify(permanent),
      }),
    );
    await failure(response, 400);
    expect(await list()).toEqual([]);
  });

  test('a missing blob gives a plain server error, logged without the token', async () => {
    await publish();
    const { token } = await create();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await send('GET', `${pack}/tracks/${batch.sha256[0]}`, token);
    expect(log).toHaveBeenCalledOnce();
    const logged = log.mock.calls.flat().map(String).join(' ');
    log.mockRestore();
    expect(logged).toContain('Missing blob');
    expect(logged).not.toContain(token);
    expect(response.status).toBe(500);
    expect(response.headers.get('Content-Type')).toContain('text/plain');
    expect(await response.text()).toBe('Internal server error');
  });
}
