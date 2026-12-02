import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const PAGE_SIZE = 50;
const MAX_KEY_DURATION_MS = 200;
const MAX_ROWS_IN_DOM = 60;

/** The Event Timing entries of the page, which an observer collects (`observeEventTiming`). */
type TimedWindow = Window & { eventTimings?: PerformanceEventTiming[] };

/**
 * Collects the Event Timing entries of 16 ms and more on `window`, also the buffered ones of
 * 104 ms and more from before. Returns the time from which the entries are new.
 */
function observeEventTiming(page: Page) {
  return page.evaluate(() => {
    const entries: PerformanceEventTiming[] = [];
    (window as TimedWindow).eventTimings = entries;
    // The DOM types of TypeScript do not have `durationThreshold` of the Event Timing API.
    const options: PerformanceObserverInit & { durationThreshold: number } = {
      type: 'event',
      durationThreshold: 16,
      buffered: true,
    };
    new PerformanceObserver((list) => {
      entries.push(...(list.getEntries() as PerformanceEventTiming[]));
    }).observe(options);
    return performance.now();
  });
}

/** The key events (`keydown`, `keypress`, `keyup`) that the observer has collected. */
function keyTimings(page: Page) {
  return page.evaluate(() =>
    ((window as TimedWindow).eventTimings ?? [])
      .filter((entry) => entry.name.startsWith('key'))
      .map(({ name, startTime, duration }) => ({ name, startTime, duration })),
  );
}

test.describe('bulk performance', { tag: ['@desktop', '@no-tablet', '@no-phone'] }, () => {
  test('approves 200 loaded items in less than 200 ms per key, with at most 60 rows in the DOM', async ({
    page,
  }) => {
    const rows = page.getByRole('option');
    await page.goto('/queue');
    await expect(page.getByText('500 reports', { exact: true })).toBeVisible();
    await rows.first().click();

    await test.step('End loads 4 more pages', async () => {
      for (let pageCount = 1; pageCount <= 4; pageCount += 1) {
        const lastLoaded = String(pageCount * PAGE_SIZE);
        // The key goes to the last loaded item: pressed before the page has loaded, it does not
        // move.
        await expect(async () => {
          await page.keyboard.press('End');
          await expect(page.locator('[role="option"]:focus')).toHaveAttribute(
            'aria-posinset',
            lastLoaded,
            { timeout: 1_000 },
          );
        }).toPass();
      }
      // The last item shows, so the next page loads. The measure below must not include it.
      await expect(page.getByText('Loading more…')).toHaveCount(0);
      expect(await rows.count()).toBeLessThanOrEqual(MAX_ROWS_IN_DOM);
    });

    await test.step('select all selects 200 items', async () => {
      await page.getByRole('checkbox', { name: 'Select all loaded (max 200)' }).click();
      await expect(page.getByRole('group', { name: 'Bulk actions' })).toContainText(
        '200 selected (max per action)',
      );
    });

    await test.step('a approves them in less than 200 ms per key', async () => {
      const since = await observeEventTiming(page);
      await page.keyboard.press('a');
      await expect(page.getByText('Approved 200 items', { exact: true })).toBeVisible();
      await expect(page.getByText('300 reports', { exact: true })).toBeVisible();

      // The entry of a key comes after the next paint.
      await expect
        .poll(async () =>
          (await keyTimings(page)).some(
            ({ name, startTime }) => name === 'keydown' && startTime >= since,
          ),
        )
        .toBe(true);
      const timings = await keyTimings(page);
      const longest = Math.max(...timings.map(({ duration }) => duration));
      expect(longest, JSON.stringify(timings)).toBeLessThan(MAX_KEY_DURATION_MS);
      expect(await rows.count()).toBeLessThanOrEqual(MAX_ROWS_IN_DOM);
    });
  });
});
