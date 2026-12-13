import { expect, test } from '@playwright/test';
import { fillContact, sendButton, waitForHydration } from './contact-helpers';

// Run only by playwright.canary.config.ts, never by the normal suite. The
// message is unique to each run so the send cannot be answered from an earlier
// idempotent result, and a missing thank-you fails the job, which is the alert.
test('the production contact form sends a message', async ({ page }) => {
  await page.goto('/en');
  await waitForHydration(page);

  await fillContact(page, 'en', {
    name: 'Canary',
    email: 'canary@example.com',
    message: `Weekly canary ${new Date().toISOString()} run ${process.env.GITHUB_RUN_ID ?? 'local'}. Safe to delete.`,
  });
  await sendButton(page, 'en').click();

  await expect(page.locator('#contact-thanks')).toBeVisible();
  await expect(page.locator('#contact-failure')).toBeHidden();
  await expect(page.locator('#contact-rejected')).toBeHidden();
});
