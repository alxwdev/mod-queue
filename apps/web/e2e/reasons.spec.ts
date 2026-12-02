import type { Page } from '@playwright/test';
import { expect, expectNoA11yViolations, test } from './fixtures';

// The removal reasons of the e2e preset.
const SEEDED_REASON_COUNT = 8;

/**
 * Goes to the queue with the link of the navigation, so that the app does not load again, and opens
 * the remove dialog of the first item. Returns the dialog when the reasons of the server show.
 */
async function openRemoveDialog(page: Page, reasonCount: number) {
  await page.getByRole('link', { name: 'Queue, 500 pending' }).click();
  await expect(page.getByText('500 reports', { exact: true })).toBeVisible();
  // The dialog shows the reasons of the cache at once and loads them again. Without the wait, a
  // check could pass on the cache before the answer of the server. The response event comes with
  // the headers: Apollo reads the reasons when the body has arrived.
  const response = page.waitForResponse(
    (each) => each.request().postData()?.includes('"operationName":"RemovalReasons"') ?? false,
  );
  await page.keyboard.press('r');
  await (await response).finished();
  const dialog = page.getByRole('dialog', { name: 'Remove 1 item' });
  await expect(dialog.getByRole('radio')).toHaveCount(reasonCount);
  return dialog;
}

async function closeRemoveDialog(page: Page) {
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function openReasons(page: Page) {
  await page.getByRole('link', { name: 'Removal reasons' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Removal reasons' })).toBeVisible();
}

test.describe('removal reasons', { tag: ['@desktop', '@no-tablet', '@no-phone'] }, () => {
  test('a new reason shows in the remove dialog, an edit renames it there, and an archived one is gone', async ({
    page,
  }) => {
    const list = page.getByRole('list', { name: 'Removal reasons' });
    await page.goto('/reasons');
    await expect(list.getByRole('listitem')).toHaveCount(SEEDED_REASON_COUNT);

    await test.step('New reason creates it', async () => {
      await page.getByRole('button', { name: 'New reason' }).click();
      const dialog = page.getByRole('dialog', { name: 'New reason' });
      await dialog.getByRole('textbox', { name: 'Title' }).fill('Wrong flair');
      await dialog
        .getByRole('textbox', { name: 'Message template' })
        .fill('Hi {{username}}, please pick the flair that fits your post. Reason: {{reason}}.');
      await expectNoA11yViolations(page);
      await dialog.getByRole('button', { name: 'Create reason' }).click();
      await expect(page.getByText('Reason created', { exact: true })).toBeVisible();
      await expect(dialog).toHaveCount(0);
      await expect(list.getByRole('heading', { name: 'Wrong flair', exact: true })).toBeVisible();
      await expect(list.getByRole('listitem')).toHaveCount(SEEDED_REASON_COUNT + 1);
    });

    await test.step('the remove dialog has the new reason', async () => {
      const dialog = await openRemoveDialog(page, SEEDED_REASON_COUNT + 1);
      await expect(dialog.getByRole('radio', { name: 'Wrong flair', exact: true })).toBeVisible();
      await expectNoA11yViolations(page);
      await closeRemoveDialog(page);
    });

    await test.step('Edit renames it, also in the remove dialog', async () => {
      await openReasons(page);
      await list.getByRole('button', { name: 'Edit Wrong flair', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Edit reason' });
      const title = dialog.getByRole('textbox', { name: 'Title' });
      await expect(title).toHaveValue('Wrong flair');
      await title.fill('Missing flair');
      await dialog.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByText('Reason saved', { exact: true })).toBeVisible();
      await expect(dialog).toHaveCount(0);
      await expect(list.getByRole('heading', { name: 'Missing flair', exact: true })).toBeVisible();
      await expect(list.getByRole('heading', { name: 'Wrong flair', exact: true })).toHaveCount(0);

      const removeDialog = await openRemoveDialog(page, SEEDED_REASON_COUNT + 1);
      await expect(
        removeDialog.getByRole('radio', { name: 'Missing flair', exact: true }),
      ).toBeVisible();
      await expect(
        removeDialog.getByRole('radio', { name: 'Wrong flair', exact: true }),
      ).toHaveCount(0);
      await closeRemoveDialog(page);
    });

    await test.step('Archive takes it out of the list and the remove dialog', async () => {
      await openReasons(page);
      await list.getByRole('button', { name: 'Archive Missing flair', exact: true }).click();
      const dialog = page.getByRole('alertdialog', { name: 'Archive “Missing flair”?' });
      await expectNoA11yViolations(page);
      await dialog.getByRole('button', { name: 'Archive' }).click();
      await expect(page.getByText('Reason archived', { exact: true })).toBeVisible();
      await expect(dialog).toHaveCount(0);
      await expect(list.getByRole('heading', { name: 'Missing flair', exact: true })).toHaveCount(
        0,
      );
      await expect(list.getByRole('listitem')).toHaveCount(SEEDED_REASON_COUNT);

      const removeDialog = await openRemoveDialog(page, SEEDED_REASON_COUNT);
      await expect(
        removeDialog.getByRole('radio', { name: 'Missing flair', exact: true }),
      ).toHaveCount(0);
    });
  });
});
