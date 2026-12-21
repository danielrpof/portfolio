import { defineConfig, devices } from '@playwright/test';
import { siteConfig } from './src/lib/site-config.ts';

// This config runs only the production audit against a live site. It starts no
// server: it reads pages and never submits a form, so it can send no email. An
// empty AUDIT_BASE_URL counts as unset. Files run one at a time and in order,
// because the deployed-commit check has to run after every scan.
const baseURL = process.env.AUDIT_BASE_URL || siteConfig.siteUrl;

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.audit.ts',
  retries: 0,
  forbidOnly: true,
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 20_000 },
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
