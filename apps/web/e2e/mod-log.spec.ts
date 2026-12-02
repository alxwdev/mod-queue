import type { Page } from '@playwright/test';
import { expect, expectNoA11yViolations, test } from './fixtures';

const LOG_NAME = 'Moderator actions, newest first';

/** The filters in the URL. A filter control writes it after a pause of 300 ms, the menu at once. */
async function expectFilters(page: Page, filters: Record<string, string>) {
  await expect.poll(() => Object.fromEntries(new URL(page.url()).searchParams)).toEqual(filters);
}

async function expectCount(page: Page, text: string) {
  await expect(page.getByRole('status').filter({ hasText: /actions?$/ })).toHaveText(text);
}

/** The day after today in the time zone of the browser, as a date input takes it. */
function tomorrow(page: Page) {
  return page.evaluate(() => {
    const day = new Date();
    day.setDate(day.getDate() + 1);
    return day.toLocaleDateString('en-CA');
  });
}

test.describe('mod log', { tag: ['@desktop', '@no-tablet', '@phone'] }, () => {
  test('filters, searches and loads more, in a table on desktop and in cards on phone', async ({
    page,
  }, { project }) => {
    // The counts are those of the e2e preset: 100 actions, 33 removals, 10 of them by mod_birch, and
    // 2 of these of the author Magnus8.
    const table = page.getByRole('table', { name: LOG_NAME, includeHidden: true });
    const cards = page.getByRole('list', { name: LOG_NAME, includeHidden: true });
    const isPhone = project.name === 'phone';
    const rows = isPhone ? cards.getByRole('listitem') : table.locator('tbody').getByRole('row');
    await page.goto('/log');

    await test.step(isPhone ? 'cards, no table' : 'a table, no cards', async () => {
      await expectCount(page, '100 actions');
      await expect(table).toHaveCount(1);
      await expect(cards).toHaveCount(1);
      await expect(isPhone ? cards : table).toBeVisible();
      await expect(isPhone ? table : cards).toBeHidden();
      await expect(rows).toHaveCount(50);
      await expectNoA11yViolations(page);
    });

    await test.step('Load more shows the other 50 actions', async () => {
      await page.getByRole('button', { name: 'Load 50 more · 50 left' }).click();
      await expect(rows).toHaveCount(100);
      await expect(page.getByText('All 100 actions are shown.')).toBeFocused();
      await expect(page.getByRole('button', { name: /^Load / })).toHaveCount(0);
    });

    await test.step('the action menu', async () => {
      await page.getByRole('button', { name: 'Action: All' }).click();
      await page.getByRole('menuitemcheckbox', { name: 'Removed' }).click();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Action: Removed' })).toBeVisible();
      await expectFilters(page, { types: 'REMOVE' });
      await expectCount(page, '33 actions');
      await expect(rows).toHaveCount(33);
      await expect(rows.filter({ hasNot: page.getByText('Removed', { exact: true }) })).toHaveCount(
        0,
      );
    });

    await test.step('the moderator select', async () => {
      await page.getByLabel('Moderator', { exact: true }).selectOption('mod_birch');
      await expectFilters(page, { types: 'REMOVE', mods: 'mod_birch' });
      await expectCount(page, '10 actions');
      await expect(rows).toHaveCount(10);
      await expect(
        rows.filter({ hasNot: page.getByText('mod_birch', { exact: true }) }),
      ).toHaveCount(0);
    });

    await test.step('the search', async () => {
      await page.getByRole('searchbox', { name: 'Search' }).fill('Magnus8');
      await expectFilters(page, { types: 'REMOVE', mods: 'mod_birch', q: 'Magnus8' });
      await expectCount(page, '2 actions');
      await expect(rows).toHaveCount(2);
      await expect(rows.filter({ has: page.getByText('Magnus8', { exact: true }) })).toHaveCount(2);
      // The reason tells the two removals apart.
      for (const reason of ['Off-topic', 'Self-promotion']) {
        await expect(rows.getByText(reason, { exact: true })).toBeVisible();
      }
    });

    await test.step('the From day, and Clear filters', async () => {
      const from = await tomorrow(page);
      await page.getByLabel('From').fill(from);
      await expectFilters(page, { types: 'REMOVE', mods: 'mod_birch', q: 'Magnus8', from });
      await expectCount(page, '0 actions');
      await expect(
        page.getByRole('heading', { name: 'No actions match the filters' }),
      ).toBeVisible();
      await expectNoA11yViolations(page);

      await page.getByRole('button', { name: 'Clear filters' }).click();
      await expectFilters(page, {});
      await expectCount(page, '100 actions');
      await expect(rows).toHaveCount(50);
      await expect(page.getByRole('button', { name: 'Action: All' })).toBeFocused();
      await expect(page.getByLabel('Moderator', { exact: true })).toHaveValue('');
      await expect(page.getByRole('searchbox', { name: 'Search' })).toHaveValue('');
      await expect(page.getByLabel('From')).toHaveValue('');
    });
  });
});
