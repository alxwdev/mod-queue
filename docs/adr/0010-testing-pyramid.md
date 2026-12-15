# 0010. A testing pyramid: unit, API integration, components, a few E2E journeys

- Status: Accepted
- Decided: 2026-11-13 ([decisions.md](../plan/decisions.md))
- Written: 2026-12-08, after the release; it also records what the implementation showed.

## Context

The logic of ModQueue is in three places: pure functions (the queue reducer, the cache helpers, URL parsing, templates), SQL (the conflict guard and the undo rules), and the behaviour of the UI (keys, focus, live regions, layout).

We considered these options:

- Mocking Prisma in the API tests: fast, but it misses the bugs of the SQL, and the conflict guard is SQL.
- E2E tests for everything: slow, flaky, and hard to point at the cause of a failure.
- A pyramid: many fast tests where the logic is, a real browser only where it matters.

## Decision

Four levels, each with its own tools:

1. Pure functions and hooks: Jest.
2. API integration: resolvers, services and SQL against a real PostgreSQL database (`*.int.test.ts`), in one worker.
3. Components and screens: Testing Library, MSW for the network (never a mocked Apollo client) and jest-axe.
4. A few Playwright journeys on a production build, at desktop, tablet and phone sizes, with axe in 9 of the 11 specs; the other two hold the zoom, forced-colors, text-spacing, focus-ring and performance checks.

Lighthouse CI and the Event Timing measurements of `bulk-perf.spec.ts` cover performance. CI runs every level, and fails when a gated folder or file has less than 80 % line coverage.

## Consequences

- Fast feedback where the logic is: the reducer, the cache helpers and the focus rules run in Jest in milliseconds.
- The API tests catch SQL bugs, but need PostgreSQL (Docker locally, a service in CI) and share one test database, so they run in one worker.
- jsdom has no layout: the virtualized list needs size stubs, and layout, scroll and the accessibility tree of the browser are checked only in Playwright or by hand.
- The E2E tests share one seeded database, which a reset route resets before each test, so they run in one worker.
- Some things no automated test sees, such as what NVDA says or the date fields of Safari on an iPhone. The manual checks in [`docs/accessibility.md`](../accessibility.md) and [`docs/quality.md`](../quality.md) cover them.
