import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

/** The values of the WCAG 1.4.12 text-spacing bookmarklet. */
const TEXT_SPACING = `
  *, *::before, *::after {
    line-height: 1.5 !important;
    letter-spacing: 0.12em !important;
    word-spacing: 0.16em !important;
  }
  p { margin-bottom: 2em !important; }
`;

/** The default font size of the browser at 125 %, which a moderator can set in its settings. */
const LARGER_TEXT = 'html { font-size: 20px; }';

async function openQueue(page: Page) {
  await page.goto('/queue');
  await expect(page.getByText('500 reports', { exact: true })).toBeVisible();
}

/** The rendered queue rows whose content reaches outside the row, or that overlap the next row. */
async function spillingRows(page: Page): Promise<string[]> {
  return page.getByRole('listbox', { name: 'Report queue' }).evaluate((list) => {
    const rows = [...list.querySelectorAll<HTMLElement>('[role="option"]')].sort(
      (a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top,
    );
    const spills: string[] = [];
    rows.forEach((row, index) => {
      const box = row.getBoundingClientRect();
      const position = row.getAttribute('aria-posinset');
      for (const part of row.querySelectorAll('*')) {
        const partBox = part.getBoundingClientRect();
        if (partBox.height > 0 && (partBox.top < box.top - 1 || partBox.bottom > box.bottom + 1)) {
          spills.push(`row ${position}: "${part.textContent?.slice(0, 20)}" is outside the row`);
          break;
        }
      }
      const next = rows[index + 1];
      if (next && next.getBoundingClientRect().top < box.bottom - 1) {
        spills.push(`row ${position} overlaps the next row`);
      }
    });
    return spills;
  });
}

async function rowHeights(page: Page): Promise<number[]> {
  const rows = page.getByRole('option');
  const heights = await rows.evaluateAll((elements) =>
    elements.map((element) => element.getBoundingClientRect().height),
  );
  return [...new Set(heights)];
}

/** The computed value of `property`, as forced colors paint it. */
function cssOf(locator: Locator, property: string): Promise<string> {
  return locator.evaluate(
    (element, name) => getComputedStyle(element).getPropertyValue(name),
    property,
  );
}

test.describe('accessibility audit', { tag: ['@desktop', '@no-tablet', '@no-phone'] }, () => {
  test('at 400 % zoom, Tab from the last control of a dialog or a sheet shows the first one', async ({
    page,
  }) => {
    await test.step('the reason form at 320 × 256 px (1280 × 1024 px at 400 %)', async () => {
      await page.setViewportSize({ width: 320, height: 256 });
      await page.goto('/reasons');
      await page.getByRole('button', { name: 'New reason' }).click();
      const dialog = page.getByRole('dialog', { name: 'New reason' });
      const title = dialog.getByRole('textbox', { name: 'Title' });
      await expect(title).toBeFocused();
      // Message template, Create reason, Close: the body scrolls down on the way.
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();

      await page.keyboard.press('Tab');

      await expect(title).toBeFocused();
      await expect(title).toBeInViewport();
    });

    await test.step('the menu at 384 × 216 px (1536 × 864 px at 400 %)', async () => {
      await page.setViewportSize({ width: 384, height: 216 });
      await page.goto('/queue');
      await page.getByRole('button', { name: 'Menu' }).click();
      const menu = page.getByRole('dialog', { name: 'Menu' });
      // The first link has the focus; then Mod log, Queue health, Removal reasons and Close.
      for (let press = 0; press < 4; press += 1) await page.keyboard.press('Tab');
      await expect(menu.getByRole('button', { name: 'Close' })).toBeFocused();

      await page.keyboard.press('Tab');

      const queueLink = menu.getByRole('link').first();
      await expect(queueLink).toBeFocused();
      await expect(queueLink).toBeInViewport({ ratio: 1 });
    });
  });

  test.describe('forced colors', () => {
    test.use({ forcedColors: 'active' });

    test('show the chosen radio, the switch, the button and dialog edges, and the current row', async ({
      page,
    }) => {
      await openQueue(page);
      const rows = page.getByRole('option');

      await test.step('the remove dialog', async () => {
        await rows.first().focus();
        await page.keyboard.press('r');
        const dialog = page.getByRole('dialog', { name: 'Remove 1 item' });
        const spam = dialog.getByRole('radio', { name: 'Spam' });
        await expect(spam).toBeFocused();
        await page.keyboard.press('Space');
        await expect(spam).toBeChecked();
        const dialogBackground = await cssOf(dialog, 'background-color');

        // The dot of the chosen radio and the thumb of the switch.
        expect(await cssOf(spam.locator('span'), 'background-color')).not.toBe(dialogBackground);
        const notify = dialog.getByRole('switch', { name: 'Send a message to the user' });
        expect(await cssOf(notify.locator('span'), 'background-color')).not.toBe(dialogBackground);
        await expect(notify).not.toHaveCSS('border-top-width', '0px');
        // A primary button and the dialog itself have an edge.
        await expect(dialog.getByRole('button', { name: 'Remove 1 item' })).not.toHaveCSS(
          'border-top-width',
          '0px',
        );
        await expect(dialog).not.toHaveCSS('border-top-width', '0px');
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
      });

      await test.step('the current row, while the focus is in the preview', async () => {
        // The first row stays the current one while the focus is on Approve of the preview.
        await expect(rows.first()).toBeFocused();
        const approve = page.getByRole('button', { name: 'Approve', exact: true }).last();
        await approve.focus();
        await expect(approve).toBeFocused();
        expect(await cssOf(rows.nth(0), 'border-left-color')).not.toBe(
          await cssOf(rows.nth(1), 'border-left-color'),
        );
      });

      await test.step('the item sheet on tablet', async () => {
        await page.setViewportSize({ width: 768, height: 1024 });
        // Afresh: on tablet, the ?item= of the desktop URL would open the sheet by itself.
        await openQueue(page);
        await rows.first().focus();
        await page.keyboard.press('Enter');
        const sheet = page.getByRole('dialog', { name: 'Report details' });
        await expect(sheet).toBeVisible();
        await expect(sheet).not.toHaveCSS('border-left-width', '0px');
      });
    });
  });

  test('with the text spacing of WCAG 1.4.12 and larger text, the queue rows keep their text', async ({
    page,
  }) => {
    // The row heights of design.md.
    for (const { width, rowHeight } of [
      { width: 1280, rowHeight: 72 },
      { width: 375, rowHeight: 88 },
    ]) {
      await test.step(`at ${width} px`, async () => {
        await page.setViewportSize({ width, height: 800 });
        await openQueue(page);
        expect(await rowHeights(page)).toEqual([rowHeight]);

        await page.addStyleTag({ content: TEXT_SPACING });
        await expect.poll(() => spillingRows(page)).toEqual([]);

        // The text no longer fits the design height: the rows grow.
        await page.addStyleTag({ content: LARGER_TEXT });
        await expect.poll(() => spillingRows(page)).toEqual([]);
        expect(Math.min(...(await rowHeights(page)))).toBeGreaterThan(rowHeight);
      });
    }
  });
});
