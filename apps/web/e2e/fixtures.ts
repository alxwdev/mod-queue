import AxeBuilder from '@axe-core/playwright';
import { type BrowserContext, expect, test as base, type Page } from '@playwright/test';

export { expect };

// The API reads the acting moderator from this cookie (src/lib/moderator-cookie.ts writes it).
const MODERATOR_COOKIE = 'mq_moderator';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const PROJECTS = ['desktop', 'tablet', 'phone'];

interface Fixtures {
  /** Makes the browser act as `username` from the next request on. */
  asModerator: (username: string) => Promise<void>;
  /** Opens a page in a browser context of its own that acts as `username`: a second moderator. */
  pageAs: (username: string) => Promise<Page>;
  /** Fails a test that has not one tag per project: `@tablet` (runs there) or `@no-tablet`. */
  projectTags: void;
  /** Gives each test the fresh data of the `e2e` preset. */
  resetDb: void;
}

/** The `test` of every spec. Its tags choose the projects, for example `@desktop @tablet @no-phone`. */
export const test = base.extend<Fixtures>({
  // The "no" is a tag too: a forgotten or misspelled tag would else leave a project out unnoticed.
  projectTags: [
    async ({}, provide, { tags }) => {
      const unclear = PROJECTS.filter(
        (project) => tags.includes(`@${project}`) === tags.includes(`@no-${project}`),
      );
      expect(unclear, 'Projects without exactly one tag: @<project> or @no-<project>').toEqual([]);
      await provide();
    },
    { auto: true },
  ],

  asModerator: async ({ baseURL, context }, provide) => {
    await provide((username) =>
      context.addCookies([{ name: MODERATOR_COOKIE, value: username, url: baseURL }]),
    );
  },

  pageAs: async ({ baseURL, browser }, provide) => {
    const contexts: BrowserContext[] = [];
    await provide(async (username) => {
      // It gets the options of the project, as the context of `page` does.
      const context = await browser.newContext();
      contexts.push(context);
      await context.addCookies([{ name: MODERATOR_COOKIE, value: username, url: baseURL }]);
      return context.newPage();
    });
    await Promise.all(contexts.map((context) => context.close()));
  },

  // Also for tests that only read: they count on the numbers of the preset, and a test before them
  // can have changed the data.
  resetDb: [
    async ({ request }, provide) => {
      await expect(await request.post('/api/test/reset')).toBeOK();
      await provide();
    },
    { auto: true },
  ],
});

/** Checks the page against the WCAG 2.2 A and AA rules of axe, with its `target-size` rule. */
export async function expectNoA11yViolations(page: Page): Promise<void> {
  // While a dialog fades in, axe finds contrast violations that are not there after the 200 ms. With
  // reduced motion nothing fades, also what opens or closes during the check.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  await page.emulateMedia({ reducedMotion: null });
  expect(results.violations).toEqual([]);
}

/**
 * Returns what the announcer, the toasts and the route announcer of Next.js say to screen readers
 * now, one message per line. A message comes a frame or two after the action: use
 * `expect.poll(() => liveRegionText(page))`.
 */
export async function liveRegionText(page: Page): Promise<string> {
  // Only explicit aria-live: a status such as the count of the toolbar is text that is always there.
  // A toast announcement has aria-live and is inside such a region: leave out the inner one.
  const texts = await page
    .locator('[aria-live]:not([aria-live="off"], [aria-live] *)')
    .allTextContents();
  return texts.filter((text) => text !== '').join('\n');
}
