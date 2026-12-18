import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    // Set both PW_WS_ENDPOINT and PW_BASE_URL to drive a browser in the Linux
    // Playwright image, where text renders about 5% wider than on Windows, as
    // it does in CI. The web server still runs on this machine.
    baseURL: process.env.PW_BASE_URL ?? 'http://localhost:3000',
    connectOptions: process.env.PW_WS_ENDPOINT
      ? { wsEndpoint: process.env.PW_WS_ENDPOINT }
      : undefined,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // Production server; the build runs earlier (`pnpm build` locally, the build job in CI).
    command: 'pnpm start',
    url: 'http://localhost:3000/en',
    // Never reuse a running server: the test sender runs only where it is
    // switched on, and Playwright can set that only on a server it starts. A
    // server that was already running could hold real email keys and send real
    // mail from the contact specs. If port 3000 is taken, the run stops with an
    // error; stop the other server first.
    reuseExistingServer: false,
    timeout: 60_000,
    // The e2e suites use the test sender, which runs only when switched on.
    env: { CONTACT_SENDER: 'test' },
  },
});
