import { defineConfig, devices } from '@playwright/test';

// The tests run the built files in the engine closest to Safari, at iPhone size. There is no server: test/stub.ts
// answers every request, so two checkouts can run their tests at the same time.
export default defineConfig({
  testDir: 'test',
  outputDir: 'node_modules/.cache/playwright',
  fullyParallel: true,
  workers: 4,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { ...devices['iPhone 15'], baseURL: 'https://lazylocal.example' },
});
