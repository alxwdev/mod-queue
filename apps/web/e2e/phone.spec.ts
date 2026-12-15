import type { Locator, Page } from '@playwright/test';
import { expect, expectNoA11yViolations, test } from './fixtures';

const ROW_ID_PREFIX = 'queue-row-';
const NARROWEST_WIDTH_PX = 320;
const MIN_TARGET_PX = 24;
const MIN_BOTTOM_BAR_TARGET_PX = 44;
const CONTROLS =
  'a[href], button, input, select, textarea, summary, [role="option"], [role^="menuitem"], [tabindex="0"]';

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

/**
 * The toast whose title is `title`, with `description` in its text when given. An open sheet hides
 * the toasts from the accessibility tree.
 */
async function expectToast(page: Page, title: string, description?: string) {
  let toast = page
    .getByRole('listitem', { includeHidden: true })
    .filter({ has: page.getByText(title, { exact: true }) });
  if (description !== undefined) toast = toast.filter({ hasText: description });
  await expect(toast).toBeVisible();
}

/** Polled: a sheet slides in. */
async function expectFullScreen(page: Page, locator: Locator) {
  await expect.poll(() => locator.boundingBox()).toEqual({ x: 0, y: 0, ...page.viewportSize() });
}

/**
 * Lists the controls on screen whose touch target is smaller than 24 × 24 px. The target is where a
 * tap reaches the control: its box, a larger hit area around it, or its label.
 */
async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(
    async ({ selector, minSize }) => {
      // A sheet that slides in moves its controls. A spinner turns without an end.
      const endingAnimations = document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity);
      await Promise.allSettled(endingAnimations.map((animation) => animation.finished));
      // The corners and the middles of the sides of a minimum target around the centre.
      const reach = minSize / 2 - 0.5;
      const offsets = [-reach, 0, reach].flatMap((dx) =>
        [-reach, 0, reach].filter((dy) => dx !== 0 || dy !== 0).map((dy) => [dx, dy] as const),
      );
      const small: string[] = [];
      for (const control of document.querySelectorAll<HTMLElement>(selector)) {
        // Not on screen: hidden by CSS or by an open dialog, or visually hidden until it has the
        // focus (the skip link).
        if (
          !control.checkVisibility({ visibilityProperty: true }) ||
          control.closest('[aria-hidden="true"], [inert]') ||
          getComputedStyle(control).clipPath === 'inset(50%)'
        ) {
          continue;
        }
        const box = control.getBoundingClientRect();
        if (box.width >= minSize && box.height >= minSize) continue;
        // A point outside the viewport hits nothing.
        control.scrollIntoView({ block: 'center', inline: 'center' });
        const { left, top, width, height } = control.getBoundingClientRect();
        const isReached = offsets.every(([dx, dy]) => {
          const hit = document.elementFromPoint(left + width / 2 + dx, top + height / 2 + dy);
          return (
            hit !== null && (control.contains(hit) || hit.closest('label')?.control === control)
          );
        });
        if (isReached) continue;
        const label =
          control.id && document.querySelector(`label[for="${CSS.escape(control.id)}"]`);
        const name = control.getAttribute('aria-label') ?? (label || control).textContent;
        small.push(
          `${control.getAttribute('role') ?? control.localName} "${name}" ${width}×${height}`,
        );
      }
      return small;
    },
    { selector: CONTROLS, minSize: MIN_TARGET_PX },
  );
}

/**
 * Lists what scrolls sideways: the page, or a scroll container in it, such as `main`. A region
 * with a data table may scroll.
 */
async function sidewaysScrollers(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const scrollers: string[] = [];
    const { scrollWidth } = document.documentElement;
    if (scrollWidth > window.innerWidth) {
      scrollers.push(`page ${scrollWidth} > ${window.innerWidth}`);
    }
    for (const element of document.body.querySelectorAll<HTMLElement>('*')) {
      const { overflowX } = getComputedStyle(element);
      if (overflowX !== 'auto' && overflowX !== 'scroll') continue;
      if (element.matches('[role="region"]') && element.querySelector('table')) continue;
      if (element.scrollWidth > element.clientWidth) {
        const name = element.id || element.getAttribute('aria-label') || element.className;
        scrollers.push(
          `${element.localName} "${name}" ${element.scrollWidth} > ${element.clientWidth}`,
        );
      }
    }
    return scrollers;
  });
}

/** The four screens, each with what shows that it has loaded. */
const SCREENS = [
  {
    path: '/queue',
    loaded: (page: Page) => page.getByText('500 reports', { exact: true }),
  },
  {
    path: '/log',
    loaded: (page: Page) => page.getByText('100 actions', { exact: true }),
  },
  {
    path: '/health',
    // The charts are lazy chunks.
    loaded: (page: Page) => page.locator('figure svg.recharts-surface').nth(2),
  },
  {
    path: '/reasons',
    loaded: (page: Page) => page.getByRole('list', { name: 'Removal reasons' }),
  },
];

test.describe('phone', { tag: ['@no-desktop', '@no-tablet', '@phone'] }, () => {
  test('a tap opens the item on the whole screen, its bottom bar acts on it, and Back goes back to the list', async ({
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

    await test.step('a tap opens the item on the whole screen, with 44 px buttons', async () => {
      await rowOf(page, item1).tap();
      await expectShown(item1);
      await expectFullScreen(page, sheet);
      for (const name of ['Approve', 'Remove…', 'Ban…']) {
        const button = sheet.getByRole('button', { name });
        await expect(button).toBeInViewport();
        const box = await button.boundingBox();
        expect(box?.width, name).toBeGreaterThanOrEqual(MIN_BOTTOM_BAR_TARGET_PX);
        expect(box?.height, name).toBeGreaterThanOrEqual(MIN_BOTTOM_BAR_TARGET_PX);
      }
      await expectNoA11yViolations(page);
    });

    await test.step('Approve shows the next item', async () => {
      await sheet.getByRole('button', { name: 'Approve' }).tap();
      // A phone has no Z key (B8).
      await expectToast(page, 'Approved', 'Select Undo to revert.');
      await expectShown(item2);
      await expect(page.getByText('499 reports', { exact: true })).toBeVisible();
    });

    await test.step('Remove… opens a full-screen dialog, then the next item shows', async () => {
      await sheet.getByRole('button', { name: 'Remove…' }).tap();
      const dialog = page.getByRole('dialog', { name: 'Remove 1 item' });
      const spam = dialog.getByRole('radio', { name: 'Spam', exact: true });
      await expect(spam).toBeVisible();
      await expectFullScreen(page, dialog);
      await expectNoA11yViolations(page);
      await spam.tap();
      await expect(spam).toBeChecked();
      await dialog.getByRole('button', { name: 'Remove 1 item' }).tap();
      await expectToast(page, 'Removed');
      await expect(dialog).toHaveCount(0);
      await expectShown(item3);
      await expect(page.getByText('498 reports', { exact: true })).toBeVisible();
    });

    await test.step('Back goes back to the list without the handled items', async () => {
      await page.goBack();
      await expect(sheet).toHaveCount(0);
      await expect(page).toHaveURL((url) => !url.searchParams.has('item'));
      await expect(rowOf(page, item1)).toHaveCount(0);
      await expect(rowOf(page, item2)).toHaveCount(0);
      await expect(rowOf(page, item3)).toBeVisible();
      await expectNoA11yViolations(page);
    });
  });

  test('at 320 px the four screens do not scroll sideways, and their targets are 24 × 24 px', async ({
    page,
  }) => {
    test.slow();
    const height = page.viewportSize()?.height ?? 0;
    await page.setViewportSize({ width: NARROWEST_WIDTH_PX, height });

    for (const { path, loaded } of SCREENS) {
      await test.step(path, async () => {
        await page.goto(path);
        await expect(loaded(page)).toBeVisible();
        // Open, the tables of the charts must fit too.
        for (const summary of await page.getByText('Show data table').all()) await summary.tap();
        // A phone browser zooms out to show a page that is too wide: then innerWidth grows with it.
        expect(await page.evaluate(() => window.innerWidth)).toBe(NARROWEST_WIDTH_PX);
        expect(await sidewaysScrollers(page)).toEqual([]);
        expect(await smallTargets(page)).toEqual([]);
        await expectNoA11yViolations(page);
      });
    }
  });

  test('the controls of the sheets and dialogs have 24 × 24 px targets', async ({ page }) => {
    await openQueue(page);

    await test.step('the menu', async () => {
      await page.getByRole('button', { name: 'Menu' }).tap();
      await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible();
      expect(await smallTargets(page)).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });

    await test.step('the filters', async () => {
      await page.getByRole('button', { name: 'Filters' }).tap();
      const filters = page.getByRole('dialog', { name: 'Filters' });
      await expect(filters.getByRole('checkbox', { name: 'Board Games' })).toBeVisible();
      expect(await smallTargets(page)).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });

    await test.step('the item and the remove dialog', async () => {
      await page.getByRole('option').first().tap();
      const sheet = page.getByRole('dialog', { name: 'Report details' });
      await expect(sheet.getByRole('button', { name: 'Remove…' })).toBeEnabled();
      expect(await smallTargets(page)).toEqual([]);
      await sheet.getByRole('button', { name: 'Remove…' }).tap();
      const dialog = page.getByRole('dialog', { name: 'Remove 1 item' });
      await expect(dialog.getByRole('radio', { name: 'Spam', exact: true })).toBeVisible();
      expect(await smallTargets(page)).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
    });

    await test.step('the ban dialog with its confirmation', async () => {
      await page.getByRole('button', { name: 'Ban…' }).tap();
      const dialog = page.getByRole('dialog', { name: /^Ban / });
      await dialog.getByRole('radio', { name: 'Permanent' }).tap();
      await expect(
        dialog.getByRole('checkbox', { name: 'I understand this ban is permanent' }),
      ).toBeVisible();
      expect(await smallTargets(page)).toEqual([]);
    });
  });
});
