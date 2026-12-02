import type { Page } from '@playwright/test';
import { expect, expectNoA11yViolations, test } from './fixtures';

const ROW_ID_PREFIX = 'queue-row-';

/** One item of the queue; `text` is the title of a post or the body of a comment. */
type Item = { id: string; text: string };

/** Opens the queue and reads its first items. */
async function openQueue(page: Page) {
  await page.goto('/queue');
  await expect(page.getByText('500 reports', { exact: true })).toBeVisible();
  return Promise.all([readItem(page, 1), readItem(page, 2), readItem(page, 3)]);
}

async function readItem(page: Page, position: number): Promise<Item> {
  const row = page.getByRole('option').and(page.locator(`[aria-posinset="${position}"]`));
  return row.evaluate(
    (element, prefix) => ({
      id: element.id.slice(prefix.length),
      text: element.querySelector('p')?.textContent ?? '',
    }),
    ROW_ID_PREFIX,
  );
}

/** The row of an item. Not by role: the open sheet hides the list from the accessibility tree. */
function rowOf(page: Page, item: Item) {
  return page.locator(`#${ROW_ID_PREFIX}${item.id}`);
}

/** The size of the queue in the toolbar and in the name of its link, which the server counts. */
async function expectCount(page: Page, count: number) {
  await expect(page.getByText(`${count} reports`, { exact: true })).toBeVisible();
  await expect(page.getByText(`Queue, ${count} pending`, { exact: true })).toBeVisible();
}

/** The toast whose title is `title`. An open sheet hides the toasts from the accessibility tree. */
async function expectToast(page: Page, title: string) {
  const toast = page
    .getByRole('listitem', { includeHidden: true })
    .filter({ has: page.getByText(title, { exact: true }) });
  await expect(toast).toBeVisible();
}

test.describe('item sheet on tablet', { tag: ['@no-desktop', '@tablet', '@no-phone'] }, () => {
  test('a tap opens the item in a slide-over, its buttons act on it, and Esc goes back to the row', async ({
    page,
  }) => {
    // includeHidden: the moderation dialog hides the sheet from the accessibility tree.
    const sheet = page.getByRole('dialog', { name: 'Report details', includeHidden: true });
    const [item1, item2, item3] = await openQueue(page);

    /** The sheet shows `item`, and the URL names it. */
    async function expectShown(item: Item) {
      await expect(page).toHaveURL((url) => url.searchParams.get('item') === item.id);
      await expect(sheet.getByRole('region', { name: 'Preview' })).toContainText(item.text);
    }

    await test.step('a tap opens the item in a panel at the right edge', async () => {
      await rowOf(page, item1).tap();
      await expectShown(item1);
      const viewport = page.viewportSize();
      // Polled: the sheet slides in.
      await expect
        .poll(async () => {
          const box = await sheet.boundingBox();
          return box && { right: box.x + box.width, top: box.y, height: box.height };
        })
        .toEqual({ right: viewport?.width, top: 0, height: viewport?.height });
      // The list stays in view on the left, behind the scrim.
      const box = await sheet.boundingBox();
      expect(box?.x).toBeGreaterThan(0);
      await expectNoA11yViolations(page);
    });

    await test.step('Esc closes the sheet, and the focus goes back to the row', async () => {
      await page.keyboard.press('Escape');
      await expect(sheet).toHaveCount(0);
      await expect(rowOf(page, item1)).toBeFocused();
      await expect(page).toHaveURL((url) => !url.searchParams.has('item'));
    });

    await test.step('Approve acts on the item, and the sheet shows the next one', async () => {
      await rowOf(page, item1).tap();
      await expectShown(item1);
      await sheet.getByRole('button', { name: 'Approve' }).tap();
      await expectToast(page, 'Approved');
      await expectShown(item2);
      await expectCount(page, 499);
    });

    await test.step('Remove… opens the dialog, and the sheet shows the next item', async () => {
      await sheet.getByRole('button', { name: 'Remove…' }).tap();
      const dialog = page.getByRole('dialog', { name: 'Remove 1 item' });
      const spam = dialog.getByRole('radio', { name: 'Spam', exact: true });
      await spam.tap();
      await expect(spam).toBeChecked();
      await dialog.getByRole('button', { name: 'Remove 1 item' }).tap();
      await expectToast(page, 'Removed');
      await expect(dialog).toHaveCount(0);
      await expectShown(item3);
      await expectCount(page, 498);
      await expectNoA11yViolations(page);
    });
  });
});
