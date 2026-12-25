import { reset } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { blobKey, linksKey } from '@lazylocal/contracts';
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

test("R2's write limit for one key means retry, and other faults are thrown", async () => {
  const failing = (message: string) =>
    r2Storage({ put: () => Promise.reject(new Error(message)) } as unknown as R2Bucket);
  const key = linksKey('pk_00000000');
  expect(await failing('put: Too many requests (10058)').writeJson(key, {}, null)).toBe(false);
  await expect(failing('put: Internal error (10001)').writeJson(key, {}, null)).rejects.toThrow(
    '10001',
  );
});
