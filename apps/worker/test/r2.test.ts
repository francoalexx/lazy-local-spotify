import { reset } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { blobKey } from '@lazylocal/contracts';
import { beforeEach, expect, test } from 'vitest';
import worker from '../src/index.ts';
import { r2Storage } from '../src/r2.ts';
import { routeTests } from './routes.ts';

beforeEach(() => reset());
routeTests(() => r2Storage(env.BUCKET), env.ADMIN_KEY);

test('the entry point uses the configured secret and bucket', async () => {
  const sha = '0'.repeat(64);
  await env.BUCKET.put(blobKey(sha), 'bytes');
  const request = new Request(`https://example.com/api/v1/admin/blobs/${sha}`, {
    method: 'HEAD',
    headers: { Authorization: `Bearer ${env.ADMIN_KEY}` },
  });
  expect((await worker.fetch(request, env)).status).toBe(200);
});

test('R2 rejects a mismatched SHA-256 before publishing the object', async () => {
  const sha256 = '0'.repeat(64);
  const key = blobKey(sha256);
  await expect(env.BUCKET.put(key, 'wrong bytes', { sha256 })).rejects.toThrow(/10037/);
  expect(await env.BUCKET.head(key)).toBeNull();
});
