import type { Page } from '@playwright/test';
import { expect, expectNoA11yViolations, liveRegionText, test } from './fixtures';

async function openQueue(page: Page) {
  await page.goto('/queue');
  await expectCount(page, 500);
}

/** The size of the filtered queue in the toolbar; the e2e preset gives the same one each time. */
async function expectCount(page: Page, count: number) {
  await expect(page.getByText(`${count} reports`, { exact: true })).toBeVisible();
}

/** The filters and the sort in the URL. Without `item`, which follows the active item. */
async function expectUrl(page: Page, filters: Record<string, string>) {
  await expect
    .poll(() => {
      const { pathname, searchParams } = new URL(page.url());
      searchParams.delete('item');
      return { pathname, ...Object.fromEntries(searchParams) };
    })
    .toEqual({ pathname: '/queue', ...filters });
}

async function expectChips(page: Page, labels: string[]) {
  const chips = page.getByRole('list', { name: 'Active filters' }).getByRole('button');
  await expect(chips).toHaveText(labels);
}

/** Every row on screen is of `type` and from `community`. */
async function expectRows(page: Page, type: string, community: string) {
  const rows = page.getByRole('option');
  const matching = rows
    .filter({ has: page.getByText(type, { exact: true }) })
    .filter({ has: page.getByText(community, { exact: true }) });
  await expect(matching).not.toHaveCount(0);
  await expect(rows.filter({ hasNot: page.getByText(type, { exact: true }) })).toHaveCount(0);
  await expect(rows.filter({ hasNot: page.getByText(community, { exact: true }) })).toHaveCount(0);
}

/** Turns on options of a checkbox menu, which stays open, and closes it. */
async function checkOptions(page: Page, menu: string, options: string[]) {
  await page.getByRole('button', { name: menu, exact: true }).click();
  for (const option of options) {
    await page.getByRole('menuitemcheckbox', { name: option, exact: true }).click();
    await expect(page.getByRole('menuitemcheckbox', { name: option, exact: true })).toBeChecked();
  }
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
}

/** Picks an option of a radio menu, which closes it. */
async function pickOption(page: Page, menu: string, option: string) {
  await page.getByRole('button', { name: menu, exact: true }).click();
  await page.getByRole('menuitemradio', { name: option, exact: true }).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
}

test.describe('filters in the URL', { tag: ['@desktop', '@no-tablet', '@no-phone'] }, () => {
  test('the URL has the filters and the sort, and a reload keeps them', async ({ page }) => {
    await openQueue(page);
    await expectUrl(page, {});

    await checkOptions(page, 'Reason', ['Spam', 'Off-topic']);
    await expectUrl(page, { reasons: 'OFF_TOPIC,SPAM' });
    await expectCount(page, 253);
    await checkOptions(page, 'Type', ['Post']);
    await expectUrl(page, { reasons: 'OFF_TOPIC,SPAM', types: 'POST' });
    await expectCount(page, 157);
    await checkOptions(page, 'Community', ['Board Games']);
    await expectCount(page, 22);
    await pickOption(page, 'Sort: Oldest first', 'Newest first');

    async function expectFiltered() {
      await expectUrl(page, {
        reasons: 'OFF_TOPIC,SPAM',
        types: 'POST',
        communities: 'board-games',
        sort: 'NEWEST',
      });
      await expectChips(page, ['Off-topic', 'Spam', 'Post', 'Board Games']);
      await expect(
        page.getByRole('button', { name: 'Sort: Newest first', exact: true }),
      ).toBeVisible();
      await expectCount(page, 22);
      await expectRows(page, 'Post', 'Board Games');
    }
    await expectFiltered();
    await expectNoA11yViolations(page);

    await page.reload();
    await expectFiltered();
    await page.getByRole('button', { name: 'Reason', exact: true }).click();
    await expect(page.getByRole('menuitemcheckbox', { checked: true })).toHaveText([
      'Spam',
      'Off-topic',
    ]);
    await expectNoA11yViolations(page);
  });

  test('Back and Forward go through the filters', async ({ page }) => {
    await openQueue(page);
    await checkOptions(page, 'Reason', ['Spam']);
    await expectCount(page, 158);
    await checkOptions(page, 'Type', ['Comment']);
    await expectCount(page, 57);
    await pickOption(page, 'Age', 'Older than 24 hours');
    await expectUrl(page, { reasons: 'SPAM', types: 'COMMENT', age: 'OLDER_THAN_24_HOURS' });
    await expectChips(page, ['Spam', 'Comment', 'Older than 24 hours']);

    await page.goBack();
    await expectUrl(page, { reasons: 'SPAM', types: 'COMMENT' });
    await expectChips(page, ['Spam', 'Comment']);
    await expectCount(page, 57);
    await page.goBack();
    await expectUrl(page, { reasons: 'SPAM' });
    await expectChips(page, ['Spam']);
    await expectCount(page, 158);
    await page.goBack();
    await expectUrl(page, {});
    await expect(page.getByRole('list', { name: 'Active filters' })).toHaveCount(0);
    await expectCount(page, 500);

    await page.goForward();
    await expectUrl(page, { reasons: 'SPAM' });
    await expectChips(page, ['Spam']);
    await expectCount(page, 158);
    await page.goForward();
    await expectUrl(page, { reasons: 'SPAM', types: 'COMMENT' });
    await expectChips(page, ['Spam', 'Comment']);
    await expectCount(page, 57);
    await page.goForward();
    await expectUrl(page, { reasons: 'SPAM', types: 'COMMENT', age: 'OLDER_THAN_24_HOURS' });
    await expectChips(page, ['Spam', 'Comment', 'Older than 24 hours']);
    await expectNoA11yViolations(page);
  });

  test('Clear all turns every filter off and keeps the sort', async ({ page }) => {
    await page.goto(
      '/queue?reasons=SPAM&types=POST&communities=board-games&age=LAST_24_HOURS&sort=NEWEST',
    );
    await expectChips(page, ['Spam', 'Post', 'Board Games', 'Last 24 hours']);

    await page.getByRole('button', { name: 'Clear all' }).click();
    await expectUrl(page, { sort: 'NEWEST' });
    await expect(page.getByRole('list', { name: 'Active filters' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Clear all' })).toHaveCount(0);
    await expectCount(page, 500);
    await expect(page.getByRole('button', { name: 'Reason', exact: true })).toBeFocused();
    await expect.poll(() => liveRegionText(page)).toContain('Showing 500 reports');
    await expectNoA11yViolations(page);

    await page.goBack();
    await expectChips(page, ['Spam', 'Post', 'Board Games', 'Last 24 hours']);
  });
});
