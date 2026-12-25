import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { blobKey, linksKey, manifestKey } from '@lazylocal/contracts';
import manifest from '@lazylocal/contracts/fixtures/manifest.valid.json';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { createHandler } from '../src/api.ts';
import { localAssets, localStorage } from '../src/local.ts';
import { createSite } from '../src/site.ts';
import { routeTests } from './routes.ts';
import { siteTests } from './site.ts';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'lazylocal-test-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const adminKey = process.env.ADMIN_KEY;
if (!adminKey) throw new Error('Missing test configuration');
routeTests(() => localStorage(root), adminKey);

const page = fileURLToPath(new URL('../../web/dist', import.meta.url));
siteTests(() => createSite(createHandler(localStorage(root), adminKey), localAssets(page)));

test('an interrupted upload leaves no partial file', async () => {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(1024));
    },
    pull(controller) {
      controller.error(new Error('Interrupted'));
    },
  });
  const hash = '0'.repeat(64);
  await expect(localStorage(root).writeBlob(blobKey(hash), body, hash)).rejects.toThrow(
    'Interrupted',
  );
  expect(await readdir(join(root, 'blobs'))).toEqual([]);
});

test('a temporary file left by a crash does not block later writes', async () => {
  const key = linksKey('pk_00000000');
  await mkdir(dirname(join(root, key)), { recursive: true });
  await writeFile(join(root, `${key}.tmp`), 'half a fi');
  expect(await localStorage(root).writeJson(key, { ok: true }, null)).toBe(true);
  expect((await localStorage(root).readJson(key))?.value).toEqual({ ok: true });
});

test('one folder has one queue, however its path is written', async () => {
  // The temporary folder is on another drive than the checkout on some machines: then there is no relative path.
  const stores = [localStorage(root), localStorage(relative(process.cwd(), root))];
  for (let round = 0; round < 20; round++) {
    const key = linksKey(`pk_${String(round).padStart(8, '0')}`);
    const created = await Promise.all(stores.map((store) => store.writeJson(key, {}, null)));
    expect(created.sort()).toEqual([false, true]);
  }
});

test('a damaged manifest is replaced by the next upload', async () => {
  const key = manifestKey(manifest.packId);
  await mkdir(dirname(join(root, key)), { recursive: true });
  await writeFile(join(root, key), '{');
  const response = await createHandler(
    localStorage(root),
    'key',
  )(
    new Request(`https://example.com/api/v1/admin/packs/${manifest.packId}/manifest`, {
      method: 'PUT',
      headers: { Authorization: 'Bearer key' },
      body: JSON.stringify(manifest),
    }),
  );
  expect(response.status).toBe(204);
  expect((await localStorage(root).readJson(key))?.value).toEqual(manifest);
});
