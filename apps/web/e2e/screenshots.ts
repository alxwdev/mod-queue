import path from 'node:path';
import { devices, expect, type Locator, type Page, test } from '@playwright/test';

// The README images. Run `pnpm build`, then `pnpm screenshots` (playwright.screenshots.config.ts).
// Each image starts from the fresh `e2e` preset, so the same build gives the same items, counts and
// layout. The ages ("3 h ago") and the hourly chart follow the hour of the run: the seed spreads the
// report times over the day from the time of the reset.

const IMAGES = path.join(__dirname, '..', '..', '..', 'docs', 'images');

const DESKTOP = { viewport: { width: 1280, height: 800 } };
// The two small layouts at twice the density, because the README shows them small.
const TABLET = { viewport: { width: 768, height: 1024 }, deviceScaleFactor: 2, hasTouch: true };
const PHONE = {
  userAgent: devices['Pixel 7'].userAgent,
  viewport: { width: 412, height: 915 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};

test.beforeEach(async ({ page, request }) => {
  await expect(await request.post('/api/test/reset')).toBeOK();
  // Sheets and dialogs then show at once, without their slide or fade.
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

/** Opens the queue and returns the text of the item at `position` (a post title or a comment). */
async function openQueue(page: Page, position: number): Promise<string> {
  await page.goto('/queue');
  await expect(page.getByText('500 reports', { exact: true })).toBeVisible();
  const row = page.getByRole('option').and(page.locator(`[aria-posinset="${position}"]`));
  return (await row.locator('p').first().textContent()) ?? '';
}

/** Waits until `preview` shows the item whose text is `text`, with its reports and author. */
async function expectPreviewOf(preview: Locator, text: string) {
  await expect(preview).toContainText(text);
  await expect(preview.getByText('Loading the report')).toHaveCount(0);
}

async function save(page: Page, name: string) {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.screenshot({
    path: path.join(IMAGES, `${name}.png`),
    animations: 'disabled',
    caret: 'hide',
  });
}

test.describe('desktop', () => {
  test.use(DESKTOP);

  test('queue with the preview', async ({ page }) => {
    const second = await openQueue(page, 2);
    // `j` makes the second item active and shows the focus ring of the keyboard on its row.
    await page.keyboard.press('j');
    await expectPreviewOf(page.getByRole('region', { name: 'Preview' }), second);
    await save(page, 'queue-desktop');
  });

  test('remove dialog', async ({ page }) => {
    const first = await openQueue(page, 1);
    await expectPreviewOf(page.getByRole('region', { name: 'Preview' }), first);
    const reasons = page.waitForResponse(
      (response) =>
        response.request().postData()?.includes('"operationName":"RemovalReasons"') ?? false,
    );
    await page.keyboard.press('r');
    // Apollo shows the reasons when the body of the response has arrived.
    await (await reasons).finished();
    const dialog = page.getByRole('dialog', { name: 'Remove 1 item' });
    await dialog.getByRole('radio', { name: 'Spam', exact: true }).check();
    await save(page, 'remove-dialog');
  });

  test('mod log', async ({ page }) => {
    await page.goto('/log');
    await expect(page.getByRole('button', { name: 'Load 50 more · 50 left' })).toBeVisible();
    await save(page, 'mod-log');
  });

  test('queue health', async ({ page }) => {
    await page.goto('/health');
    for (const [title, chartRole] of [
      ['Reports per hour, last 48 hours', 'application'],
      ['Median time to action, last 14 days', 'application'],
      ['Top report reasons, last 14 days', 'img'],
    ] as const) {
      await expect(page.getByRole('figure', { name: title }).getByRole(chartRole)).toBeVisible();
    }
    // All three charts in one image. `main` scrolls by itself, so a full-page screenshot would cut
    // it: the window gets the height of its content instead.
    const height = await page
      .locator('main')
      .evaluate((main) => main.getBoundingClientRect().top + main.scrollHeight);
    await page.setViewportSize({ width: DESKTOP.viewport.width, height: Math.ceil(height) });
    await save(page, 'queue-health');
  });
});

test.describe('tablet', () => {
  test.use(TABLET);

  test('item sheet', async ({ page }) => {
    const first = await openQueue(page, 1);
    await page.getByRole('option').first().tap();
    const sheet = page.getByRole('dialog', { name: 'Report details' });
    await expectPreviewOf(sheet.getByRole('region', { name: 'Preview' }), first);
    await save(page, 'tablet-item-sheet');
  });
});

test.describe('phone', () => {
  test.use(PHONE);

  test('item view', async ({ page }) => {
    const first = await openQueue(page, 1);
    await page.getByRole('option').first().tap();
    const sheet = page.getByRole('dialog', { name: 'Report details' });
    await expectPreviewOf(sheet.getByRole('region', { name: 'Preview' }), first);
    await expect(sheet.getByRole('button', { name: 'Approve' })).toBeEnabled();
    await save(page, 'phone-item');
  });
});
