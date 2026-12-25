import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { blobKey } from '@lazylocal/contracts';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { localStorage } from '../src/local.ts';
import { routeTests } from './routes.ts';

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
