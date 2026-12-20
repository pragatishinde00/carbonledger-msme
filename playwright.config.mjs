import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './tests/e2e', timeout: 120000, fullyParallel: false, workers: 1, retries: 0, reporter: [['list']],
  use: { baseURL: 'http://localhost:5199', acceptDownloads: true, trace: 'off' },
  webServer: { command: 'node tools/server.mjs 5199', url: 'http://localhost:5199/app/', reuseExistingServer: true, timeout: 30000 },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
