# Quality

Measured numbers of ModQueue: performance, coverage, Lighthouse and the bug bash. Each section names the task that measured it.

## Queue scroll profile (task 5.4, 2026-11-28)

**Setup.** A local production build (`pnpm build`, `pnpm start`) against the local Postgres with the `full` seed: about 11,880 pending items (the time-released reports add a few). Chromium of Playwright 1.65.1, headed, 1280 × 800 px, on the owner's Windows 11 computer. A `PerformanceObserver` with `type: 'longtask'` recorded the long tasks. The CPU profiles come from the Chrome DevTools Protocol (`Profiler`), not from the Performance panel that the plan names; both record the same tasks.

**Numbers.**

| Scenario                                                     | CPU 1×                                  | CPU 4× (DevTools throttling)              |
| ------------------------------------------------------------ | --------------------------------------- | ----------------------------------------- |
| Wheel scroll inside 2,000 loaded items (300 steps of 400 px) | no long task                            | not measured                              |
| Rows in the DOM, in every run                                | at most 27                              | at most 27                                |
| Page load (50 items) while fewer than 4,600 items are loaded | no long task                            | 56–70 ms from the second page             |
| Page load at about 3,000 loaded items                        | no long task                            | 84 + 107 ms                               |
| Page load at about 4,600 loaded items                        | first long task: 51 ms                  | —                                         |
| Page load at about 6,000 loaded items                        | 135 + 213 ms                            | —                                         |
| 60 s of wheel scrolling (400 px about every 16 ms)           | reached item 7,356; longest task 533 ms | reached item 5,365; longest task 1,130 ms |

**Cause.** The virtualized list adds no long task: the rows stay at most 27, and a scroll through the loaded items has none. The long tasks come from Apollo Client. After each page, it reads the whole merged `queue` list from the normalized cache two times (`diff` → `diffQueryAgainstStore` → `executeSubSelectedArray`, with the `read` function of `relayStylePagination`). Each read takes time in proportion to the loaded items, so a page load gets slower as the moderator scrolls further.

**Result.** The "Done when" line of task 5.4 is true for the first 4,600 loaded items and for scrolling through the loaded items. It is not true for the whole seed. Owner's choice: record the numbers here, and look into the two reads in task 11.3.

## Bundle sizes (task 11.3, 2026-12-01)

**Setup.** `next build` (Turbopack) and `next start`, which sends the scripts with gzip. The analyzer of Next.js (`next analyze -o`, then `next analyze export --route /queue`) gave the chunks and their modules. `@next/bundle-analyzer`, which the plan names, works only for webpack builds (owner's choice: the built-in analyzer). Chromium of Playwright, 1280 × 800 px, measured the sizes that the browser loaded (`encodedBodySize` of the Resource Timing entries).

**First load of `/queue`.** The browser loads the 21 scripts that the HTML names: **382.5 KB** compressed (1.24 MB raw). 330–500 ms after the load, the page loads 6 more scripts (45.9 KB): 5 are chunks of `/log`, `/health` and `/reasons`, which Next.js prefetches for the links of the navigation, and 1 (2.8 KB) is a part of the moderation dialog, which loads when the browser is idle (task 9.2). Lighthouse counts all 27 (443.4 KB).

| Chunk content (from the analyzer)                                | Raw      | Compressed |
| ---------------------------------------------------------------- | -------- | ---------- |
| React DOM, Sentry (core, browser, browser-utils), Next.js client | 348.6 KB | 112.1 KB   |
| Apollo Client, rxjs, graphql, optimism, Next.js web-vitals       | 161.7 KB | 50.3 KB    |
| Next.js client components, React                                 | 156.2 KB | 43.2 KB    |
| Zod (the URL state, `use-url-state.ts`) and the shared schemas   | 112.8 KB | 32.8 KB    |
| The queue feature, TanStack Virtual                              | 78.8 KB  | 24.7 KB    |
| Radix popper, Floating UI, other Radix parts                     | 57.0 KB  | 19.9 KB    |
| 15 smaller chunks (Radix menu, toast, tooltip, dialog, …)        | 323.3 KB | 99.5 KB    |

**Lazy chunks.** The moderation dialog (React Hook Form, the Zod resolver) is an async chunk of 2 files. Recharts is only in the chunks of `/health`, which load after the `QueueHealth` response. No chunk has Sentry Replay.

**Other screens.** `/log` and `/reasons`: 425.6 KB (26 scripts, Lighthouse 440.0 KB). `/health`: 560.1 KB (32 scripts, Lighthouse 577.9 KB), with Recharts.

**Budget.** The plan asked for 250 KB compressed. That is not possible with this stack: React DOM, Next.js, Apollo Client and Radix alone are about 220 KB, and Sentry and Zod add 82 KB. Owner's choice: the Lighthouse budget is the measured size with headroom, 480 KB for `/queue`, `/log` and `/reasons` and 620 KB for `/health` (`lighthouserc.json`).

## Lighthouse (task 11.3, 2026-12-01)

**Setup.** `@lhci/cli` 0.16.1 (Lighthouse 13.6.0), the desktop preset, 3 runs for each URL, a local production build against the E2E database (as in CI), Chrome 158, the owner's Windows 11 computer. CI runs the same configuration in the `e2e` job.

| Screen     | Performance | Accessibility | Best practices | LCP            | CLS | TBT      | Scripts  |
| ---------- | ----------- | ------------- | -------------- | -------------- | --- | -------- | -------- |
| `/queue`   | 0.98–0.99   | 1.00          | 0.96           | 1,043–1,061 ms | 0   | 20–38 ms | 443.4 KB |
| `/log`     | 0.98–0.99   | 1.00          | 0.96           | 988–1,074 ms   | 0   | 9–58 ms  | 440.0 KB |
| `/health`  | 0.97–0.98   | 1.00          | 0.96           | 1,076–1,206 ms | 0   | 2–5 ms   | 577.9 KB |
| `/reasons` | 0.99        | 1.00          | 0.96           | 930–981 ms     | 0   | 0–1 ms   | 440.0 KB |

Best practices is 0.96 on every screen because the app has no favicon: `/favicon.ico` returns 404, and the browser logs it as a console error. Owner's choice: no icon in this task.

**CI.** The first run in GitHub Actions (job `e2e` of the day 11 pull request, 2026-12-01) passed every assertion. The median runs (Chrome 158 on the GitHub runner, benchmark index 2,992–3,453):

| Screen     | Performance | Accessibility | Best practices | LCP      | CLS | TBT   | Scripts  |
| ---------- | ----------- | ------------- | -------------- | -------- | --- | ----- | -------- |
| `/queue`   | 0.98        | 1.00          | 0.96           | 1,106 ms | 0   | 76 ms | 443.5 KB |
| `/log`     | 0.99        | 1.00          | 0.96           | 1,003 ms | 0   | 26 ms | 440.2 KB |
| `/health`  | 0.97        | 1.00          | 0.96           | 1,218 ms | 0   | 2 ms  | 578.0 KB |
| `/reasons` | 0.99        | 1.00          | 0.96           | 973 ms   | 0   | 0 ms  | 440.2 KB |

The smallest margin is the performance score of `/health` (0.97 against 0.95), so the CI gate stays at 0.95.

## Holding `j` (task 11.3, 2026-12-01)

**Setup.** `next dev`, the `full` seed, a stub of the React DevTools hook that counts the components that rendered in each commit, `j` held for 12 to 30 auto-repeats (33 ms apart). Event Timing on a production build for the time of each `keydown`.

**Renders.** Each `j` renders the two rows that change (the old and the new active row) and the preview; a row that scrolls into view mounts. Before this task each `j` also rendered the toolbar with the filter menus: 193 components per press. `QueueToolbar` is now memoized and gets the same select-all element while the ids and the selection stay the same: 50 components per press (the screen, the list, two rows, the preview, the closed item sheet and the closed moderation dialog).

**Time.** The memo did not change the time within the noise: CPU 1×, the longest `keydown` processing was 7 ms before and 6 ms after (median duration 16 ms); CPU 4× (DevTools throttling), 29 ms before and 28 ms after (median duration 48 ms, longest 56 ms).

## Bulk approve (task 11.3, 2026-12-01)

**Cache writes.** With 200 selected items, `a` sends one mutation. Its optimistic response is one cache transaction: one write of the payload, one `cache.modify` of the queue lists and Apollo's own clean-up of the mutation fields. The watchers get one broadcast. Checked in the browser with the `ApproveContent` request held and then aborted, so the database did not change.

**INP.** `bulk-perf.spec.ts`, 3 runs on a production build: the `keydown` of `a` took 48 ms each time (`keypress` 48 ms, `keyup` 16–24 ms). The limit is 200 ms.

## Queue scroll profile, second look (task 11.3, 2026-12-01)

**Setup.** As in task 5.4: a production build, the `full` seed, headed Chromium at 1280 × 800 px, CPU 1×. `End` loads pages until the target, and a `PerformanceObserver` records the long tasks of the next page load. A CPU profile (CDP `Profiler`, 100 µs) recorded one page load at 5,000 items.

| Loaded items | Long tasks of one page load |
| ------------ | --------------------------- |
| 3,000        | none                        |
| 4,600        | 51 ms                       |
| 6,000        | 73 + 116 + 285 + 70 ms      |

**Cause.** Apollo Client 4.3.8 reads the whole `queue` list three or four times for each page, and each read takes time in proportion to the loaded items (5,000 items):

1. The write of the page broadcasts to the watch of the `Queue` query, which reads the list (121 ms).
2. The watch schedules `ObservableQuery.notify` (`setTimeout` 0). It reads the list with `optimistic: true` and again with `optimistic: false`, and compares the two results deeply (93 ms).
3. `notify` calls `reobserveCacheFirst`, and its `fetchQueryByPolicy` reads the list again (58 ms).
4. Every other write to a `Content` object, such as the preview of the next item, makes the watch read the list again (25 ms).

The app has no option that skips these reads. A throwaway `read` of the `queue` field that returned the stored list without a new `edges` array (and without the `canRead` check of `relayStylePagination`) made the reads about 27 % faster (long tasks at 5,000 items: 138 ms instead of 50 + 176 + 103 ms), but each read still went through all items. It was not kept. A real fix changes the cache design: pages stored apart, or a limit on the loaded items.

## Coverage (task 11.4, 2026-12-02)

**Setup.** `pnpm test:coverage` (Jest 30.5.2) on the owner's Windows 11 computer, the API tests against the local Postgres, the web tests with 4 workers.

**Gate.** The line threshold is 80 % in every package. Jest applies it each time it collects coverage: `pnpm test:coverage`, locally and in the CI `quality` job. `pnpm test` collects no coverage, so it does not check the thresholds. A threshold on a folder (`api`) applies to all files of the folder together; a threshold on a glob (`web`) applies to each file that matches it.

| Package  | Threshold applies to                      | Lines covered                                                      |
| -------- | ----------------------------------------- | ------------------------------------------------------------------ |
| `shared` | all of `src`                              | 100 % (70 of 70)                                                   |
| `api`    | `src/lib/`, all files together            | 97.67 % (42 of 43)                                                 |
| `api`    | `src/services/`, all files together       | 98.84 % (171 of 173)                                               |
| `web`    | each of the 12 files in a `hooks/` folder | 100 %, except `use-moderation.ts` with 99.14 % (276 of 277 in all) |
| `web`    | each of the 23 files in a `lib/` folder   | 100 % (294 of 294)                                                 |

The 5 files of `src/lib/hooks/` match both globs. No folder was below the threshold, so this task added no tests. The line of `src/lib/` without coverage is `systemClock`: the tests pass a fixed clock.

**All files.** The totals of the files that each package collects coverage from, not only the threshold folders:

| Package  | Tests | Statements | Branches      | Functions | Lines   |
| -------- | ----- | ---------- | ------------- | --------- | ------- |
| `shared` | 112   | 92.23 %    | 94.28 %       | 100 %     | 100 %   |
| `api`    | 185   | 87.96 %    | 87.55 %       | 86.02 %   | 88.35 % |
| `web`    | 925   | 95.18 %    | 94.97–95.07 % | 94.41 %   | 96.49 % |

The branches of `web` differed by one branch between two runs. The API total is lower because the tests do not run the entry points and the scripts of the package: `db.ts`, `index.ts`, `dev-server.ts`, `seed/cli.ts` and `seed/reset.ts` have 0 %.

**Check.** Each threshold was raised by hand above its measured value (`shared` 100.01 %; `api` 98 % for `src/lib/` and 99 % for `src/services/`; `web` 99.5 % for `hooks/` and 100.01 % for `lib/`). `pnpm test:coverage` then failed in that package and named the folder or the file. As committed, it passes.

## Bug bash (task 12.1, 2026-12-02)

**Setup.** The manual test matrix and the exploratory charters of `docs/plan/release.md`, on the preview of `day-12-release` at commit `ade621a` (preset `full`, about 12,090 items). The preview turned out to read the database of production, which was the Neon branch `preview` of task 5.1 (`main` had no data): the actions of the bug bash show in the mod log of production (bug table, last row). Every action was undone, except two approvals; the daily reset at 05:00 UTC reseeds the data. Owner's choice: the agent ran them with throwaway Playwright scripts in visible browser windows (not in the repo); Vercel Authentication let the scripts in through the cookie of "Protection Bypass for Automation". The owner checks the real phone, and NVDA runs as in task 11.5. The first rows of the bug table are the open defects of tasks 11.3 and 11.5.

| Environment                         | How                                                                                                                                                                                                 | Result                                                                                                                                                                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chrome / Edge on Windows            | Chromium 1255 of Playwright and Edge, 1280 px: `j`, `k`, `a`, `z`, `r` with `Ctrl+Enter`, `b` with `Esc`, `x` with a bulk approve, `?`, Undo in a toast, the four screens, the dates of the mod log | 12 of 12 checks in each. No page links to `/dev`; `/dev/ui` itself is a production check of task 12.2                                                                                                                               |
| Firefox                             | Firefox 159 of Playwright, the same checks                                                                                                                                                          | 12 of 12; the date fields take the digits in the order month, day, year                                                                                                                                                             |
| Safari / WebKit                     | WebKit 27.2 of Playwright on Windows: the same desktop checks, the item sheet at 820 px, iPhone 15 emulation                                                                                        | 12 of 12, 6 of 6 and 7 of 7. This WebKit has no date field (a text field instead), so the date fields are part of the real phone check                                                                                              |
| Real phone                          | Pixel 7 emulation in Chromium: taps, the bottom bar, Undo in a toast, the remove dialog, Back, the menu, the filters                                                                                | 7 of 7. The owner's iPhone in Safari: pending                                                                                                                                                                                       |
| Tablet width (820 px) with keyboard | Chromium and WebKit: `Enter`, `j`, `k`, `a`, `z`, `r`, `b` with `Esc` and `?` in the item sheet                                                                                                     | 6 of 6 in each                                                                                                                                                                                                                      |
| NVDA + Chrome                       | As in task 11.5: NVDA 2026.3.1 and Chrome 158, real keys, 1280 px: `j`, `a`, `z`, Undo in a toast through `F8`, `r` with `Ctrl+Enter` and `z`, `b` with `Esc`, `x` with a bulk approve and `z`, `?` | Pass: each toast is spoken once, and the row after it. As in 11.5, NVDA takes the first `Esc` in focus mode, and the name of a moderation dialog is spoken twice. After Undo in a toast, NVDA reads the closed toast once more (B9) |

| Charter                                     | Result                                                                                                                                                                                                                           |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fast `j` + `a`                              | 10 approves; the count of the page and of the server agreed; 10 × `z` brought all of them back. A slower `z` right after `a` found the first bug of this run (below)                                                             |
| Undo after switching the moderator          | The switch clears the undo stack, and `z` then does nothing and says nothing (B7)                                                                                                                                                |
| Filters that leave the queue empty          | No match: "Queue is clear" and Clear filters. The last item of a filter approved: the empty-state heading gets the focus, and `z` brings the item back with the focus on its row                                                 |
| Network offline during a bulk action        | The 3 rows came back with "Couldn't approve 3 items. They're back in the queue." and Retry; the selection is cleared                                                                                                             |
| Two tabs as different moderators            | Two browsers: B got "1 item was already handled by mod_aurora." and the row left B's list. Two tabs of one browser share the moderator cookie (B6)                                                                               |
| Leave the queue open for an hour and reload | After 60 minutes the open page still said 12,082 in the list and in the badge, as expected: live updates are N1. After the reload, 45 time-released items had appeared, and the list, the badge and Queue health all said 12,127 |

Not counted as bugs: Playwright WebKit on Windows held some requests to the local server for 30 s or failed them ("rewinding of the data stream failed"), which its curl network stack does and Safari does not; on the preview it did not. Once, locally, `z` right after `Ctrl+Enter` of the remove dialog left the focus on the next row in that WebKit; not seen on the preview. The round button on the right of the preview pages is the Vercel Toolbar, which only previews have.

| Bug                                                                                                                                                                                                                                                                                                                                                                                                | Where             | Severity | Status                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| After Enter on Undo in a toast, the focus stayed on the list of toasts, and NVDA read the closed toast again                                                                                                                                                                                                                                                                                       | Queue, toasts     | visible  | Fixed: the focus goes to the first restored row, as after `z`. Regression test in `queue-screen.focus.test.tsx`                                                                                                                                                                                                                                                    |
| No icon: the browser asked for `/favicon.ico`, got 404 and logged a console error (Lighthouse best practices 0.96)                                                                                                                                                                                                                                                                                 | All screens       | minor    | Fixed: `app/icon.svg`. Regression test in `e2e/smoke.spec.ts`                                                                                                                                                                                                                                                                                                      |
| A page load gets slower as more items are loaded (Apollo Client reads the whole list three or four times per page)                                                                                                                                                                                                                                                                                 | Queue list        | minor    | Deferred: B1                                                                                                                                                                                                                                                                                                                                                       |
| Narrator scan mode keeps its own letter keys, such as `b`; the shortcuts dialog tells only NVDA users how to pass the keys through                                                                                                                                                                                                                                                                 | Shortcuts dialog  | minor    | Deferred: B2. Fixed in the review fixes (2026-12-13): the shortcuts dialog names Narrator + Space too                                                                                                                                                                                                                                                              |
| The error below To is not spoken when it appears                                                                                                                                                                                                                                                                                                                                                   | Mod log filters   | minor    | Deferred: B3                                                                                                                                                                                                                                                                                                                                                       |
| Under WCAG 1.4.12 text spacing, the date fields and the Moderator select cut their text                                                                                                                                                                                                                                                                                                            | Mod log filters   | minor    | Deferred: B4. Partly fixed in the review fixes (2026-12-13): the Moderator select says "All" and keeps its text; at 375 px an empty date field still hides the last letter of its format hint                                                                                                                                                                      |
| The date picker button of From and To has the focus ring of Chrome                                                                                                                                                                                                                                                                                                                                 | Mod log filters   | minor    | Deferred: B5. Fixed in the review fixes (2026-12-13): the ring has the colour, width and offset of the app's outline                                                                                                                                                                                                                                               |
| `z` before the response of the last action undid the action before it, or nothing: a batch joins the undo stack with the response                                                                                                                                                                                                                                                                  | Queue             | visible  | Fixed: `undoLast` waits for the actions that have no response yet. Regression tests in `use-moderation.test.tsx`                                                                                                                                                                                                                                                   |
| With a non-Latin keyboard layout, such as Ukrainian, the single-key shortcuts did nothing: the J key types "о", and the shortcuts matched only the typed letter                                                                                                                                                                                                                                    | All screens       | visible  | Fixed: a letter that is not Latin matches by the place of its key (`event.code`); a Latin layout still matches by the letter. Regression tests in `use-hotkeys.test.tsx`; checked with real keys and the Ukrainian layout on a local build                                                                                                                         |
| After a moderator switch in one tab, another tab of the same browser still names the old moderator but acts as the new one, and the mod log names the new one                                                                                                                                                                                                                                      | Header            | minor    | Deferred: B6                                                                                                                                                                                                                                                                                                                                                       |
| `z` with nothing to undo, such as after a moderator switch, does nothing and says nothing                                                                                                                                                                                                                                                                                                          | Queue             | minor    | Deferred: B7. Fixed in the review fixes (2026-12-13): `z` announces "Nothing to undo."                                                                                                                                                                                                                                                                             |
| On a phone the toast says "Press Z to undo.", and a phone has no Z key; its Undo button works                                                                                                                                                                                                                                                                                                      | Toasts on a phone | minor    | Deferred: B8. Fixed in the review fixes (2026-12-13): the phone layout says "Select Undo to revert."                                                                                                                                                                                                                                                               |
| After Undo in a toast, NVDA reads the closed toast once more ("Approved, Press Z to undo., Undo button, Close button") before the restored row and "Undone"                                                                                                                                                                                                                                        | Queue, toasts     | minor    | Deferred: B9. The focus itself goes to the restored row, as fixed above                                                                                                                                                                                                                                                                                            |
| Once in five runs of `bulk-perf.spec.ts`, after a bulk approve of 200 of 500 the list said "100 reports" and the Queue link "300 pending"; the cause is not known                                                                                                                                                                                                                                  | Queue list        | minor    | Deferred: B10                                                                                                                                                                                                                                                                                                                                                      |
| The preview reads the database of production: the rows that the bug bash made on the preview (mod_aurora, 20:42 and 20:45) are in the mod log of production, and both counted 12,082 and then 12,127 at the same times. So tests on a preview change the demo data, and the build command of a preview (`db:migrate:deploy`) migrates that database before the merge. This branch has no migration | Vercel settings   | visible  | Fixed by the owner in Vercel: `DATABASE_URL` and `DATABASE_URL_UNPOOLED` have one value for Production (Neon branch `main`) and one for Preview (branch `preview`); `main` has a new password. Checked: the two sites show different data (10,501 and 12,021 items, different mod logs). Production was down for about an hour during the change (below the table) |
| On the owner's iPhone in Safari, From and To were wider than their columns: From ran under To, To ran off the screen, and the page scrolled sideways                                                                                                                                                                                                                                               | Mod log filters   | visible  | Fixed: the date fields have `appearance: none`. With the default appearance, iOS WebKit gives a date field a minimum width from the longest date, content-box sizing and its own padding. Checked by the owner on the iPhone in Safari, on a local production build                                                                                                |

The change of the database variables (2026-12-03) took production down for about an hour: every GraphQL request answered 500, and Sentry recorded why. First "Authentication failed", because the string of `main` had a password from before a reset. Then "The default moderator mod_aurora does not exist": the new string leads to a database without data, in which the build command had created the tables (`prisma migrate deploy`). The owner ran the reset cron by hand, and production came back with fresh data (10,501 items). Before the change both sites had used the strings of the branch `preview`: `main` has one database, `neondb`, and it had no data until the manual reset.

## Dependency audit (task 12.1, 2026-12-02)

**Setup.** `pnpm audit --prod` (pnpm 10.34.9) after `pnpm dedupe`. Before the fix it found 1 critical, 2 high and 3 moderate issues; after it, 2 high and 3 moderate.

| Severity | Advisory            | Package (path)                                                             | Status                                                                                                                                                                                                                                                                                                                                                                               |
| -------- | ------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| critical | GHSA-ghv9-86vm-4v8m | `cross-spawn` 7.0.6 (`prisma` → `@prisma/dev` → `foreground-child`)        | Fixed: 7.1.2 through an override in `pnpm-workspace.yaml`. Every parent allows 7.1, but `pnpm update cross-spawn` also moved `@types/node`, `@types/estree` and `enhanced-resolve` and left two versions of each.                                                                                                                                                                    |
| high     | GHSA-c4qx-w738-7hr3 | `@graphql-tools/utils` 12.0.1 (`@apollo/server`)                           | Not fixed. `@apollo/server` 5.5.2, and also the latest 5.5.4, allows only versions below the patched 12.0.2. The flaw is in `mergeIncrementalResult`, and no production package calls it: not `@apollo/server`, `@graphql-tools/schema` or `@graphql-tools/merge`, and not the app.                                                                                                  |
| high     | GHSA-7589-6fvf-x4pw | `effect` 3.20.0 (`prisma` → `@prisma/config`)                              | Not fixed. `@prisma/config` 7.10.1, the latest Prisma 7, pins exactly 3.20.0, and the Prisma CLI also has its own bundled copy of Effect, which an override does not reach. The flaw needs outside input in an Effect schema; the CLI reads only the repo's own config, on the developer's computer and in the Vercel build (`prisma migrate deploy`). The functions do not load it. |
| moderate | GHSA-g3hv-75wg-m249 | `minimatch` 10.2.6 (`@sentry/nextjs` → `@sentry/bundler-plugins` → `glob`) | Not fixed (moderate): the Sentry bundler plugin runs only in the build, where it finds the source maps.                                                                                                                                                                                                                                                                              |
| moderate | GHSA-c859-jr93-m5j4 | `minimatch` 10.2.6 (same path)                                             | As above.                                                                                                                                                                                                                                                                                                                                                                            |
| moderate | GHSA-qxr8-q827-836c | `glob` 13.0.7 (`@sentry/nextjs` → `@sentry/bundler-plugins`)               | As above.                                                                                                                                                                                                                                                                                                                                                                            |

**Second run (2026-12-13).** The same command finds one issue that the first run did not show: moderate GHSA-c6wh-w8c3-cv3g in `glob` 13.0.7 on the same Sentry path (fixed in 14.0.6). Not fixed, for the same reason: the plugin runs only in the build. The other five issues are as in the table.

## Production release (task 12.2, 2026-12-06)

**Setup.** Production (https://mod-queue.vercel.app) after the merge of pull request #11 (`day-12-release`, merge commit `1568563`). The owner checked Vercel and Sentry. The agent checked the routes, the headers and the data with `curl` and GraphQL, and ran Lighthouse, from the owner's Windows 11 computer, 20:34–21:17 UTC.

**Smoke checklist** (from `docs/plan/release.md`):

- [x] Environment variables set for Production and Preview; `E2E_TEST_ROUTES` is not set. The owner, in Vercel → Settings → Environment Variables: no environment has `E2E_TEST_ROUTES`; `DATABASE_URL` and `DATABASE_URL_UNPOOLED` each have one row for Production and one for Preview, with different Neon endpoints. One approve on the preview of `day-12-release` (its `/dev/ui` answers 200, so it is a preview build) changed only the preview: its queue went from 12,500 to 12,499 items, and production kept 10,500 items and the same last row in the mod log.
- [x] Migrations applied; data seeded; the cron job is listed in Vercel → Cron Jobs. The build log of the production deployment has `No pending migrations to apply.` (1 migration). The owner ran the reset cron by hand: `{"visiblePending":10500,"scheduled":2000,"resolved":2000,"reports":30995,"actions":2000}`, HTTP 200. Vercel lists `/api/cron/reset-demo` as Active, "At 05:00 AM UTC" (`0 5 * * *`).
- [x] `/api/test/reset` → 404; `/dev/ui` → 404; the cron route without the secret → 401. `POST /api/test/reset` answered 404 (the owner sent it, because the permission classifier of Claude Code blocked the agent's request). `GET /dev/ui` answered 404, and `GET /api/cron/reset-demo` without a secret 401.
- [x] Security headers present. `curl -I https://mod-queue.vercel.app/queue` shows `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY` and `Permissions-Policy: camera=(), microphone=(), geolocation=()`; Vercel adds `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`.
- [x] Sentry: source maps resolve; the environment is `production`; Web Vitals arrive.
  - Source maps: the production build uploaded two bundles (294 and 75 files) for the release `15685632f28b`, the merge commit. No production event has this release yet, so the owner opened the newest production issue (`MODQUEUE-WEB-6`, 2026-12-03, a server error): its frames show `packages/api/src/context.ts:63:15` and `packages/api/src/http/fetch-handler.ts:43:22` with the source lines.
  - Environment and Web Vitals: in headed Chromium, the second of two loads of `/queue` sent a sampled pageload transaction (sample rate 0.2) with `environment: production`, the release of the merge commit and the measurements LCP 424 ms, CLS 0, FCP 80 ms and TTFB 11 ms. In Sentry (Explore → Traces, `span.op:pageload`, `production`, 24 hours; this Sentry has no Insights menu), the owner saw 6 pageload spans: 4 of `/queue`, 1 of `/log` and 1 of `/reasons`, from the agent's browser and the Lighthouse runs. The `/reasons` span has `measurements.score` for FCP, LCP and TTFB, with a total of 1.00; the weight of CLS is 0 there.
  - Errors: Sentry has no new issue in `production` since the merge. The five open production issues are from 2026-12-02 and 2026-12-03.
- [x] Lighthouse on production (desktop and mobile), below.

**Lighthouse.** `@lhci/cli` 0.16.1 (Lighthouse 13.6.0), `collect` only (no upload), 3 runs for each URL, headless Chrome 158 (benchmark index 2,388–3,174), 21:11–21:17 UTC. Desktop uses the `desktop` preset, as in CI. Mobile uses the default settings of Lighthouse: a phone screen, simulated slow 4G and a 4× CPU slowdown.

Desktop:

| Screen     | Performance | Accessibility | Best practices | LCP        | CLS | TBT      | Scripts        |
| ---------- | ----------- | ------------- | -------------- | ---------- | --- | -------- | -------------- |
| `/queue`   | 0.99        | 1.00          | 1.00           | 919–987 ms | 0   | 44–52 ms | 454.1–454.2 KB |
| `/log`     | 0.99        | 1.00          | 1.00           | 863–918 ms | 0   | 22–34 ms | 450.7–451.0 KB |
| `/health`  | 0.99–1.00   | 1.00          | 1.00           | 805–900 ms | 0   | 11–31 ms | 588.4–588.5 KB |
| `/reasons` | 1.00        | 1.00          | 1.00           | 795–819 ms | 0   | 0–6 ms   | 450.9–451.1 KB |

Mobile:

| Screen     | Performance | Accessibility | Best practices | LCP            | CLS | TBT        | Scripts        |
| ---------- | ----------- | ------------- | -------------- | -------------- | --- | ---------- | -------------- |
| `/queue`   | 0.76–0.79   | 1.00          | 1.00           | 3,841–3,854 ms | 0   | 399–511 ms | 422.3–422.5 KB |
| `/log`     | 0.72–0.75   | 1.00          | 1.00           | 4,092–4,104 ms | 0   | 468–591 ms | 389.5–389.6 KB |
| `/health`  | 0.73–0.81   | 1.00          | 1.00           | 3,502–4,170 ms | 0   | 416–503 ms | 511.1 KB       |
| `/reasons` | 0.83–0.85   | 1.00          | 1.00           | 3,497–3,540 ms | 0   | 275–346 ms | 391.8–392.1 KB |

**Best practices** is 1.00 on every screen (0.96 in task 11.3). The pages name `/icon.svg` (task 12.1), so the browser no longer requests `/favicon.ico`, and no run logged a console error.

**Mobile.** Performance is 0.72–0.85: under the simulated slow 4G and the 4× CPU slowdown, LCP is 3.5–4.2 s and TBT 275–591 ms. No earlier number and no budget exist for mobile, because task 11.3 and CI measure the desktop preset only. Each mobile page loads fewer scripts than the desktop page (24 against 28 on `/queue`); the agent did not look into why.

**Scripts.** Vercel sends the scripts to Chrome with brotli (`Content-Encoding: br`); `next start` in task 11.3 sent gzip. The brotli answer is not smaller: for a chunk of 44 KB, brotli gave 45,150 bytes and gzip 44,827 bytes. The desktop numbers are 10.5–11.1 KB above those of task 11.3, with one script more on each screen (`/queue`: 443.4 KB and 27 scripts, now 454.2 KB and 28). The code changed after task 11.3, and Lighthouse also counts the response headers; the agent did not split the difference. Every screen stays below the CI budgets (480 KB, and 620 KB for `/health`).
