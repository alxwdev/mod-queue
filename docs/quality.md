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
