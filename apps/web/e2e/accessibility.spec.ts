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

/** How far the shown text of a `Select` runs into its chevron, in px: 0 or less when it fits. */
function textOverrun(select: Locator): Promise<number> {
  return select.evaluate((element) => {
    if (!(element instanceof HTMLSelectElement)) throw new Error('Not a select.');
    const style = getComputedStyle(element);
    // A select gives no width of its text: a span with the same font measures it.
    const probe = document.createElement('span');
    probe.textContent = element.selectedOptions[0]?.textContent ?? '';
    probe.style.cssText = `position: absolute; white-space: pre; font: ${style.font}; letter-spacing: ${style.letterSpacing}; word-spacing: ${style.wordSpacing}`;
    document.body.append(probe);
    const textWidth = probe.getBoundingClientRect().width;
    probe.remove();
    const chevron = element.parentElement?.querySelector('svg');
    if (!chevron) throw new Error('No chevron.');
    const textStart =
      element.getBoundingClientRect().left +
      parseFloat(style.borderLeftWidth) +
      parseFloat(style.paddingLeft);
    return textStart + textWidth - chevron.getBoundingClientRect().left;
  });
}

/** The pixels of a screenshot area that have the colour of the app's focus ring. */
async function focusColouredPixels(
  page: Page,
  clip: { x: number; y: number; width: number; height: number },
): Promise<number> {
  const png = await page.screenshot({ clip });
  // Node has no PNG decoder here; the browser has one.
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No 2D canvas.');
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    const probe = document.createElement('div');
    probe.style.color = 'var(--focus)';
    document.body.append(probe);
    const focus = getComputedStyle(probe).color.match(/\d+/g)?.map(Number) ?? [];
    probe.remove();
    let count = 0;
    for (let index = 0; index < data.length; index += 4) {
      if (focus.every((value, channel) => Math.abs((data[index + channel] ?? 0) - value) < 40)) {
        count += 1;
      }
    }
    return count;
  }, png.toString('base64'));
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

  test('with the text spacing of WCAG 1.4.12, the Moderator filter shows its whole text (B4)', async ({
    page,
  }) => {
    for (const width of [1280, 375]) {
      await test.step(`at ${width} px`, async () => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/log');
        const moderator = page.getByLabel('Moderator', { exact: true });
        await page.addStyleTag({ content: TEXT_SPACING });

        await expect(moderator).toHaveValue('');
        expect(await textOverrun(moderator)).toBeLessThanOrEqual(0);
        // The longest username of the demo data.
        await moderator.selectOption('mod_aurora');
        expect(await textOverrun(moderator)).toBeLessThanOrEqual(0);
      });
    }
  });

  test('the date picker button of From has the focus ring of the app (B5)', async ({ page }) => {
    await page.goto('/log');
    const from = page.getByLabel('From');
    // The picker button is at the right end of the field. The area leaves out the border of the
    // field and the day, month and year, which show their focus in other ways.
    const box = await from.boundingBox();
    if (!box) throw new Error('From is not on screen.');
    const pickerArea = {
      x: box.x + box.width - 36,
      y: box.y + 2,
      width: 34,
      height: box.height - 4,
    };
    // focus() goes to the first of the three date parts; two Tabs go to the last one.
    await from.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    expect(await focusColouredPixels(page, pickerArea)).toBe(0);

    await page.keyboard.press('Tab');

    await expect(from).toBeFocused();
    expect(await focusColouredPixels(page, pickerArea)).toBeGreaterThan(50);
  });
});
