// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const config = readFileSync('playwright.config.ts', 'utf8');

describe('the end-to-end web server', () => {
  it('is always started by Playwright, never reused', () => {
    // A reused server was not started with the test sender, so the contact
    // specs could send real email through it.
    expect(config).toMatch(/reuseExistingServer:\s*false/);
  });

  it('starts with the test sender switched on', () => {
    expect(config).toMatch(/env:\s*\{\s*CONTACT_SENDER:\s*'test'\s*\}/);
  });
});
