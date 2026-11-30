# Notes for later tasks

What a later task must know or do. Each heading is the ID of the task that its notes are for; "General tips" applies to every task. The brackets name the task that wrote the note.

## General tips

- If an MSW update adds another dependency that ships only ES modules, the web tests fail with "Must use import to load ES Module". Add the package to `esmPackages` in `apps/web/jest.config.ts`. (from 2.1)
- `pnpm test:e2e` tests the last `pnpm build`: after a code change, build first. (from 2.2)
- If `pnpm install` warns "Ignored build scripts" for a new package, stop and ask the owner to run `pnpm approve-builds`. Do not add the package to `ignoredBuiltDependencies` by hand: pnpm then keeps the old entry in `node_modules/.modules.yaml` and repeats the warning. After the owner's choice, add the comment that says why the package needs no build. (from 2.4)
- `next.config.ts` loads the root `.env`, and Next.js does not watch that file: after a change to `.env`, restart `pnpm dev`. (from 2.5)
- `testPrisma` emits Prisma query events: count the SQL queries of an operation with `testPrisma.$on('query', …)`. A listener cannot be removed, so keep its counter in the test. Prisma batches the `findUnique` calls of one tick into one query, so a throwaway N+1 check needs another query, such as `findFirst`. (from 3.1)
- In test files, ESLint's `testing-library/render-result-naming-convention` takes a variable that holds the result of any `render…` function, also `renderTemplate`, for a render result: `const message = renderTemplate(…)` fails lint. Call the function inline. (from 3.2)
- In tests, `@typescript-eslint/no-unsafe-assignment` fails on `expect.any(…)` and `expect.objectContaining(…)` as the value of an object property (`{ batchId: expect.any(String) }`); in an array (`[expect.any(String)]`) they pass. Use `toMatchObject` with plain values, or `toHaveProperty('a.b', expect.any(String))`. (from 3.2)
- The focus ring is one global `:focus-visible` rule in `globals.css` (2 px `--focus` outline, offset 2 px). Components add no outline classes; an element that needs another offset overrides it with a utility (`-outline-offset-2`). (from 4.1)
- In Jest, a Radix RadioGroup selects an item on an arrow key only while the key is down, and Radix moves the focus in a timeout: `user.keyboard('{ArrowDown}')` moves the focus but selects nothing. Hold the key: `await user.keyboard('{ArrowDown>}')`, then `await user.keyboard('{/ArrowDown}')`. (from 4.1)
- Every `Tooltip` and `IconButton` needs a `TooltipProvider` (`components/ui/tooltip.tsx`, 400 ms delay) above it, or Radix throws. Until `renderWithProviders` has it (task 4.4), render with `{ wrapper: TooltipProvider }`. (from 4.1)
- `Dialog` and `Sheet` have an `IconButton` (Close), so they need a `TooltipProvider` too. `ToastProvider` brings its own for the Close buttons of the toasts. (from 4.2)
- In Jest, while a Radix `Dialog`, `AlertDialog` or `Sheet` is open, Radix sets `aria-hidden` on the rest of the page: `getByRole` finds an element there only with `{ hidden: true }`. After a close, Radix moves the focus in a timeout: check a focus that `onCloseAutoFocus` sets inside `waitFor`. (from 4.2)
- Radix Toast checks `event.code` for its `F8` key, and `user.keyboard('{F8}')` sends no code: press `user.keyboard('[F8]')`. Radix writes the text of a toast announcement (`role="status"`) on the next frame: check it inside `waitFor`. (from 4.2)
- `jest.mock('@/…')` fails with "Cannot find module": SWC resolves the `@/` alias only in imports, and the web Jest config has no `moduleNameMapper` for it. Give `jest.mock()` a relative path. (from 4.3)
- Codegen leaves out `apps/web/src/**/*.test.{ts,tsx}` (owner's choice in 4.3). A test that needs its own GraphQL document writes it with `gql` from `@apollo/client` and a hand-written `TypedDocumentNode` type; a feature test imports the feature's documents. (from 4.3)
- The codegen watcher of `pnpm dev` does not reload `codegen.ts`: after a change to it, restart `pnpm dev`, or the watcher keeps writing the old output into `apps/web/src/gql/`. (from 4.3)
- An MSW `graphql.query()` resolver must return a GraphQL body (TypeScript checks it). For a response that is not GraphQL, such as a 502 with text, use `http.post('/api/graphql', …)`. (from 4.3)
- `renderWithProviders` wraps the UI in `Providers` of `app/providers.tsx` (Apollo, Settings, Announcer, Toast, Tooltip): a test needs no `TooltipProvider` or `ToastProvider` of its own. Jest runs no App Router, so `usePathname()` returns `null`: a test of a component that uses it mocks it, as `app-shell.test.tsx` does (`jest.mock('next/navigation', () => ({ usePathname: () => window.location.pathname }))`). (from 4.4)
- A test that renders `AppShell` or `ModeratorSwitcher` sends the `ModeratorSwitcher` query: add an MSW handler for it (`app-shell.test.tsx` has one). (from 4.4)
- After `client.resetStore()`, the `data` of `useQuery` is `undefined` until the refetch returns. A control that keeps the focus (a menu trigger) must render from `data ?? previousData`, or it unmounts and the focus falls to `body`. (from 4.4)
- `useAnnounce()` of `components/feedback/announcer.tsx` returns `announce(message, 'polite' | 'assertive')`; a second message in the same frame replaces the first. The regions have an explicit `aria-live`, so they are read also while a Radix dialog or sheet is open. (from 4.4)
- With a `DropdownMenu` open, axe's best-practice rule `region` flags the Radix popper wrapper, which is outside the landmarks; the WCAG tags pass. `AxeBuilder` runs the best-practice rules by default: an E2E axe check with an open menu needs `.withTags([...])` or `.disableRules(['region'])`. (from 4.4)
- `next build` uses Turbopack, and Sentry wraps route handlers only in webpack builds. An error that a route handler throws reaches Sentry through `onRequestError` in `src/instrumentation.ts`, which waits for the send. A route handler that calls `captureException` by hand must also call `after(() => flush(2000))` (`after` from `next/server`), as `src/server/graphql.ts` does; else Vercel can freeze the function before the event is sent. (from 5.1)
- Report unexpected errors with `reportClientError` (browser) or through `reportError` of `src/server/graphql.ts`; both tag the event with `graphql.operation` when there is an operation name. `@sentry/nextjs` loads in Jest without a mock and sends nothing (no DSN); to check a Sentry call, mock it with a factory, as `report-client-error.test.ts` does. (from 5.1)
- In development, React StrictMode runs effects twice, and `useReportWebVitals` cannot unsubscribe: `WebVitalsReporter` gets each Web Vitals metric twice (two `console.table` pairs, two items in `window.__MODQUEUE_VITALS__`). A production build (`pnpm build`, the E2E tests) reports each metric once. (from 5.1)
- `next dev` writes route types to `apps/web/.next/dev/types/`, and `pnpm typecheck` reads them. After you delete a page (for example, a throwaway check page), typecheck fails with "Cannot find module '…/page.js'" until `next dev` starts once more and writes the types again. (from 5.2)
- `pnpm add` in `apps/web` can change the optional peer `@babel/core` of `next` and `styled-jsx` in `pnpm-lock.yaml`: task 5.1 moved it from 7.29.13 to 8.1.3, task 5.2 moved it back. Do not edit the lockfile by hand; tell the owner about these lines. (from 5.2)
- Apollo Client 4 reports a new network status (`loading`, `networkStatus`) on a later tick, after a synchronous `act` ends, and React warns "not wrapped in act(...)". Call a function that starts a request in `await act(async () => { …; await Promise.resolve(); })`. To check a state while a request is in flight (for example, `isFetchingMore`), hold the MSW response with a promise, as `hold()` of `useQueueHandler` in `use-queue.test.tsx` does. (from 5.3)
- The default MSW handlers serve `Queue` (a queue of 120 items in pages by `first` and `after`; the filter and the sort are ignored) and `QueueMeta` (three communities). `src/test/fixtures/queue.ts` builds the data with `__typename` on every object, which the Apollo cache needs and the generated types leave out. Item n has the id `content-0000n` (5 digits, so the ids sort like the numbers) and the cursor `cursor-n`, and is reported n minutes after 2026-11-01 (`OLDEST` order); odd items are posts, even items comments. `buildQueuePage(count, { after, totalCount })` stops at `totalCount` and sets `hasNextPage` from it. (from 5.3)
- TanStack Virtual in Jest: `jest.setup.ts` gives every element 800 × 600 px, so `QueueList` renders rows 0–8 plus an overscan of 8 (rows 0–16) at the top. `scrollToIndex` needs two test stubs: an `Element.prototype.scrollTo` that sets `scrollTop` and sends a `scroll` event, and a large `scrollHeight` (jsdom gives 0, and the virtualizer limits the offset to `scrollHeight - clientHeight`). `queue-list.test.tsx` has both. (from 5.4)
- `Providers` render the announcer's `status` and `alert` regions, so a page test finds several elements with `getByRole('status')` or `getByRole('alert')`. Find the message by its text, then check its role. (from 5.4)
- `react-hooks/incompatible-library` warns on `useVirtualizer` (and other APIs that React Compiler cannot memoize), and lint allows no warnings. The app does not use React Compiler: turn the rule off for that line with a reason, as `queue-list.tsx` does. (from 5.4)
- `DropdownMenu` and `Sheet` pass their `trigger` through Radix `asChild`: give them a `Button` element, or a function that returns one (`menuTrigger()` in `queue-filters.tsx`). A wrapper component gets the trigger props and must forward them, or the menu does not open. (from 6.1)
- A queue test that changes the URL and then ends leaves the `Queue` request in flight; the result arrives after the test, and React warns "not wrapped in act(...)". Wait for the new results first, for example for the count (`await screen.findByText('120 reports')`): the toolbar shows a skeleton in its place until they arrive. (from 6.1)
- A `scrollTo` stub that sends the `scroll` event at once makes TanStack Virtual call `flushSync` inside a React commit when an effect scrolls the list ("flushSync was called from inside a lifecycle method"). Send the event in a microtask and send none when the offset stays the same, as a browser does (`queue-toolbar.test.tsx`). (from 6.1)
- To test the tablet or phone layout, call `mockViewport(width)` of `src/test/viewport.ts` before the render: `matchMedia` then answers the `(width < Nrem)` queries for that width, and `resize(width)` calls the listeners; call `restore()` after the test. Without it, every query is `false`, which is the desktop layout. (from 6.2)
- The default MSW handler `ContentPreview` serves `buildContentPreview(n)` for a fixture id `content-0000n` and `null` for another id. While a `Sheet` that `?item=` opened is open, Radix hides the list: find it with `{ hidden: true }` (`item-sheet.test.tsx`). (from 6.2)
- `jsx-a11y/no-noninteractive-tabindex` reports the `tabIndex` line, not the line of the tag: put the `// eslint-disable-next-line` comment inside the tag, above `tabIndex` (`preview-pane.tsx`). (from 6.2)
- RTL's `act` returns a thenable whose `then` returns nothing: `await expect(act(() => promise)).resolves…` does not wait, and the assertion runs after the test. Wrap it in an async function (`async function finish() { return act(() => done); }`). An async function that returns the promise of a call waits for the call, so a helper that starts a call inside `act` and must return before it ends returns `{ done }` (`start` / `finish` in `use-moderation.test.tsx`). (from 7.1)
- To delay or record GraphQL requests and still use the default MSW handlers, add a pass-through `api.operation(async (info) => { …; await delay(300); })` with `server.use()` after the test's own handlers: a resolver that returns nothing passes the request on (`serve()` in `use-moderation.test.tsx`). (from 7.1)
- In Playwright, the queue listbox has no height of its own (its rows are positioned absolutely), so `getByRole('listbox').waitFor()` times out: wait for its first option. While a Radix dialog or sheet is open, a toast is `aria-hidden`: find its buttons with `includeHidden: true`; the mouse still reaches them. (from 7.2)
- In Jest, while a Radix dialog or sheet is open, the toast region is hidden, and RTL computes no accessible name for a hidden element: `getByRole('region', { name: 'Notifications (F8)', hidden: true })` finds nothing. Find a toast as a list item with `{ hidden: true }` (`queryToast` in `queue-screen.actions.test.tsx`). Before a slow check with a toast open, such as `axe`, wait for the Radix announcement (a `status` with the toast's text), or its next-frame update runs outside `act` and React warns. (from 7.3)
- `pnpm dev` once served CSS without a Tailwind class from the second of two quick edits (`w-2/5`), also after a page reload. If a new utility class has no effect in the browser, look for it in the served CSS and restart `pnpm dev`. (from 7.5)
- `focusRow` focuses a row on the next animation frame, and the listbox gives `Space` and `Enter` to the focused row. In Jest, after `j`, `k` or an arrow key, wait for the focus (`expectFocusOnRow` in `queue-screen.keyboard.test.tsx`) before such a key, or it reaches the row before. (from 8.1)
- On desktop the URL follows the active item 150 ms after each change (`?item=`, `replaceState`), also the first item after the load. A desktop test that checks `window.location.search` must leave out `item` (`filterSearch()` in `queue-toolbar.test.tsx`) or wait for it. (from 8.1)
- To test a pause in a page test, load the page with the real clock, wait until the preview shows its item, then call `jest.useFakeTimers()` and use `userEvent.setup({ delay: null })` and `act(() => jest.advanceTimersByTime(ms))` (`renderWithStoppedClock` in `queue-screen.bulk.test.tsx`). While the clock is stopped, a new preview stays on "Loading the report", whose spinner is a `status` too. (from 8.3)
- Radix clears the announcement of a toast 1 s after it shows it. `axe` on a whole page takes about as long, so that update can run outside `act`, and React warns: call `await act(async () => axe(document.body))` (`expectNoAxeViolations` in `queue-screen.triage.test.tsx`). (from 8.4)
- `announce()` with the same text as the last one is not spoken by NVDA (seen in the 8.4 check: "200 selected (max per action)" after `x`, 0 of 3). Probable cause, not proved: the region is cleared and filled again on the next frame, and Chrome reports no change. Whether the region was written again in these presses was not observed. (from 8.4)

## 2.4

- `README.md` starts the app with `pnpm --filter @modqueue/web dev`, because the root `dev` script did not exist yet. Change this line to `pnpm dev`. (from 2.3)

## 2.5

- Next.js reads `.env` files only from `apps/web/`, so the app does not see the root `.env`. Decide how `getPrisma()` gets `DATABASE_URL` locally. (from 1.4)
- The Prisma generator has `moduleFormat = "cjs"`, because Jest's CommonJS mode cannot load the ES-module runtime. Check that this CJS client works in Next.js. (from 1.5)

## 3.1

- `src/loaders.ts` already has all six loaders. `reasonCounts` counts all reports of a content, so the sum equals `reportCount`; `authorStats` counts each REMOVE action as one removal and each BAN batch as one ban; `activeBans` returns the latest ban among the bans that are permanent or not expired at `now()`. (from 2.5)
- `testPrisma` emits no query events, because `createPrismaClient` sets no `log` option. The test "a page of 50 runs ≤ 6 SQL queries" needs another way to count the queries. (from 2.5)

## 3.3

- `@modqueue/shared` has `findUnknownPlaceholders(template)`: it returns each unknown name once, without the braces. Any text between double braces is a placeholder, so `{{ username }}` (with spaces) is unknown. `zod` is already a dependency of `@modqueue/shared`. (from 3.2)

## 3.4

- A `totalCount` field resolver needs a codegen mapper for its connection type: `codegen.ts` maps `ContentConnection` to `QueueConnection` of `queue-service.ts`, which carries the filter. `src/lib/cursor.ts` has `encodeCursor`, `decodeCursor`, `invalidCursor` and `clampFirst`. (from 3.1)
- `Author.history` returns `ModAction` rows: their fields `moderator`, `content` and `author` fail until this task adds their resolvers. (from 3.1)

## 3.5

- `countQueue(ctx, null)` in `queue-service.ts` counts the visible pending items: the `pendingCount` of the summary. (from 3.1)

## 4.1

- `globals.css` removes Tailwind's own colours, text sizes, radii and shadows: `bg-white`, `text-2xl`, `rounded-xl` and `shadow-xl` give no CSS. The tokens and their utilities are in `docs/design-tokens.md`. (from 2.6)
- `@theme inline` does not put `--color-*` variables on `:root`: `var(--color-focus)` (the focus ring rule in `design.md`) is undefined at runtime. Use the utilities (`outline-focus`) or the `:root` variables (`var(--focus)`). (from 2.6)
- Check that `tailwind-merge` in `cn()` knows the custom utilities `duration-fast`, `duration-base`, `z-sticky`, `z-overlay`, `z-dropdown` and `z-toast`. If it does not, `cn('duration-fast', 'duration-base')` keeps both classes: extend its config (`extendTailwindMerge`) and test the merge. (from 2.6)

## 4.3

- Apollo Client 4 needs `graphql` as a peer dependency. Add `graphql` 16.15.0 to `@modqueue/web`, not 17 (`latest`): Apollo Server 5 needs `^16.11.0`, and the repo must keep one copy of `graphql`. (from 2.4)
- `client-preset` 7 generates types only for the operations and fragments in the documents. `@/gql/graphql` has no type for every schema type, and an enum union exists only when a document uses that enum. For enum values in UI code, use the constants of `@modqueue/shared`. (from 2.4)

## 4.4

- The four stub pages in `apps/web/src/app/(console)/` wrap their `<h1>` in `<main>`, so the axe checks find a main landmark. Remove these `<main>` elements when `AppShell` adds `main#main`. (from 1.3)
- The API compares the value of the cookie `mq_moderator` as it is, without URL decoding: write the plain username. The header `x-moderator` wins over the cookie, so the app must not send that header. (from 2.5)
- `/dev/ui` wraps its "Components" section in its own `TooltipProvider`. When `providers.tsx` adds the Tooltip provider to the root layout, remove that wrapper from `app/dev/ui/page.tsx`. (from 4.1)
- `/dev/ui` wraps its Toast example in its own `ToastProvider`. When `providers.tsx` adds the Toast provider, remove that wrapper from `app/dev/ui/page.tsx`. (from 4.2)
- The menu sheet: `Sheet` takes `title` (required), `description`, `side` (`"right"` or `"full"`), `trigger`, `footer`, `open`/`onOpenChange` and `data-hotkeys-scope`. On open, Radix focuses the first control of the body; Close is the last control. (from 4.2)
- `renderWithProviders` passes `ApolloProvider` (`lib/apollo/apollo-provider.tsx`) as the `wrapper` of `render`, so `rerender` keeps the providers. Put all providers into one wrapper component, in the order of step 1. Each render gets its own Apollo client and cache. (from 4.3)
- During server rendering, `useQuery` sends no request: Apollo Client 4 subscribes to a query only in the browser, so the server renders the loading state (`useQuery.js`, `useSyncExternalStore` server snapshot). (from 4.3)

## 5.1

- `route.test.ts`: mock `@modqueue/api` with a factory (`jest.mock('@modqueue/api', () => ({ … }))`). A plain import, `jest.mock` without a factory (automock) or `jest.requireActual` loads the real package. Its seed imports faker 10, which ships only ES modules, and the web test fails with "Must use import to load ES Module: …@faker-js/faker…". If a test needs the real package, add `@faker-js/faker` to `esmPackages` in `apps/web/jest.config.ts`. Checked with throwaway web Jest tests on 2026-11-26. (from 1.6)
- `reportError(error, { operationName })` in `src/server/graphql.ts` gets the original error of a resolver, and also a failed context (for example, the database is down) with `operationName: null`. Apollo does not log these errors, so until Sentry is connected they appear only in the responses. (from 2.5)
- `reportClientError(error: unknown, { operationName })` is in `apps/web/src/lib/monitoring/report-client-error.ts`, not in `error-link.ts` (owner's choice in 4.3): connect Sentry there. `error-link.test.ts` mocks that module, so test the Sentry call in its own test. `operationName` is `undefined` for an anonymous operation. (from 4.3)
- The three error boundaries (`app/error.tsx`, `app/(console)/error.tsx`, `app/global-error.tsx`) call `reportClientError(error, { operationName: undefined })`: Sentry in `report-client-error.ts` covers them too. (from 4.4)

## 5.3

- `useQueueSearchParams()` returns `[params, setParams]`. `toQueueVariables(params)` returns `{ first, filter, sort }`: `communities` becomes `filter.communitySlugs`, empty lists stay `[]`, and `item` is not a variable. Its return type is inferred from the string unions of `@modqueue/shared`, which match the codegen types (`enumType: 'string-literal'`). (from 5.2)
- In Jest, `useSearchParams()` returns `null`, because there is no App Router. Mock `next/navigation` as `use-url-state.test.tsx` does: `useSearchParams: () => new URLSearchParams(window.location.search)`. This mock does not re-render after a URL change (Next.js does, through its patched `history.pushState/replaceState`): change the URL, then call `rerender()`. No shared helper exists (owner's choice in 5.2). (from 5.2)

## 5.4

- Queue rows set the focus ring offset to `-2px` (`design.md`): add `-outline-offset-2` to the row. The global `:focus-visible` rule in `globals.css` gives the rest of the ring. (from 4.1)
- The shell is an app frame (owner's choice in 4.4): `main#main` (`overflow-y-auto`, `p-4 md:p-6`) is the only scroll container of the page and has a fixed height. The queue screen fills it with `h-full`; its list and preview scroll inside. (from 4.4)
- `useQueue()` returns `{ items, totalCount, hasNextPage, isLoading, isFetchingMore, error, loadMoreError, loadMore, refetch }`. `loadMoreError` (owner's choice in 5.3) is set when the next page fails, and the items stay: show it in the loader row with a Retry that calls `loadMore`. `error` comes from the first load or a `refetch`; `refetch` is the Retry of the error state. `isLoading` is true only while no data exists for the current variables (also after a filter change). `items` keeps its identity while the data does not change. `loadMore` can be called on every scroll: it does nothing while the query loads or without a next page. Without data, `totalCount` is `0`. (from 5.3)

## 6.1

- A `DropdownMenuCheckboxItem` closes the menu when it is selected (Radix default). To keep a filter menu open for several choices, call `event.preventDefault()` in its `onSelect`. `DropdownMenu` is not modal (owner's choice in 4.2): a click outside closes the menu and also reaches the control under the pointer. (from 4.2)
- `setParams(patch, { history })` of `useQueueSearchParams()` requires `history` (`'replace'` or `'push'`). It reads the URL at call time, so two calls in one event both apply. A write that gives the same URL adds no history entry. It keeps other parameters and the hash, and writes lists sorted, without duplicates and with readable commas (`reasons=OFF_TOPIC,SPAM`). A component test that clicks a filter needs a re-render after the URL change: the `next/navigation` mock of 5.2 does not re-render by itself (see the notes for 5.3). (from 5.2)
- `QUEUE_META_QUERY` (`QueueMeta`) in `graphql/queue.graphql.ts` gives `communities { id slug name }`; the default MSW handler returns Budget Travel, Home Gardening and Indie Games. To assert the request variables of a filter, record them in the handler, as `useQueueHandler().requests` in `use-queue.test.tsx` does. (from 5.3)
- `QueueScreen` puts its states in a frame (`rounded-lg border bg-surface`, `flex-1 min-h-0`) below the page's `PageHeader`: put the toolbar above that frame, inside the screen. `QueueSkeleton` has its own frame, because `page.tsx` uses it as the Suspense fallback. `QueueList` takes a `ref` (`QueueListHandle`) with `scrollToIndex`: use `scrollToIndex(0)` to scroll to the top after a filter change. The empty state already offers "Clear filters" when a reason, type, community or age filter is on (`push`, the sort stays). (from 5.4)

## 6.2

- Radix's focus trap in `Sheet` skips a scroll container without focusable content: if the body holds only text, the keyboard cannot scroll it, and axe in the browser reports `scrollable-region-focusable` (owner's choice in 4.2: `Sheet` stays as it is). If the ItemSheet body can hold only text, give the body `tabIndex={0}` and a name (a new `Sheet` prop), or make sure the body has a control. (from 4.2)
- `Sheet` passes no `onOpenAutoFocus` or `onCloseAutoFocus` yet. To focus the sheet title on open, add `onOpenAutoFocus` to `Sheet` (prevent the default, then focus the title; the title needs `tabIndex={-1}`). (from 4.2)
- `Sheet` now passes `onOpenAutoFocus` (added in 4.4 for the menu sheet: Radix skips links when it focuses the first control on open). (from 4.4)
- `ContentPreviewFields` selects `reports(first: 5)` (`id reason note createdAt`), the author's `createdAt`, `stats`, `activeBan` and `history(first: 10)` (`id type createdAt reasonTitle banDurationDays moderator { id username }`). Add fields there if the preview needs more. No fixture builder for `ContentPreview` exists yet. (from 5.3)
- No API field says who handled a content: "Approved by mod_birch" for an item that is no longer pending has no data. `Content` has no such field, and `Author.history` holds only REMOVE and BAN actions. Ask the owner before you change the API or this step. (from 5.3)
- `lib/hooks/use-media-query.ts` exists (owner's choice in 5.4): `useMediaQuery(query)` returns a boolean, and the server renders `false`. Build `use-layout-mode.ts` on it. `QueueList` uses `(width < 48rem)` for its 88 px phone rows. In Jest, `matchMedia` always returns `false` (`jest.setup.ts`); `queue-list.test.tsx` shows a mock that changes its result. (from 5.4)
- `QueueList` has no `onOpen` prop yet, because nothing in 5.4 opens an item: add it with the item sheet. A row click calls `onActivate(id)`; the click in the checkbox area calls only `onToggleSelect(id)` and keeps the focus where it was. (from 5.4)
- `QueueScreen` is a column: `QueueToolbar`, then the frame of the results (`QueueListSkeleton` while they load). The toolbar stays while the results load, so an open filter menu and the focus stay: put the desktop grid (list + preview) in place of the frame, below the toolbar. `QueueSkeleton`, the Suspense fallback of the page, has a 32 px toolbar row: keep it as high as the first toolbar row, or the list moves when the screen renders. (from 6.1)

## 6.3

- `QueueScreen` keeps `activeId` and `selectedIds` in local `useState` (owner's choice in 5.4): replace both with `useQueueState`. `QueueRow` is `memo` with primitive props, so pass stable callbacks (`onActivate`, `onToggleSelect`). Without an active item, `QueueList` makes the first row the tab stop, but shows no row as active. (from 5.4)
- When the results of other filters or another sort arrive (a filter change, Back, Forward, Clear filters of the empty state), `QueueScreen` makes the first item active (`shownViewKey` in `queue-screen.tsx`). `itemsChanged` keeps the old active id when it is still loaded, so keep this rule when the reducer replaces `setActiveId`, for example with `moveTo` `first` at that point. The test "announces the results of a filter change, makes the first item active and keeps the focus" of `queue-toolbar.test.tsx` checks it: item 3 is in both result lists. (from 6.1)
- `QueueScreen` starts `activeId` from `?item=` (owner's choice in 6.2): give the reducer the same initial state. A row click calls `activateItem`, which also opens the sheet below desktop width (it pushes `?item=`); it depends on `layoutMode`, so it changes once when the layout mode changes. (from 6.2)

## 6.4

- The API orders `id` as Postgres orders `uuid`: by bytes, which is the order of the lowercase hex strings that the API returns. In `compareQueueItems`, compare ids with `<` and `>`, not with `localeCompare`. (from 3.1)
- `QueueItemData` of `src/test/fixtures/queue.ts` is the `QueueItemFields` data with `__typename` on every object, so `cache.writeQuery` and `restoreToQueue` can store `buildQueueItem()` and `buildQueuePage()` data as they are. All fixture items have the same community and `SPAM` × 1: give the comparator and matcher tables their own values through `buildQueueItem(overrides)`. (from 5.3)

## 7.1

- `approveContent`, `removeContent` and `banAuthor` return the `results` in the order of the input ids. The `content` of a result is `null` only for `NOT_FOUND`; `handledBy` can also be `null` for `ALREADY_HANDLED` (an item without a non-undone action). (from 3.2)
- `undoModeration` gives `NOT_FOUND` for a batch that is already undone, also when a parallel undo of the same batch won: handle it like `UNDO_EXPIRED` and `FORBIDDEN`. `restored` has no defined order and holds only the items that still had the status that the batch set. (from 3.2)
- `readQueueItems` returns the cache objects with `__typename` on every object (`Content`, `ReasonCount`, `Community`, `Author`), and `restoreToQueue` needs these names to store an item, but `QueueItemFieldsFragment` does not declare them. Build the optimistic undo items with a spread (`{ ...snapshot, status: 'PENDING' }`), not from picked fields. `readQueueItems` leaves out an id whose `QueueItemFields` data is not complete, so take the snapshots before the mutation, while the item is in a list. `restoreToQueue` does not check the status: give it pending items. (from 6.4)

## 7.2

- The action slot is the `actions` prop of `PreviewPane` in all three layouts (owner's choice in 6.2): the pane renders it in its footer, inside a `fieldset` that is `disabled` while the item is not `PENDING`, so the buttons need no state of their own. The preview scrolls itself, so on phone its footer is the bottom bar of the full-screen sheet; do not use the `footer` of `Sheet` for it. `ItemSheet` has no `actions` prop yet: pass it through to its `PreviewPane`. (from 6.2)
- The open sheet shows `params.item ?? activeId`. To show the next item after an action, write the next id with `setParams({ item }, { history: 'replace' })` (a push would make Back show the handled item); to close it, call the `closeItem()` of `queue-screen.tsx`, which goes back when the screen pushed the entry. (from 6.2)
- `useQueueState(items, initialActiveId)` returns `{ activeId, selectedIds, ids, dispatch }`; `ids` is the loaded order. Dispatch `removeItems` with these `ids` before `moderation.*` runs: its optimistic response removes the items from the cache at once, and `ids` must be the order before the removal. `getNextActiveId(ids, removed, activeId)` gives the next active id without a dispatch (for the sheet). An active item that is not removed stays active; a removed active item that is not loaded (a link) gives the first remaining item. `restoreItems` makes the first restored id active and keeps the selection. (from 6.3)
- `useQueueState` dispatches `itemsChanged` during the render in which `items` change, not in an effect: no frame shows an active id that left the list. An active id that leaves the list gives its place to the item now at its old index, else to the last item (owner's choice in 6.3). (from 6.3)
- `QueueScreen` shows the empty state "Queue is clear" when `items` is empty, also while `hasNextPage` is true, so `QueueList` does not mount, and its loader row, which loads the next page, does not render. After an action on every loaded item, the screen says "Queue is clear" while more items wait on the server. `removeFromQueue` sets `pageInfo.endCursor` of each list that it changes to its last remaining edge with a cursor (`''` when none); a `fetchMore` with `after: ''` gets the first page and replaces the list. (from 6.4)
- `useModeration({ queueVariables })` returns a memoized `{ approve(ids), remove(ids, values), ban(ids, values), undoLast(), canUndo }`. The promises never reject: they give `{ ok: true, batchId, results }` or `{ ok: false, error }` (`undoLast`: `{ ok: true, restoredIds }`, `{ ok: false, error }` or `null` for an empty stack), and the hook shows every toast itself. The optimistic response sets the status of the items (`APPROVED` / `REMOVED`) at once, so the preview footer `fieldset` of the active item is disabled until the screen shows the next item. (from 7.1)
- The Undo of a success toast undoes the batch of that toast, not the newest one (owner's choice in 7.1); `z` (`undoLast`) undoes the newest. The undo stack lives in the hook of the screen, so it is lost when the moderator opens another page (owner's choice in 7.1). (from 7.1)

## 7.3

- The default MSW handlers serve the four mutations: a fixture id (`content-0000n`) is `APPLIED`, another id is `NOT_FOUND`; the batch id names the applied ids (`batch:content-00001,content-00002`, `null` when nothing applied), and `UndoModeration` of such a batch returns its fixture items as pending. `buildModerationPayload(ids, status)` and `buildUndoPayload(batchId)` of `src/test/fixtures/queue.ts` build these payloads for a test's own handler. (from 7.1)
- Toast texts of `useModeration`: success "Approved" / "Approved 3 items" / "Removed 2 items" / "Banned user_3" / "Banned 2 authors" with "Press Z to undo." (shortcuts off: "Select Undo to revert.") and Undo; warning "2 items were already handled by mod_birch."; error "Couldn't approve 1 item." + "It's back in the queue." with Retry; undo "Undone" + "1 item is back in the queue."; undo errors `Couldn't undo "Approved".` + the reason (Retry only for a network or unexpected error). (from 7.1)
- `runCommand('approve', ids)` of `queue-screen.tsx` serves both bars: the preview footer (the inline preview on desktop, the sheet below it) approves the item that it shows, the bulk bar (the group "Bulk actions") the selection in list order. Both have an Approve button: query inside the group or the preview. Select rows with the `queue-row-checkbox` test id; `bulk-bar.test.tsx` serves a whole queue in one page (`serveWholeQueue(size)`). (from 7.2)
- While the bulk bar shows, the count ("120 reports") and the filters stay in the DOM (CSS hides them from md), so jsdom still finds them. After an action in the sheet, `sheetSwap` shows the next item before `?item=` changes; the Jest mock of `useSearchParams` reads the URL at each render, so a test sees the next item at the render after the click. (from 7.2)

## 7.4

- `useSettings()` of `features/settings/use-settings.ts` returns `{ shortcutsEnabled, theme, updateSettings(patch) }`; the settings are saved in localStorage under `modqueue:settings`. (from 4.4)
- `action-bar.tsx` writes the `aria-keyshortcuts` values `A`, `R` and `B` itself (the form of the WAI-ARIA 1.2 examples: an uppercase letter; `Escape` for `Esc`) and leaves them out while shortcuts are off: make the registry their source. The bulk bar uses the same `ActionBar`. (from 7.2)

## 7.5

- `SettingsMenu` is a `DropdownMenu` with one `DropdownMenuCheckboxItem` "Single-key shortcuts" (owner's choice in 4.4); add the item that opens the dialog there. The item closes the menu when it is selected (Radix default). (from 4.4)
- At 320 px the header has about 10 px free. A header button "Keyboard shortcuts" next to the switcher must be an `IconButton` (32 px), and the switcher then cuts "mod_aurora" with an ellipsis; check the header at 320 px. (from 4.4)
- `useHotkeys({ help: … })` opens the dialog on `?`; `help` is single-key, so the setting turns it off. The hook ignores keys inside a `[role="dialog"]` without `data-hotkeys-scope="queue"`, so `?` does nothing while the shortcuts dialog is open. Each `useHotkeys` call adds its own `keydown` listener and does not call `preventDefault`. (from 7.4)
- `SHORTCUTS` entries are `{ id, keys, label, group, singleKey }`; `keys` are `KeyboardEvent.key` values (`'j'`, `'?'`, `'ArrowDown'`, `' '`, `'Escape'`; the dialog row has `'Control+Enter'` and `'Meta+Enter'`), so the dialog needs its own display names (↓, Space, Esc, Ctrl/⌘ + Enter). `j` and `k` are two entries (owner's choice in 7.4); the groups are `navigation`, `selection`, `actions` and `general`. `getAriaKeyShortcuts('help')` gives `Shift+/`, because WAI-ARIA names the key that types `?`. `ShortcutHint` takes only single-key ids and renders nothing while shortcuts are off. (from 7.4)

## 8.1

- `QueueList` (`components/queue-list.tsx`) renders `div[role=listbox]` inside its own scroll container; the rows are absolutely positioned `role="option"` elements with the id `queue-row-<id>`. Put the listbox `onKeyDown` on that `div`: the rows have an ESLint exception that says the listbox handles their keys. `ref.scrollToIndex(index, options)` is the `QueueListHandle`. The tab-stop row (the active one, else the first) always stays rendered through `rangeExtractor`, also when it is scrolled away. The loader row is outside the listbox. (from 5.4)
- `QueueList` calls `onLoadMore` itself when one of the last 10 loaded items renders (also after `End` or `j` near the end) and not after a failed page (`loadMoreFailed`). It reacts to a change of the items, not to a new `onLoadMore`: Apollo ends a failed page before `loadMoreError` is set. (from 5.4)
- The inline preview is `PreviewPane` in a focusable scroll region "Preview" (`tabIndex={0}`); its heading is the first `h2` inside it, without `tabIndex`: give it `tabIndex={-1}` for `Enter`. `PreviewPane` remounts for each item (`key={activeId}`). (from 6.2)
- Only the sheet (tablet and phone) writes `?item=` in 6.2. On desktop a `?item=` from a link stays after another row is clicked, and a resize to tablet then opens the sheet for the item of the URL: mirroring the active item to the URL fixes both. Below desktop the URL already holds the open item: mirror only on desktop. (from 6.2)
- `move` and `moveTo` take the `ids` of `useQueueState`. `move` stops at the ends; without an active item, or with an active item that is not loaded, it goes to the first item. `moveTo` on an empty list sets no active item. (from 6.3)
- A link to an item that is not loaded keeps that item active, also after the list loads (owner's choice in 6.3): the desktop preview shows it, no row is highlighted, and the first row is the tab stop. Without `?item=`, the first item becomes active when the queue loads. (from 6.3)
- The item sheet traps the focus, and while it is open Radix hides the toast from screen readers: after an action in the sheet, the keyboard reaches the toast's Undo only after `Esc` and `F8`. `z` must work inside the sheet (`data-hotkeys-scope="queue"`) (owner's choice in 7.2). (from 7.2)
- The `useHotkeys` ids of the queue are `next` (j), `previous` (k), `toggleSelect` (x), `approve`, `remove`, `ban` and `undo`; only `next` and `previous` repeat while the key is held. `listNavigation`, `listToggleSelect`, `open` and `escape` are listbox keys: they are in the registry for the help dialog, so handle them in the listbox `onKeyDown`. The hook skips an event that a component has already prevented, and keys inside a menu (owner's choice in 7.4). (from 7.4)
- `AppShell` opens the shortcuts dialog on `?` with its own `useHotkeys({ help })`: `use-queue-shortcuts.ts` must not handle `help`. (from 7.5)

## 8.2

- `EmptyState` gives its heading `tabIndex={-1}`: the queue's empty-state heading "Queue is clear" (level 2) is the focus target when the queue becomes empty. (from 5.4)
- Clear filters of the empty state goes away after the click, and the focus falls to `body`. The chips and Clear all of the toolbar move the focus themselves (`FilterChips`): `focusFilters()` of `queue-toolbar.tsx` focuses the first visible filter control (Reason from `md`, Filters below). (from 6.1)
- Undo puts the items back into the list at once, from the snapshots of the batch, but `undoLast()` resolves only after the response, with `restoredIds`. The hook shows the toast "Undone" + "1 item is back in the queue.", so do not announce the undo again through the Announcer. A failed action or undo shows an error toast and changes no focus. (from 7.1)
- After an action the focused button unmounts and the focus falls to `body`: the desktop preview remounts for the next item (`key={activeId}`), the bulk bar goes away with its buttons, and the sheet closes after the last item. `runCommand` computes the next active id with `getNextActiveId` before `removeItems`. Clear of the bulk bar already moves the focus to the select-all checkbox (`selectAllRef` in `queue-screen.tsx`). (from 7.2)
- `focusRow(id)` of `useFocusRow` (in `queue-screen.tsx`) scrolls the list to the row and focuses it on a later frame (at most 10 tries); a new call stops the older wait. `navigate(action)` gets the next active id from the pure `queueReducer` before the dispatch. While the sheet is open, `j` and `k` replace `?item=` and leave the focus in the sheet (owner's choice in 8.1): when the focus was inside the preview pane, the pane remounts for the next item and Radix moves the focus to the sheet container, as after an action in the sheet. (from 8.1)

## 8.3

- `selectAll(ids, limit)` replaces the selection with the first `limit` ids. When those ids are all selected already, it clears the whole selection, also the ids beyond the limit. (from 6.3)
- The select-all checkbox is `SelectAllCheckbox` of `bulk-bar.tsx` (`selectAll` with `MAX_BULK_IDS`); the count "12 selected" is in `BulkBar`, the place for "200 selected (max per action)". Row clicks can still select more than 200 items: the API then rejects the bulk approve, and the error toast offers a Retry that fails again. (from 7.2)
- Below md, CSS hides the row checkbox area, the select-all checkbox and the bulk bar: phone has no bulk selection (owner's choice in 7.2, backlog N4). If `x` and `Space` select on phone, nothing there shows the selection. (from 7.2)
- `a` approves only `currentId` (`use-queue-shortcuts.ts`: the item of the open sheet, else the active item): add the selection there. The listbox `onKeyDown` of `queue-list.tsx` has no `Escape` case yet. `toggleSelect` of `queue-screen.tsx` ignores `x`, `Space` and the row checkbox on phone (owner's choice in 8.1). (from 8.1)
- `runCommand` of `queue-screen.tsx` already moves the focus after a bulk action (to the item of `getNextActiveId`, or to the empty-state heading), so `a` on the selection needs no focus code. The root of `BulkBar` has `data-queue-region`: keep it, or `canMoveFocus()` does not let an undo move the focus from the bulk bar. (from 8.2)

## 8.4

- NVDA check: while the item sheet is open, Radix sets `aria-hidden` on the toast region. Check that the toast after an action in the sheet is spoken, and that `z` undoes there (owner's choice in 7.2). (from 7.2)
- `?` opens the shortcuts dialog only when the test renders `AppShell`, which owns the `help` handler; `QueueScreen` alone ignores `?`. After `Esc`, the focus returns to the element that had it when `?` was pressed (owner's choice in 7.5); Radix moves it in a timeout, so check it inside `waitFor`. The dialog and the header button both have the name "Keyboard shortcuts"; a test that renders `AppShell` needs the `ModeratorSwitcher` handler and the `usePathname` mock (`shortcuts-dialog.test.tsx`). (from 7.5)
- `z` moves the focus only after the response (`undoLast()` resolves then), and only when the focus has not moved since `z` (or fell to `body`). In the triage test, wait for the focus on the restored row (`expectFocusOnRow` of `queue-screen.focus.test.tsx`) before the next key. The Undo button of a toast moves no focus: the toast is outside the queue region. (from 8.2)
- NVDA check: in the open item sheet, after an action, `z`, `j` or `k`, a focus that was inside the preview goes to the heading of the item that the sheet now shows (owner's choice in 8.2); the sheet title and Close keep the focus. Check that the heading is read once. (from 8.2)
- While a toast is open, the first `Esc` closes the toast, not the item sheet: Radix Toast is the top dismissable layer and closes on `Esc` when the focus is outside it. The second `Esc` closes the sheet (seen in the 8.2 browser check). The triage test and the day's demo must take this into account. (from 8.2)
- The size of the selection ("1 selected") is in the polite live region 500 ms after the last `x`, so `getByText('1 selected')` then finds the bulk bar and the region: look inside the group "Bulk actions". `a` within the 500 ms cancels the announcement. The check with shortcuts off can use `Esc`: it clears the selection also then. (from 8.3)
- One `Esc` in the queue while a toast is open closes the toast and clears the selection (Radix Toast does not prevent the key). A focused toast (`F8`) keeps `Esc` for itself. (from 8.3)
- NVDA check: after `x` the row says "selected" / "not selected" and then the announcer says the count; check that this is not too much, and that "200 selected (max per action)" is read when `x` cannot select one more item. (from 8.3)

## 9.1

- `removeInputSchema` and `banInputSchema` turn a missing, null or blank `messageToUser` into `null`. `banInputSchema` requires `durationDays` (`null` = permanent): `toBanInput` must always set it. (from 3.2)
- `useModeration` spreads the values into the mutation input (`{ contentIds, ...values }`): `toRemoveInput` / `toBanInput` must give only the fields of `RemoveInput` / `BanInput`. (from 7.1)

## 9.2

- `message-preview.tsx`: fill `{{duration}}` with `formatBanDuration(durationDays)` of `@modqueue/shared` only in ban mode, as the API does. In remove mode the API leaves `{{duration}}` as it is. `{{community}}` is the community name, `{{reason}}` the title of the removal reason. (from 3.2)
- `Dialog` renders `footer` outside its `children`: a submit button in the footer needs `form={formId}` of the form in the body. `Dialog` passes `onCloseAutoFocus` through, so `focusAfterDialog` runs there after `event.preventDefault()`. On open, Radix focuses the first control of the body; the Close button is the last control. (from 4.2)
- Remove… and Ban… of `action-bar.tsx` are `aria-disabled` with the tooltip "Available after task 9.2": remove both, give `ActionBar` the handlers, and extend `runCommand` of `queue-screen.tsx`, which takes only `'approve'`. (from 7.2)
- The toasts (bottom right from md, `components/ui/toast.tsx`) cover Remove… and Ban… of the preview footer at 1024–1280 px and on tablet for the 5 s of a toast: move the toasts above the footer (owner's choice in 7.2). On phone they sit above the bottom bar. (from 7.2)
- The registry entry `submit` (`Control+Enter`, `Meta+Enter`) is for the help dialog only: `useHotkeys` ignores keys with Ctrl or Meta and keys inside a dialog without `data-hotkeys-scope="queue"`, so the moderation dialog handles `Ctrl/⌘ + Enter` itself. (from 7.4)
- `r` and `b` have no handlers yet: add `remove` and `ban` to `useQueueShortcuts` (`use-queue-shortcuts.ts`); they act on `currentId`, as `a` does. (from 8.1)
- `focusAfterDialog(nextId)` of the plan is `focusItem(nextId)` of `useFocusRow` (owner's choice in 8.2): the row of the item, or the empty-state heading for `null`. Call it in `onCloseAutoFocus` after `event.preventDefault()`; for a cancel, call `focusRow(activeId)`. `focusItem` moves the focus without a check. `runCommand` also sets `pendingFocusRef` while the sheet is closed, but its effect moves the focus only from the queue region or `body` (`canMoveFocus()`): while the dialog has the focus, it does nothing, and `onCloseAutoFocus` decides. (from 8.2)
- `r` and `b` act on the selection like `a` (`selectedIds` of `useQueueShortcuts`, else `currentId`); the note of 8.1 that names only `currentId` is out of date. `selectedIds` is `bulkIds` of `queue-screen.tsx`: in list order, at most 200, empty on phone. `runCommand` calls `setSelectionChanges(0)`, so the count is not announced after an action. While items are selected, `hasShortcuts={false}` takes `aria-keyshortcuts` from the preview and sheet buttons, which still act on their own item. (from 8.3)
- NVDA check of 8.4: the item sheet and the shortcuts dialog open in browse mode, where letters do not reach the app; in the list (focus mode) NVDA takes the first `Esc`. Check the `Esc` and the focus return of the moderation dialog in NVDA too. (from 8.4)
- Fix these two defects of the NVDA check of 8.4 first, before the dialog: the toasts of remove and ban take the same path. Results: [`docs/accessibility.md`](../docs/accessibility.md#queue-nvda--chrome-task-84), checks 5, 7, 9, 12, 17, 18, 21. Propose a commit of its own for the fixes. (1) NVDA does not speak the "Approved" toast (0 of 13), nor "Undone" after the Undo button of a toast (0 of 2); "Undone" after `z` is spoken (11 of 11). Probable cause, not proved: Radix mounts an empty live region and fills it two frames later, right after the focus moves; this does not explain the 11 of 11. Try first: a permanent `aria-live="polite"` element as `announcerContainer` of `ToastPrimitive.Provider` (`components/ui/toast.tsx`); Radix puts its own live region inside, so check that the text is spoken once. The other way, through `announcer.tsx`, departs from `architecture.md` ("Focus and announcement rules") and can speak the text twice: ask the owner first. (2) NVDA does not speak the repeated "200 selected (max per action)" (the note in General tips). Try first: two regions in turns in `announcer.tsx`; else a pause of about 200 ms instead of one frame. `queue-screen.triage.test.tsx` expects each announcement in exactly one live region. Jest cannot prove either fix: write "fixed, not checked with NVDA" into `docs/accessibility.md`; the repeat test is in the notes of 9.4. (from 8.4)
- `formDefaults(mode)`: give `removalReasonId` the default `''` (`undefined` shows Zod's own text) and `duration` a valid default (the plan names none). While one of them is `undefined`, Zod skips `superRefine`, so the message and `confirmPermanent` errors do not show. (from 9.1)
- `moderationFormSchema` ignores `messageToUser` while `notifyUser` is false, and `toRemoveInput` / `toBanInput` send `null` then: the Textarea can unmount and keep the edited text (no `shouldUnregister`). In remove mode `{{duration}}` passes the schema, and the API leaves it in the text. (from 9.1)
- `moderation.remove` / `moderation.ban` take the parsed form values, with `action`. They do not validate them: pass the values of `handleSubmit`, which `zodResolver` has trimmed. `MAX_MESSAGE_LENGTH` (1000) is not exported; export it for the character counter. (from 9.1)

## 9.3

- `removalReasonSchema` trims `title` and `messageTemplate`, so its input and output types differ: with `zodResolver`, send the parsed (trimmed) values. The API returns `fieldErrors` with the keys `title` and `messageTemplate`: map them to the form fields with `setError`. `updateRemovalReason` and `archiveRemovalReason` give `NOT_FOUND` for an unknown id; archiving an archived reason returns it unchanged. New reasons go to the end of the list (highest `sortOrder` + 1). (from 3.3)
- `AlertDialog` takes `confirmLabel`, `confirmVariant` (`"danger"` for archive) and `onConfirm`; Cancel is built in. The confirm button always closes the dialog, so an archive error must show as a toast. (from 4.2)

## 9.4

- Fix the rest of the findings of the NVDA check of 8.4. Results: [`docs/accessibility.md`](../docs/accessibility.md#queue-nvda--chrome-task-84), checks 17 and 19 and "Known behaviour". (1) "Showing 499 reports" is spoken for 500 after an approve and an undo under filters and then "Clear all". By the code, not reproduced: `removeFromQueue` lowers the count of every stored list, `restoreToQueue` raises only the list of the current variables (plan of 6.4), and the count is announced before the network answers. Announce it after the answer; a change of `restoreToQueue` departs from the plan: ask the owner first. (2) After `z` from "Queue is clear", NVDA says "Queue · ModQueue document" first, because the focus is on `body` for a moment. Low priority; no solution is known yet. (3) NVDA joins words of the preview ("CommentBudget TravelKamron88", "Rule break2"): put `{' '}` between the elements in `preview-pane.tsx` and `report-summary.tsx`. (4) Add a line to the shortcuts dialog that NVDA needs `NVDA+Space` where the single keys do nothing; the owner approves the text. (5) "Report details" is spoken 4 times when the item sheet opens. Ask the owner first: the idea is to focus the heading of the item and not the title of the sheet (`focusTitleOnOpen`). (from 8.4)
- When the fixes of 9.2 and 9.4 are in, ask the owner in the report of 9.4 for a second NVDA + Chrome test: all 23 checks of the checklist, and the cases that it does not have ("Clear all" of the filters, the Undo button of a toast, a remove and a ban toast). The owner starts NVDA (log level Input/output) and does not use the computer for about 30 minutes; the notes of 11.5 say how the first test was done. Do not call a defect fixed in `docs/accessibility.md` before this test. A fix that is not done in 9.4 moves the request to the task that does it, at the latest 11.5. (from 8.4)
- Not defects of the app, no fix: the letters that NVDA keeps in browse mode, the first `Esc` that NVDA takes in the list, `Enter` in browse mode at the NVDA cursor, the dialog that NVDA reads by itself, the whole preview that `Tab` to the region reads, the two `Tab` presses to Undo after `F8`, "Reason menu" spoken two times. (from 8.4)

## 10.1

- `modLog` filters `from <= createdAt < to`: `from` is inclusive, `to` exclusive. For a date range from `<input type="date">`, send the start of the first day as `from` and the start of the day after the last day as `to`. (from 3.4)
- `filter.search` is trimmed; a blank search filters nothing. Over 100 characters after trimming gives `BAD_USER_INPUT` with `fieldErrors['filter.search']`, so give the input `maxLength={100}`. `%`, `_` and `\` are plain characters. (from 3.4)
- An action evicts the cached `modLog` and `queueHealth` with its response; an undo evicts nothing (as in the plan of 7.1), so after an undo a cached mod log shows the batch without "Undone" until its refetch returns. (from 7.1)

## 10.2

- `reportsPerHour(hours)` returns exactly `hours` UTC buckets, oldest first; the last bucket is the current hour and is incomplete, so a lower last value is not a drop. `medianTimeToAction(days)` returns exactly `days` UTC days that end with today (also incomplete); `topReasons(days)` counts the same days. The API clamps `hours` to 1..168, `days` to 1..30 and `limit` to 1..10. Each `QueueHealth` field is a field resolver, so a query for `summary` alone runs no chart queries. (from 3.5)

## 10.3

- `main-nav.tsx` renders each link as icon + label: the badge goes after the label (`ml-auto` puts it at the right edge of the sidebar). `MainNav` renders twice: in the bar and sidebar (`variant="shell"`) and in the phone menu sheet (`variant="sheet"`), so the badge shows in both. (from 4.4)

## 10.4

- `route.test.ts`: mock `@modqueue/api` with a factory (`jest.mock('@modqueue/api', () => ({ … }))`). A plain import, `jest.mock` without a factory (automock) or `jest.requireActual` loads the real package. Its seed imports faker 10, which ships only ES modules, and the web test fails with "Must use import to load ES Module: …@faker-js/faker…". If a test needs the real package, add `@faker-js/faker` to `esmPackages` in `apps/web/jest.config.ts`. Checked with throwaway web Jest tests on 2026-11-26. (from 1.6)

## 10.5

- In Playwright, the queue `listbox` counts as hidden: its rows are absolutely positioned, so it has no height. Wait for `getByRole('option')`, not for the listbox. The filter menus are buttons named Reason, Type, Community, Age and "Sort: Oldest first" (the current sort); their items are `menuitemcheckbox` and `menuitemradio`. The chips are buttons "Remove filter: Spam" in the list "Active filters", next to Clear all. Below `md`, the button Filters opens the dialog "Filters" with Apply. (from 6.1)

## 11.3

- `next.config.ts` exports `withSentryConfig(nextConfig, …)`: wrap the bundle analyzer inside it, `withSentryConfig(withBundleAnalyzer(nextConfig), …)`. The browser SDK (`src/instrumentation-client.ts`) has `browserTracingIntegration` and no Replay, and it is part of the first-load JS of every page. (from 5.1)
- Scroll profile (owner's choice in 5.4): from about 4,600 loaded queue items on, each page load gives long tasks over 50 ms (about 200 ms at 6,000, up to 530 ms at 7,000), because Apollo reads the whole merged `queue` list two times per page (`diff` → `executeSubSelectedArray`, with the `read` of `relayStylePagination`). The virtualized list itself has none. Find out where the second read comes from and remove it, then measure again and update `docs/quality.md`. Pages that are stored apart in the cache would scale, but break the single-list design of the 6.4 cache helpers: ask the owner first. In a production build the method names in a CPU profile stay readable (`diff`, `readField`). (from 5.4)

## 11.4

- Coverage thresholds apply only when `COVERAGE_THRESHOLDS=1` (all three Jest configs). Set it for `pnpm test:coverage` in CI. (from 1.5, 2.1)
- An enforced run fails when a threshold path matches no files ("Coverage data for ./src/\*\*/hooks/\*\* was not found"). In `apps/web`, a glob threshold applies to each matching file. (from 1.5, 2.1)

## 11.5

- `docs/accessibility.md` has the NVDA checklist of the queue from 8.4, with its results. Run it again for the queue, and add the other screens; a line that says "not run" has no result yet. (from 8.4)
- How the 8.4 NVDA check was done: keys through the Windows input queue (SendInput with VK codes, a check of the foreground window before each key; keys sent over CDP do not reach NVDA), speech from the "Speaking" lines of `%TEMP%\nvda.log` (log level Input/output), the DOM state read through the DevTools port of a separate Chrome (`--user-data-dir`). `z` and the single keys do nothing in browse mode: use `NVDA+Space` there. (from 8.4)
- The second NVDA + Chrome test of the queue is requested in 9.4. If its result or a fix of the notes of 9.2 and 9.4 is still open, do it here: this is the last task for it. (from 8.4)

## 12.2

- Sentry gets the Web Vitals only as measurements of the sampled page loads (`tracesSampleRate` 0.2 in production), so a few visits may show none. An ad blocker in the checking browser can block the requests to `*.ingest.sentry.io`: check with it turned off. (from 5.1)
