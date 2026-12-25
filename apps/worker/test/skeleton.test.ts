import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { packageName as contractsPackageName } from '@lazylocal/contracts';
import { expect, test } from 'vitest';
import worker, { packageName } from '../src/index.ts';

test('the skeleton loads in the Workers runtime and the workspace link to contracts resolves', async () => {
  expect(packageName).toBe('@lazylocal/worker');
  expect(contractsPackageName).toBe('@lazylocal/contracts');

  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request('https://example.com/'), env, ctx);
  await waitOnExecutionContext(ctx);
  expect(response.status).toBe(404);
});
