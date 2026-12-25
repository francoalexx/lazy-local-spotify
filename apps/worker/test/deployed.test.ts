import manifest from '@lazylocal/contracts/fixtures/manifest.valid.json';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createTestHarness } from 'wrangler';
import { siteTests } from './site.ts';

// The Worker as `wrangler.jsonc` describes it, with a local bucket and the built page: what a deploy would run.
const adminKey = process.env.ADMIN_KEY;
if (!adminKey) throw new Error('Missing test configuration');
const server = createTestHarness({
  workers: [
    { configPath: new URL('../wrangler.jsonc', import.meta.url), secrets: { ADMIN_KEY: adminKey } },
  ],
});
beforeAll(() => server.listen(), 60_000);
afterAll(() => server.close());

siteTests(() => async (request) => {
  const { method, headers } = request;
  const response = await server.fetch(request.url, { method, headers: [...headers] });
  return new Response(await response.arrayBuffer(), response);
});

test('the API has its bucket and its secret', async () => {
  const url = `https://example.com/api/v1/admin/packs/${manifest.packId}/manifest`;
  const headers = { Authorization: `Bearer ${adminKey}` };
  expect((await server.fetch(url)).status).toBe(401);
  expect((await server.fetch(url, { headers })).status).toBe(404);
  const body = JSON.stringify(manifest);
  expect((await server.fetch(url, { method: 'PUT', headers, body })).status).toBe(204);
  expect(await (await server.fetch(url, { headers })).json()).toEqual(manifest);

  // The page for that pack is the page for one that is not there.
  const page = (packId: string) => server.fetch(`https://example.com/p/${packId}`);
  const [real, unknown] = await Promise.all([page(manifest.packId), page('pk_00000000')]);
  expect([real.status, [...real.headers].sort()]).toEqual([200, [...unknown.headers].sort()]);
  expect(await real.text()).toBe(await unknown.text());
});
