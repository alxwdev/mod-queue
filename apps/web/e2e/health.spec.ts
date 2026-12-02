import type { Page } from '@playwright/test';
import { expect, expectNoA11yViolations, test } from './fixtures';

const COUNT = /^\d[\d,]*$/;
const DURATION = /^\d+ (min|h|d)( \d+ (min|h))?$|^No actions$/;

/** The figures of the screen, their charts and their data tables. */
const FIGURES = [
  {
    title: 'Reports per hour, last 48 hours',
    chartRole: 'application',
    headers: ['Hour', 'Reports'],
    rowCount: 48,
  },
  {
    title: 'Median time to action, last 14 days',
    chartRole: 'application',
    headers: ['Day (UTC)', 'Median time'],
    rowCount: 14,
  },
  {
    title: 'Top report reasons, last 14 days',
    chartRole: 'img',
    headers: ['Reason', 'Reports'],
    rowCount: 6,
  },
] as const;

function figureOf(page: Page, title: string) {
  return page.getByRole('figure', { name: title });
}

async function boxOf(page: Page, title: string) {
  const box = await figureOf(page, title).boundingBox();
  if (box === null) throw new Error(`The figure "${title}" is not on screen.`);
  return box;
}

test.describe('queue health', { tag: ['@desktop', '@no-tablet', '@phone'] }, () => {
  test('shows the tiles and three charts whose data tables open, in one column on phone', async ({
    page,
  }, { project }) => {
    await page.goto('/health');
    // The charts are lazy chunks.
    await expect(page.locator('figure svg.recharts-surface').nth(2)).toBeVisible();

    await test.step('the tiles', async () => {
      await expect(page.getByRole('term')).toHaveText([
        'Pending in the queue',
        'Reports, last 24 hours',
        'Handled, last 24 hours',
        'Median time to action, last 24 hours',
      ]);
      // Only the queue size is the same after each reset; the others depend on the time of day.
      await expect(page.getByRole('definition')).toHaveText(['500', COUNT, COUNT, DURATION]);
    });

    await test.step(`the charts are in ${project.name === 'phone' ? 'one column' : 'two columns'}`, async () => {
      const [perHour, median, topReasons] = await Promise.all([
        boxOf(page, FIGURES[0].title),
        boxOf(page, FIGURES[1].title),
        boxOf(page, FIGURES[2].title),
      ]);
      if (project.name === 'phone') {
        expect([median.x, topReasons.x]).toEqual([perHour.x, perHour.x]);
        expect([median.width, topReasons.width]).toEqual([perHour.width, perHour.width]);
        expect(median.y).toBeGreaterThanOrEqual(perHour.y + perHour.height);
        expect(topReasons.y).toBeGreaterThanOrEqual(median.y + median.height);
      } else {
        expect(median.y).toBe(perHour.y);
        expect(median.x).toBeGreaterThanOrEqual(perHour.x + perHour.width);
        expect(topReasons.x).toBe(perHour.x);
        expect(topReasons.y).toBeGreaterThanOrEqual(perHour.y + perHour.height);
      }
    });

    for (const { title, chartRole, headers, rowCount } of FIGURES) {
      await test.step(`${title}: the chart, and its data table opens`, async () => {
        const figure = figureOf(page, title);
        await expect(figure.getByRole(chartRole)).toBeVisible();
        const table = figure.getByRole('table', { name: title });
        await expect(table).toBeHidden();
        await figure.getByText('Show data table').click();
        await expect(table).toBeVisible();
        await expect(table.getByRole('columnheader')).toHaveText(headers);
        await expect(table.locator('tbody').getByRole('row')).toHaveCount(rowCount);
      });
    }

    await expectNoA11yViolations(page);
  });
});
