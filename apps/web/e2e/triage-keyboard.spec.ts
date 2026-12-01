import type { Locator, Page } from '@playwright/test';
import { expect, expectNoA11yViolations, liveRegionText, test } from './fixtures';

// More than the tab stops between the list and the first link of the page.
const MAX_TABS = 30;
const ROW_ID_PREFIX = 'queue-row-';

/** One item of the queue; `text` is the title of a post or the body of a comment. */
type Item = { id: string; text: string; author: string };

/** Opens the queue and reads its first items. */
async function openQueue(page: Page) {
  await page.goto('/queue');
  await expect(page.getByText('500 reports', { exact: true })).toBeVisible();
  return Promise.all([
    readItem(page, 1),
    readItem(page, 2),
    readItem(page, 3),
    readItem(page, 4),
    readItem(page, 5),
    readItem(page, 6),
    readItem(page, 7),
  ]);
}

async function readItem(page: Page, position: number): Promise<Item> {
  const row = page.getByRole('option').and(page.locator(`[aria-posinset="${position}"]`));
  return row.evaluate((element, prefix) => {
    const [text, , author] = Array.from(element.querySelectorAll('p'), (p) => p.textContent);
    return {
      id: element.id.slice(prefix.length),
      text: text ?? '',
      author: author?.replace('· ', '') ?? '',
    };
  }, ROW_ID_PREFIX);
}

/** The row of an item. Not by role: an open dialog hides the list from the accessibility tree. */
function rowOf(page: Page, item: Item) {
  return page.locator(`#${ROW_ID_PREFIX}${item.id}`);
}

/** The size of the queue in the toolbar and in the name of its link, which the server counts. */
async function expectCount(page: Page, count: number) {
  await expect(page.getByText(`${count} reports`, { exact: true })).toBeVisible();
  await expect(page.getByText(`Queue, ${count} pending`, { exact: true })).toBeVisible();
}

/** `null`: the URL names no item. */
async function expectItemInUrl(page: Page, item: Item | null) {
  await expect(page).toHaveURL((url) => url.searchParams.get('item') === (item?.id ?? null));
}

/** A toast is announced for one second only: check it right after the key that shows it. */
async function expectSpoken(page: Page, text: string) {
  await expect.poll(() => liveRegionText(page), { intervals: [50] }).toContain(text);
}

/** The toast whose title is `title`. An open sheet hides the toasts from the accessibility tree. */
async function expectToast(page: Page, title: string, description: string) {
  const toast = page
    .getByRole('listitem', { includeHidden: true })
    .filter({ has: page.getByText(title, { exact: true }) })
    .filter({ hasText: description });
  await expect(toast).toBeVisible();
}

/** Presses Shift+Tab until `target` has the focus. */
async function tabBackTo(page: Page, target: Locator) {
  for (let presses = 0; presses < MAX_TABS; presses += 1) {
    await page.keyboard.press('Shift+Tab');
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  await expect(target).toBeFocused();
}

/** Radix selects a radio button a moment after the arrow key, and only while the key is down. */
async function arrowToRadio(page: Page, key: 'ArrowDown' | 'ArrowUp', radio: Locator) {
  await page.keyboard.down(key);
  await expect(radio).toBeChecked();
  await page.keyboard.up(key);
  await expect(radio).toBeFocused();
}

/** Checks the cells of a row of the mod log, for an action of the default moderator. */
async function expectLogged(
  row: Locator,
  { text, author }: Item,
  { action, reason = '', status = '' }: { action: string; reason?: string; status?: string },
) {
  const content = new RegExp(`^(Post|Comment)${escapeRegExp(text)}$`);
  await expect(row.getByRole('cell')).toHaveText([
    /now|ago/,
    'mod_aurora',
    action,
    content,
    author,
    reason,
    status,
  ]);
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

test.describe('keyboard triage', { tag: ['@desktop', '@tablet', '@no-phone'] }, () => {
  test('moves, approves, undoes, removes, bans, approves in bulk and finds the actions in the mod log', async ({
    page,
  }, { project }) => {
    // Ten axe checks: a slow computer can need more than 30 s.
    test.slow();
    const { keyboard } = page;
    const dialog = page.getByRole('dialog');
    const bulkBar = page.getByRole('group', { name: 'Bulk actions' });
    const [item1, item2, item3, item4, item5, item6, item7] = await openQueue(page);

    /** The item that the actions act on: its row has the focus, and on desktop the URL names it. */
    async function expectCurrent(item: Item) {
      await expect(rowOf(page, item)).toBeFocused();
      await expectItemInUrl(page, project.name === 'desktop' ? item : null);
    }

    await test.step('j and k move', async () => {
      await keyboard.press('j');
      await expectCurrent(item2);
      await keyboard.press('j');
      await expectCurrent(item3);
      await keyboard.press('k');
      await expectCurrent(item2);
      await keyboard.press('k');
      await expectCurrent(item1);
      await keyboard.press('j');
      await expectCurrent(item2);
      await expectNoA11yViolations(page);
    });

    await test.step('a approves', async () => {
      await keyboard.press('a');
      await expectSpoken(page, 'Approved Press Z to undo.');
      await expectToast(page, 'Approved', 'Press Z to undo.');
      await expect(rowOf(page, item2)).toHaveCount(0);
      await expectCurrent(item3);
      await expectCount(page, 499);
      await expectNoA11yViolations(page);
    });

    await test.step('z undoes', async () => {
      await keyboard.press('z');
      await expectSpoken(page, 'Undone 1 item is back in the queue.');
      await expectToast(page, 'Undone', '1 item is back in the queue.');
      await expectCurrent(item2);
      await expectCount(page, 500);
      await expectNoA11yViolations(page);
    });

    await test.step('r removes through the dialog', async () => {
      await keyboard.press('r');
      await expect(dialog).toHaveAccessibleName('Remove 1 item');
      await expect(dialog.getByRole('radio', { name: 'Spam', exact: true })).toBeFocused();
      await arrowToRadio(page, 'ArrowDown', dialog.getByRole('radio', { name: 'Off-topic' }));
      await keyboard.press('Tab');
      await expect(
        dialog.getByRole('switch', { name: 'Send a message to the user' }),
      ).toBeFocused();
      await keyboard.press('Tab');
      const message = dialog.getByRole('textbox', { name: 'Message' });
      await expect(message).toBeFocused();
      await expect(message).toHaveValue(/Reason: \{\{reason\}\}\.$/);
      await keyboard.press('Control+End');
      await keyboard.type(' Try {{community}} again, {{username}}!');
      const preview = dialog.getByRole('region', { name: 'Message preview' });
      await expect(preview).toContainText(`Hi ${item2.author}, please post this in a community`);
      await expect(preview).toContainText(`again, ${item2.author}!`);
      await expectNoA11yViolations(page);

      await keyboard.press('Control+Enter');
      await expectSpoken(page, 'Removed Press Z to undo.');
      await expectToast(page, 'Removed', 'Press Z to undo.');
      await expect(dialog).toHaveCount(0);
      await expect(rowOf(page, item2)).toHaveCount(0);
      await expectCurrent(item3);
      await expectCount(page, 499);
      await expectNoA11yViolations(page);
    });

    await test.step('b bans for good only after the confirmation', async () => {
      await keyboard.press('b');
      await expect(dialog).toHaveAccessibleName(`Ban ${item3.author}`);
      await expect(dialog.getByRole('radio', { name: 'Spam', exact: true })).toBeFocused();
      await keyboard.press('Space');
      await expect(dialog.getByRole('radio', { name: 'Spam', exact: true })).toBeChecked();
      await keyboard.press('Tab');
      await expect(dialog.getByRole('radio', { name: '1 day' })).toBeFocused();
      // The group goes from its first option to its last one.
      await arrowToRadio(page, 'ArrowUp', dialog.getByRole('radio', { name: 'Permanent' }));

      await keyboard.press('Control+Enter');
      const confirmation = dialog.getByRole('checkbox', {
        name: 'I understand this ban is permanent',
      });
      await expect(confirmation).toBeFocused();
      await expect(confirmation).toHaveAccessibleDescription('Confirm that the ban is permanent.');
      await expectCount(page, 499);
      await expectNoA11yViolations(page);

      await keyboard.press('Space');
      await expect(confirmation).toBeChecked();
      await keyboard.press('Control+Enter');
      await expectSpoken(page, `Banned ${item3.author} Press Z to undo.`);
      await expectToast(page, `Banned ${item3.author}`, 'Press Z to undo.');
      await expect(dialog).toHaveCount(0);
      await expect(rowOf(page, item3)).toHaveCount(0);
      await expectCurrent(item4);
      await expectCount(page, 498);
      await expectNoA11yViolations(page);
    });

    await test.step('x selects, and a approves the selection', async () => {
      await keyboard.press('x');
      await expect(rowOf(page, item4)).toHaveAttribute('aria-selected', 'true');
      await keyboard.press('j');
      await expectCurrent(item5);
      await keyboard.press('x');
      await keyboard.press('j');
      await expectCurrent(item6);
      await keyboard.press('x');
      await expectSpoken(page, '3 selected');
      await expect(bulkBar).toContainText('3 selected');
      await expect(rowOf(page, item5)).toHaveAttribute('aria-selected', 'true');
      await expect(rowOf(page, item6)).toHaveAttribute('aria-selected', 'true');
      await expectNoA11yViolations(page);

      await keyboard.press('a');
      await expectSpoken(page, 'Approved 3 items Press Z to undo.');
      await expectToast(page, 'Approved 3 items', 'Press Z to undo.');
      await expect(bulkBar).toHaveCount(0);
      for (const item of [item4, item5, item6]) await expect(rowOf(page, item)).toHaveCount(0);
      await expectCurrent(item7);
      await expectCount(page, 495);
      await expectNoA11yViolations(page);
    });

    await test.step('the mod log has the actions', async () => {
      await tabBackTo(page, page.getByRole('link', { name: 'Mod log' }));
      await keyboard.press('Enter');
      await expect(page).toHaveURL('/log');
      await expect(page.getByRole('heading', { level: 1, name: 'Mod log' })).toBeVisible();
      await expect(page.getByText('106 actions', { exact: true })).toBeVisible();

      const rows = page
        .getByRole('table', { name: 'Moderator actions, newest first' })
        .locator('tbody')
        .getByRole('row');
      // The actions of a batch have the same time, so their order is not the one of the queue.
      for (const item of [item4, item5, item6]) {
        const row = rows.filter({ hasText: item.text }).filter({ hasText: item.author });
        await expectLogged(row, item, { action: 'Approved' });
      }
      await expectLogged(rows.nth(3), item3, { action: 'Banned', reason: 'Spam' });
      await expectLogged(rows.nth(4), item2, { action: 'Removed', reason: 'Off-topic' });
      await expectLogged(rows.nth(5), item2, { action: 'Approved', status: 'Undone' });
      await expectNoA11yViolations(page);
    });
  });

  test('shows the help, and turned-off shortcuts do nothing', async ({ page }) => {
    const { keyboard } = page;
    const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
    const toggle = help.getByRole('switch', { name: 'Single-key shortcuts' });
    const [, item2, item3] = await openQueue(page);
    await keyboard.press('j');
    await expect(rowOf(page, item2)).toBeFocused();

    await test.step('? opens the help, and Esc goes back to the row', async () => {
      await keyboard.press('Shift+?');
      await expect(toggle).toBeFocused();
      await expect(toggle).toBeChecked();
      await expectNoA11yViolations(page);
      await keyboard.press('Escape');
      await expect(help).toHaveCount(0);
      await expect(rowOf(page, item2)).toBeFocused();
    });

    await test.step('a does nothing while the shortcuts are off', async () => {
      await keyboard.press('Shift+?');
      await expect(toggle).toBeFocused();
      await keyboard.press('Space');
      await expect(toggle).not.toBeChecked();
      await keyboard.press('Escape');
      await expect(help).toHaveCount(0);
      await expect(rowOf(page, item2)).toBeFocused();

      await keyboard.press('a');
      // The arrow keys of the list still work. An approval would have moved the focus already.
      await keyboard.press('ArrowDown');
      await expect(rowOf(page, item3)).toBeFocused();
      await expect(rowOf(page, item2)).toBeVisible();
      await expectCount(page, 500);
      await expectNoA11yViolations(page);
    });
  });
});

test.describe(
  'keyboard triage in the item sheet',
  { tag: ['@no-desktop', '@tablet', '@no-phone'] },
  () => {
    test('Enter opens the sheet, and the keys work inside it', async ({ page }) => {
      const { keyboard } = page;
      const sheet = page.getByRole('dialog', { name: 'Report details', includeHidden: true });
      const heading = sheet
        .getByRole('region', { name: 'Preview' })
        .getByRole('heading', { level: 2 });
      const [, item2, item3] = await openQueue(page);
      await keyboard.press('j');
      await expect(rowOf(page, item2)).toBeFocused();

      /** The sheet shows `item`, and its heading has the focus. */
      async function expectShown(item: Item) {
        await expectItemInUrl(page, item);
        await expect(sheet.getByRole('region', { name: 'Preview' })).toContainText(item.text);
        await expect(heading).toBeFocused();
      }

      await test.step('Enter opens the item, j and k move, Esc goes back to the row', async () => {
        await keyboard.press('Enter');
        await expectShown(item2);
        await expectNoA11yViolations(page);
        await keyboard.press('j');
        await expectShown(item3);
        await keyboard.press('k');
        await expectShown(item2);
        await keyboard.press('Escape');
        await expect(sheet).toHaveCount(0);
        await expect(rowOf(page, item2)).toBeFocused();
        await expectItemInUrl(page, null);
      });

      await test.step('a approves and z undoes', async () => {
        await keyboard.press('Enter');
        await expectShown(item2);
        await keyboard.press('a');
        await expectSpoken(page, 'Approved Press Z to undo.');
        await expectToast(page, 'Approved', 'Press Z to undo.');
        await expectShown(item3);
        await expectCount(page, 499);
        await expectNoA11yViolations(page);
        await keyboard.press('z');
        await expectSpoken(page, 'Undone 1 item is back in the queue.');
        await expectShown(item2);
        await expectCount(page, 500);
      });

      await test.step('r removes, and Esc in the ban dialog goes back to the sheet', async () => {
        await keyboard.press('r');
        const removeDialog = page.getByRole('dialog', { name: 'Remove 1 item' });
        const spam = removeDialog.getByRole('radio', { name: 'Spam', exact: true });
        await expect(spam).toBeFocused();
        await keyboard.press('Space');
        await expect(spam).toBeChecked();
        await keyboard.press('Control+Enter');
        await expectSpoken(page, 'Removed Press Z to undo.');
        await expectToast(page, 'Removed', 'Press Z to undo.');
        await expect(removeDialog).toHaveCount(0);
        await expectShown(item3);
        await expectCount(page, 499);

        await keyboard.press('b');
        const banDialog = page.getByRole('dialog', { name: /^Ban / });
        await expect(banDialog.getByRole('radio', { name: 'Spam', exact: true })).toBeFocused();
        await keyboard.press('Escape');
        await expect(banDialog).toHaveCount(0);
        await expectShown(item3);
        await expectNoA11yViolations(page);
      });
    });
  },
);
