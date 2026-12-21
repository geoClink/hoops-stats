// Speed budgets (standard 2): one page at a time so CPU throttling isn't shared. Run with: npm run test:perf
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e/perf',
  workers: 1,
  timeout: 60_000,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:4403', ...devices['Pixel 7'], browserName: 'chromium' },
  webServer: {
    command: 'node local-server.js',
    env: { PORT: '4403', DB_DIR: 'data/e2e-perf' },
    url: 'http://127.0.0.1:4403',
    reuseExistingServer: false,
  },
});
