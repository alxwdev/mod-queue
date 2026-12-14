# ModQueue

A keyboard-first console for community moderators: work through 10,000+ reported posts and comments with one key per decision.

**[Live demo](https://mod-queue.vercel.app)** (synthetic data, reset every day between 05:00 and 06:00 UTC) · **[2-minute video](https://youtu.be/DhdIKlh9KvM)** (no sound, with captions) · **[Implementation plan](docs/plan/README.md)**

**For reviewers:** start with [`docs/architecture.md`](docs/architecture.md), the [ADRs](docs/adr/) and [`docs/quality.md`](docs/quality.md).

<p>
  <a href="https://youtu.be/DhdIKlh9KvM"><img src="docs/images/video-thumbnail.png" width="480" alt="Watch the 2-minute video on YouTube"></a>
</p>

![Keyboard triage in ModQueue, with the keys shown: j moves to the next report, a approves it, z brings it back, r opens the remove dialog, the down arrow chooses the reason Off-topic, Ctrl + Enter removes the report, and z brings it back again](docs/images/keyboard-triage.gif)

## Why this project

The moderators of a large community handle thousands of reports a day, and a tool that needs the mouse for every decision makes that work slow. ModQueue is a data-heavy internal tool built around the keyboard: it shows a report and its context side by side, takes each decision with one key and moves on at once, and every action can be undone while the queue screen is open. The same flow also works with a screen reader and on a tablet or a phone. All data is synthetic.

## Features

- **Queue of 10,000+ reports.** A virtualized list with a preview of the active report: its text, the reports and the author's history. Desktop shows the list and the preview side by side; a tablet opens the report in a slide-over, a phone in a full-screen view with a bottom bar.
- **Filters and sort in the URL.** Reason, type, community and age; oldest first, newest first or most reported. A link opens the same view, also a single report (`?item=`).
- **One key per decision.** Approve; remove with a reason, which fills a message template with a live preview; ban the author for 1, 3, 7 or 30 days or permanently. Each action works on one report or on up to 200 selected reports.
- **Optimistic, with undo.** The list moves on at once, the server confirms in the background, and `z`, `Ctrl` + `Z` or the toast's Undo brings the reports back. When another moderator was faster, the app says who.
- **Mod log.** Every action, filtered by action, moderator and dates, and searchable; a table on desktop and cards on a phone.
- **Queue health.** Four numbers and three charts (reports per hour, median time to action, top reasons), each with a data table.
- **Removal reasons.** Create, edit and archive the reasons and their message templates.
- **Shortcuts that can be turned off.** The single-key shortcuts can be turned off in Settings (WCAG 2.1.4); the standard keys and the buttons stay.

### Keyboard shortcuts

| Key                       | Action                                                         |
| ------------------------- | -------------------------------------------------------------- |
| `j` / `k`                 | Next / previous item                                           |
| `↓` / `↑`, `Home` / `End` | Next / previous, first / last loaded item                      |
| `Enter`                   | Move the focus to the preview (desktop) or open the item sheet |
| `Esc`                     | Close the sheet, clear the selection or leave the preview      |
| `x` / `Space`             | Select / deselect the current item                             |
| `a`                       | Approve (the selection, else the current item)                 |
| `r`                       | Remove…                                                        |
| `b`                       | Ban author…                                                    |
| `z`                       | Undo the last action                                           |
| `Ctrl` / `⌘` + `Z`        | Undo the last action, also with the single-key shortcuts off   |
| `Ctrl` / `⌘` + `Enter`    | Submit the remove or ban dialog                                |
| `?`                       | Keyboard shortcuts                                             |

`j`, `k`, `x`, `a`, `r`, `b`, `z` and `?` are the single-key shortcuts that the setting turns off. The shortcuts also work with a keyboard layout that is not Latin, such as Ukrainian.

### Screenshots

![The queue on desktop: the list of reports on the left, the second report active with a focus ring, and its preview with the reports, the author and the Approve, Remove and Ban buttons on the right](docs/images/queue-desktop.png)

| Remove dialog                                                                                                                                                       | Mod log                                                                                                           | Queue health                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| ![The remove dialog: the reason Spam is chosen, and the message preview fills the template with the author's name and the community](docs/images/remove-dialog.png) | ![The mod log: filters for action, moderator, dates and search above a table of actions](docs/images/mod-log.png) | ![Queue health: four numbers, reports per hour, median time to action per day and the top report reasons](docs/images/queue-health.png) |

<p>
  <img src="docs/images/tablet-item-sheet.png" width="384" alt="Tablet: the report opens in a slide-over panel on the right of the list, with the action buttons at its bottom">
  <img src="docs/images/phone-item.png" width="230" alt="Phone: the report fills the screen, with Approve, Remove and Ban in a bottom bar">
</p>

## Quality

Measured numbers; [`docs/quality.md`](docs/quality.md) has the setup of each measurement and the numbers per screen. Lighthouse ran on production on 2026-12-06 (task 12.2), the INP and coverage measurements on 2026-12-01 and 2026-12-02 (tasks 11.3 and 11.4).

| Metric              | Result                                                                                                                                                   | How it is measured                                                                                                                                                                                                                                                                                                                                 |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lighthouse, desktop | Performance 0.99–1.00, accessibility 1.00, best practices 1.00 on all four screens                                                                       | Production, the `desktop` preset, 3 runs per screen (Lighthouse 13.6.0). CI runs the same preset on a production build, with a gate of 0.95 and script budgets of 480 KB (620 KB for `/health`)                                                                                                                                                    |
| Lighthouse, mobile  | Performance 0.72–0.85, accessibility 1.00, best practices 1.00                                                                                           | Production, the Lighthouse defaults: a phone screen, simulated slow 4G and a 4× CPU slowdown. No budget                                                                                                                                                                                                                                            |
| LCP                 | 795–987 ms on desktop, 3.5–4.2 s on mobile                                                                                                               | The Lighthouse runs above                                                                                                                                                                                                                                                                                                                          |
| CLS                 | 0 in every run                                                                                                                                           | The Lighthouse runs above                                                                                                                                                                                                                                                                                                                          |
| INP                 | 48 ms for `a` on 200 selected items (the limit is 200 ms); holding `j`: median 16 ms, 48 ms with a 4× CPU slowdown                                       | Event Timing in Chromium on a production build: `bulk-perf.spec.ts` (3 runs), and `j` held for 12 to 30 auto-repeats                                                                                                                                                                                                                               |
| axe                 | No violations of the WCAG 2.2 A and AA rules                                                                                                             | `jest-axe` in the component tests and `@axe-core/playwright` (with `target-size`) in 9 of the 11 E2E specs; the other two hold the zoom, forced-colors, text-spacing, focus-ring and performance checks. A violation fails CI. The manual audit with NVDA, Narrator, zoom and forced colors is in [`docs/accessibility.md`](docs/accessibility.md) |
| Line coverage       | `shared` 100 %, `api` 88.35 %, `web` 96.49 % of all files. The gated folders: services 98.84 %, API `lib` 97.67 %, each web hook and utility 99.14–100 % | `pnpm test:coverage`; CI fails when a gated folder or file is below 80 %                                                                                                                                                                                                                                                                           |

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["Client components<br/>Queue · Mod log · Health · Reasons"]
    AC["Apollo Client cache<br/>(server state)"]
    URL["URL search params<br/>(filters, sort, item)"]
    LS["localStorage<br/>(settings)"]
    UI <--> AC
    UI <--> URL
    UI <--> LS
  end
  subgraph Vercel["Vercel project: apps/web"]
    SHELL["App Router<br/>layouts + static shells"]
    GQL["/api/graphql<br/>route handler"]
    CRON["/api/cron/reset-demo"]
    API["@modqueue/api<br/>Apollo Server · resolvers · services · Prisma"]
    GQL --> API
    CRON --> API
  end
  SHARED["@modqueue/shared<br/>Zod schemas · constants · templates"]
  DB[("PostgreSQL<br/>Neon (prod) · Docker (local)")]
  SENTRY[Sentry]
  AC -- "POST, same origin" --> GQL
  API -- "Prisma + pg adapter" --> DB
  SHARED -.-> UI
  SHARED -.-> API
  UI -. "errors, Web Vitals" .-> SENTRY
  API -. "errors" .-> SENTRY
```

The GraphQL API is a package of its own, mounted in the Next.js app as one route handler, so the app is one Vercel project on one origin. [`docs/architecture.md`](docs/architecture.md) describes the data flow and has the sequence diagram of an optimistic action and its undo.

## Tech stack

| Part                                   | Why                                                                                    |
| -------------------------------------- | -------------------------------------------------------------------------------------- |
| Next.js 16 (App Router), React 19      | Static shells, route handlers for the API and the cron job, one deployment             |
| TypeScript (strict)                    | One type system from the database to the components                                    |
| Apollo Client 4                        | A normalized cache for optimistic updates, undo and cursor pagination                  |
| Apollo Server 5, GraphQL Codegen       | A schema-first API with typed resolvers and typed documents                            |
| Prisma 7, PostgreSQL 17                | Typed queries; raw SQL for the conflict guard and the health statistics                |
| Radix UI, Tailwind CSS 4, `cva`        | Accessible behaviour from Radix, the look from our own tokens                          |
| TanStack Virtual, TanStack Table       | 10,000+ rows, only about 27 of them in the DOM; the mod log table                      |
| React Hook Form, Zod                   | Shared schemas for the remove and ban forms and the API; the forms add stricter checks |
| Recharts 3                             | Charts with a keyboard layer, code-split to the health screen                          |
| Jest, Testing Library, MSW, Playwright | Tests at every level, with axe in the component and E2E tests                          |
| Sentry, Lighthouse CI                  | Errors and Web Vitals in production; performance budgets in CI                         |
| Vercel, Neon, GitHub Actions           | Free tiers: hosting, Postgres with a branch for previews, CI                           |

### Key decisions

| ADR                                                            | Decision                                                                                                       |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| [0001](docs/adr/0001-pnpm-workspaces-monorepo.md)              | A pnpm workspaces monorepo (`apps/web`, `packages/api`, `packages/shared`), without Turborepo or Nx            |
| [0002](docs/adr/0002-graphql-api-package-mounted-in-nextjs.md) | The GraphQL API is a framework-agnostic package, mounted in Next.js as `/api/graphql`; it also runs standalone |
| [0003](docs/adr/0003-schema-first-sdl-and-codegen.md)          | Schema-first SDL with GraphQL Codegen: types flow from the database to the components                          |
| [0004](docs/adr/0004-state-without-redux.md)                   | State: the Apollo cache, the URL, a reducer and localStorage; no Redux                                         |
| [0005](docs/adr/0005-console-data-fetched-in-the-browser.md)   | The console data is loaded in the browser; the server renders shells and skeletons of a fixed size             |
| [0006](docs/adr/0006-optimistic-moderation-and-undo.md)        | Optimistic moderation with batch-based undo and conflict detection in SQL                                      |
| [0007](docs/adr/0007-keyboard-model.md)                        | Keyboard model: an ARIA listbox with roving tabindex, one shortcut registry, focus rules in a pure reducer     |
| [0008](docs/adr/0008-own-ui-kit-on-radix.md)                   | Our own UI kit on Radix primitives and Tailwind tokens                                                         |
| [0009](docs/adr/0009-polling-for-live-updates.md)              | Polling, not SSE or WebSockets, for live updates                                                               |
| [0010](docs/adr/0010-testing-pyramid.md)                       | A testing pyramid: pure functions, API integration on real Postgres, components, a few Playwright journeys     |

## State management

There is no global store. Each kind of state has one owner, so nothing is stored twice:

| State                            | Owner                               | Examples                                  |
| -------------------------------- | ----------------------------------- | ----------------------------------------- |
| Server data                      | Apollo cache                        | Queue pages, the preview, mod log, charts |
| View state that a link can share | URL search params (`useUrlState`)   | Filters, sort, the open item              |
| Queue interaction                | `queueReducer` in `useQueueState`   | The active item, the selected items       |
| Undo history                     | `useUndoStack`, in memory           | The last 20 batches, with item snapshots  |
| Preferences                      | `SettingsProvider` and localStorage | Single-key shortcuts on or off            |
| Acting moderator                 | The cookie `mq_moderator`           | Read by the API                           |

Redux or Zustand would keep a second copy of the server data next to the Apollo cache, and the copies could differ. With this split, the optimistic updates and the undo work on the cache alone, deep links work because the URL is the source of the view, and the focus rules are a pure reducer that tests cover without a browser.

## Accessibility and performance

**Accessibility**

- The queue is an ARIA listbox (`aria-multiselectable`) with a roving tabindex; each row tells its position in the whole queue (`aria-posinset`, `aria-setsize`).
- After each action the focus goes to a defined place (the next item, the first restored item, the row that was active), and a toast or a live region says what happened, once.
- The single-key shortcuts can be turned off (WCAG 2.1.4); the buttons name their shortcuts with `aria-keyshortcuts`.
- Every control has a visible focus outline that also works in forced colors, touch targets of at least 24 px (44 px in the bottom bar on a phone), and no sideways scroll at 320 px.
- Checked by hand with NVDA and Chrome, Narrator, 200 % and 400 % zoom, forced colors, reduced motion and the text spacing of WCAG 1.4.12: [`docs/accessibility.md`](docs/accessibility.md). The known limits are in the [backlog](docs/plan/backlog.md) (B3, B4 in part, B9).

**Performance**

- The queue list is virtualized: only the visible rows and 8 more above and below them are in the DOM (27 at 1280 × 800), whatever the size of the queue.
- An action changes the cache at once: one mutation and one cache transaction also for 200 items.
- Holding `j` renders 50 components per press: the two rows that change, the preview and their parents (193 before the toolbar was memoized).
- The moderation dialog loads when the browser is idle; Recharts is only in the chunks of the health screen.
- Skeletons have the size of the content they wait for, so nothing moves when the data arrives (CLS 0).
- Known limit: from about 4,600 loaded items, each new page of the queue adds long tasks, because Apollo Client reads the whole list three or four times per page (B1 in the [backlog](docs/plan/backlog.md)).

## Testing

| Level           | Tools                                | What it covers                                                                                  |
| --------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Unit and hooks  | Jest                                 | The reducer, the cache helpers, URL parsing, sort and filter matching, templates, Zod schemas   |
| API integration | Jest, PostgreSQL                     | Resolvers, services and SQL against a real database: pagination, filters, conflicts, undo rules |
| Component       | Jest, Testing Library, MSW, jest-axe | The screens: the keyboard flow, focus rules, optimistic actions, errors, and axe on each        |
| E2E             | Playwright, axe                      | A production build on desktop, tablet and phone: triage, filters, sheets, conflicts, bulk INP   |
| Performance     | Lighthouse CI, Event Timing          | Scores, LCP, CLS and script size of each screen; the INP of a bulk action                       |
| Manual          | NVDA, Narrator, browsers             | The accessibility audit and the bug bash before the release                                     |

The suite has 1,266 Jest tests (`shared` 112, `api` 206, `web` 948) and 32 Playwright tests in 11 files. Web tests use MSW, never a mocked Apollo client; API tests use a real Postgres, never a mocked Prisma; E2E tests reset a seeded database before each test. CI runs format, lint, typecheck and the tests with coverage gates, then the E2E tests and Lighthouse on a production build.

## Run locally

You need Node.js 24, pnpm 10 (through Corepack) and Docker.

```sh
corepack enable
pnpm i
cp .env.example .env
pnpm db:up        # Postgres 17 in Docker
pnpm db:migrate   # apply the migrations
pnpm db:seed      # deterministic demo data
pnpm dev          # the app on http://localhost:3000
```

Other commands:

```sh
pnpm check                    # format check, lint, typecheck and tests
pnpm --filter @modqueue/web exec playwright install chromium   # once: the browser of the E2E tests
pnpm build && pnpm test:e2e   # Playwright against a production build
pnpm dev:api                  # the API alone, with Apollo Sandbox on http://localhost:4000
pnpm build && pnpm screenshots   # the images in docs/images
```

## Project structure

```text
apps/web/          Next.js app: screens, UI kit, /api/graphql, E2E tests
packages/api/      GraphQL schema, resolvers, services, Prisma schema, seed
packages/shared/   Zod schemas, constants and templates for both sides
docs/              Architecture, quality, accessibility, AI log, plan
```

## Deployment

- **Vercel** builds `apps/web` from `main` (production) and from each pull request (preview). The build command applies the Prisma migrations first (`prisma migrate deploy`).
- **Neon** hosts PostgreSQL 17: the branch `main` for production, the branch `preview` for the previews.
- **Vercel Cron** calls `/api/cron/reset-demo` every day between 05:00 and 06:00 UTC (the free plan runs a cron job at some time in its hour), which reseeds the demo data. On the free plan a cron job runs only once a day, so a scheduled GitHub Actions job checks the demo every hour and calls the same route when fewer than 10,000 reports are pending.
- **Sentry** gets the errors of the browser and the server, with source maps, and the Web Vitals.
- **GitHub Actions** runs the checks, the E2E tests and Lighthouse CI on every pull request.

## How I built this with AI agents

I built ModQueue with Claude Code, from a written plan: [`docs/plan/`](docs/plan/README.md) splits the work into 57 tasks over 12 planned days, each with its files, its tests and a "Done when" line.

**Workflow.** Plan → one task per agent session → tests → my review → a manual check. The agent writes the code and its tests, runs `pnpm check`, checks the UI in a real browser and records the task in [`docs/ai-log.md`](docs/ai-log.md). I review the diff and try the change; the agent commits only after my approval.

**Who did what.** The agent wrote the code, the tests and the docs, and ran the checks, also with NVDA. I answered the questions that the plan left open, set up the accounts, merged every pull request, tested on a real iPhone and recorded the GIF.

**Guardrails.** The repo [`CLAUDE.md`](CLAUDE.md) (one task per session; no commit, push or merge without my approval), notes from a task to a later one, strict TypeScript with GraphQL types generated from the schema, and CI gates: lint, typecheck, tests with coverage gates, E2E tests with axe, Lighthouse.

**Review caught agent mistakes**, for example:

- 10.4: a Playwright test with a misspelled tag dropped out of the run, and the run stayed green. Now such a test fails.
- 10.1: an Undo from a toast on the mod log did not show the row as Undone. Now an undo also refreshes the cached mod log.
- 9.2: three tests clicked a button of a new toast at once and could fail on a slow computer. Now they wait for it.

**Numbers.** 13 calendar days from task 1.1 (2026-11-24) to the production release (2026-12-06). At the release the suite had 1,226 Jest and 29 Playwright tests. My review changed 7 of the 55 tasks from 1.1 to 12.3; the count leaves out the last two, 12.4 (this section) and 12.5 (the video).

## Limitations and next steps

- No sign-in: a moderator switcher in the header stands in for accounts (N15).
- The demo API is open: anyone can act as any moderator and change the demo data. Each hour a GitHub Actions job resets the demo when fewer than 10,000 reports are pending; other changes, such as edited removal reasons, last until the daily reset between 05:00 and 06:00 UTC. There is no rate limit on mutations yet (N8).
- No live updates: new reports and actions of other moderators appear after a reload (N1).
- A light theme only (N2); no bulk selection on a phone (N4).
- Mobile Lighthouse performance is 0.72–0.85 (LCP 3.5–4.2 s under simulated slow 4G); first-load JS can shrink (N16).
- The queue gets slower after about 4,600 loaded items (B1); the other known bugs are B3, B4 (in part), B6 and B9–B11.

The ordered list of the next steps is the [backlog](docs/plan/backlog.md).

## License

[MIT](LICENSE)
