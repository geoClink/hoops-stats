// Browser tests (e2e/). Run with: npm run test:browser (or test:a11y for accessibility only).
// Starts the local server on its own port and a throwaway database in data/e2e (git-ignored).
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  testIgnore: 'perf/**', // speed budgets run alone: npm run test:perf
  workers: 2,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:4402', ...devices['Desktop Chrome'] },
  webServer: {
    command: 'node local-server.js',
    env: { PORT: '4402', DB_DIR: 'data/e2e' },
    url: 'http://127.0.0.1:4402',
    reuseExistingServer: !process.env.CI,
  },
});
