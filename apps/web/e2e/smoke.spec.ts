import { expect, expectNoA11yViolations, test } from './fixtures';

test.describe('smoke', { tag: ['@desktop', '@tablet', '@phone'] }, () => {
  test('the queue page shows its heading and has no axe violations', async ({ page }) => {
    await page.goto('/queue');

    await expect(page.getByRole('heading', { level: 1, name: 'Queue', exact: true })).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test('the UI showcase shows the token values and has no axe violations', async ({ page }) => {
    await page.goto('/dev/ui');

    await expect(
      page.getByRole('heading', { level: 1, name: 'UI showcase', exact: true }),
    ).toBeVisible();
    // The values come from the browser after hydration; axe also checks the colour contrast of the
    // text pairs.
    await expect(page.getByText(/^#[0-9a-f]{6}$/i).first()).toBeVisible();
    await expectNoA11yViolations(page);
  });
});

test.describe('icon', { tag: ['@desktop', '@no-tablet', '@no-phone'] }, () => {
  // Without one, the browser asks for /favicon.ico, and its 404 is a console error.
  test('the page names an icon that loads as SVG', async ({ page, request }) => {
    await page.goto('/queue');

    const icon = page.locator('link[rel="icon"]');
    await expect(icon).toHaveAttribute('href', /.+/);
    const response = await request.get((await icon.getAttribute('href')) ?? '');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('image/svg+xml');
  });
});

test.describe('link preview', { tag: ['@desktop', '@no-tablet', '@no-phone'] }, () => {
  // Chats and social sites build the card of a shared link from these tags.
  test('the page has Open Graph and Twitter tags with an image that loads', async ({
    page,
    request,
  }) => {
    await page.goto('/queue');

    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /ModQueue/);
    await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute('content', /.+/);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
      'content',
      'summary_large_image',
    );
    const image = page.locator('meta[property="og:image"]');
    await expect(image).toHaveAttribute('content', /\/opengraph-image/);
    // The URL has the production host of metadataBase; the test server serves the same path.
    const url = new URL((await image.getAttribute('content')) ?? '');
    const response = await request.get(url.pathname + url.search);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('image/png');
  });
});
