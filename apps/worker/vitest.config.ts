import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

const bindings = { ADMIN_KEY: 'test-only-admin-key' };

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'node',
          include: ['test/local.test.ts', 'test/deployed.test.ts'],
          env: bindings,
        },
      },
      {
        plugins: [
          cloudflareTest({
            wrangler: { configPath: './wrangler.jsonc' },
            miniflare: { bindings },
          }),
        ],
        test: { name: 'workerd', include: ['test/r2.test.ts'] },
      },
    ],
  },
});
