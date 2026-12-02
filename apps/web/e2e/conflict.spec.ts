import type { Page } from '@playwright/test';
import { expect, expectNoA11yViolations, test } from './fixtures';

const ROW_ID_PREFIX = 'queue-row-';

/** Opens the queue and returns the id of its first item, which is the active one. */
async function openQueue(page: Page) {
  await page.goto('/queue');
  await expect(page.getByText('500 reports', { exact: true })).toBeVisible();
  const row = page.getByRole('option').and(page.locator('[aria-posinset="1"]'));
  return row.evaluate((element, prefix) => element.id.slice(prefix.length), ROW_ID_PREFIX);
}

function rowOf(page: Page, id: string) {
  return page.locator(`#${ROW_ID_PREFIX}${id}`);
}

test.describe('conflict', { tag: ['@desktop', '@no-tablet', '@no-phone'] }, () => {
  test('approving an item that another moderator has handled says who handled it', async ({
    page,
    asModerator,
    pageAs,
  }) => {
    await asModerator('mod_aurora');
    const birchPage = await pageAs('mod_birch');
    const itemId = await openQueue(page);
    expect(await openQueue(birchPage)).toBe(itemId);

    await test.step('mod_birch approves the item', async () => {
      await birchPage.keyboard.press('a');
      // The toast shows when the server has answered.
      await expect(birchPage.getByText('Approved', { exact: true })).toBeVisible();
      await expect(rowOf(birchPage, itemId)).toHaveCount(0);
    });

    await test.step('mod_aurora approves it from the old list', async () => {
      await expect(rowOf(page, itemId)).toBeVisible();
      await page.keyboard.press('a');
      await expect(
        page.getByText('1 item was already handled by mod_birch.', { exact: true }),
      ).toBeVisible();
      await expect(page.getByText('Approved', { exact: true })).toHaveCount(0);
      await expect(rowOf(page, itemId)).toHaveCount(0);
      // The count of the server: the approval of mod_birch only.
      await expect(page.getByText('499 reports', { exact: true })).toBeVisible();
      await expectNoA11yViolations(page);
    });
  });
});
