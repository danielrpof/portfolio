import { defineConfig, devices } from '@playwright/test';
import { siteConfig } from './src/lib/site-config.ts';

// This config runs only the weekly canary against the production site, and it
// sends one real email. A localhost base URL (CANARY_BASE_URL, for a local run)
// starts a local production build with the test sender instead, so nothing is
// sent.
const baseURL = process.env.CANARY_BASE_URL ?? siteConfig.siteUrl;
const local = baseURL.startsWith('http://localhost');

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.canary.ts',
  retries: 0,
  forbidOnly: true,
  timeout: 60_000,
  expect: { timeout: 20_000 },
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  ...(local && {
    webServer: {
      command: 'pnpm start',
      url: `${baseURL}/en`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { CONTACT_SENDER: 'test' },
    },
  }),
});
