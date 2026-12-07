import { defineConfig, devices } from '@playwright/test';
import e2eConfig from './playwright.config';

// `pnpm screenshots`: the README images of e2e/screenshots.ts, with the server, the database and the
// reset route of the E2E tests. A config of its own, so `pnpm test:e2e` and CI never run it. Like
// the E2E tests, it uses the last `pnpm build`.
export default defineConfig({
  ...e2eConfig,
  testMatch: 'screenshots.ts',
  retries: 0,
  reporter: 'list',
  use: {
    ...e2eConfig.use,
    // The times of the mod log and the queue in the same form on every computer.
    locale: 'en-US',
    timezoneId: 'UTC',
  },
  projects: [{ name: 'screenshots', use: devices['Desktop Chrome'] }],
});
