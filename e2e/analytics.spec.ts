import { expect, test } from '@playwright/test';

// The local build has no deployment variables, so it renders no analytics at
// all: no script, no request to an intake, and no cookie.
const homePages = ['/en', '/es'];

for (const url of homePages) {
  test(`the local build of ${url} loads no analytics and sets no cookie`, async ({
    page,
    context,
  }) => {
    const requested: string[] = [];
    page.on('request', (request) => requested.push(request.url()));

    await page.goto(url);
    await page.waitForLoadState('networkidle');

    const analytics = requested.filter((requestUrl) => {
      const { pathname } = new URL(requestUrl);
      return (
        pathname.includes('/insights/') ||
        pathname.endsWith('/view') ||
        pathname.endsWith('/script.js')
      );
    });
    expect(analytics).toEqual([]);
    await expect(page.locator('script[src*="insights"]')).toHaveCount(0);
    expect(await context.cookies()).toEqual([]);
  });
}
