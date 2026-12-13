# Nice-to-have backlog

Take items in this order, only when the day's Must tasks meet their Definition of Done, or on a reserve day ([schedule.md](schedule.md)). Each item follows the task Definition of Done in [conventions.md](conventions.md).

| ID | Item | Estimate | Depends on | Done when |
|---|---|---|---|---|
| N1 | **Live updates.** Query `queueUpdates(since, filter): { newCount, handledElsewhere: [ID!]!, serverTime }` polled every 15 s (paused while the tab is hidden). New items come from the time-released reports ([api.md](api.md)), so the banner works on the live demo without a traffic simulator. A "12 new reports, Show" banner in a reserved slot (no layout shift); Show refetches from the top and announces it. Items handled by other moderators are removed from the cache; if the active one is removed, focus moves to the next item and it is announced. Demo tool (only with `DEMO_TOOLS_ENABLED=1`): "Another moderator handles 3 items". E2E `live-updates.spec.ts` checks the banner and that CLS stays 0. | 3 h | 7.1, 8.2 | The banner appears without layout shift; conflicts handled |
| N2 | **Dark mode.** Dark token values, `prefers-color-scheme` as the default, a theme toggle (system / light / dark) in Settings, an inline no-flash script in `<head>`, chart colours, the contrast table for dark. | 1.5 h | 2.6, 10.2 | axe and the contrast table pass in both themes |
| N3 | **Streaming SSR of the first queue page** (only if the LCP gate fails): `@apollo/client-integration-nextjs`, `PreloadQuery` in the page with an in-process `SchemaLink` (server-only), `useSuspenseQuery` on the client. | 3 h | 11.3 | LHCI LCP gate passes |
| N4 | Phone bulk selection: a "Select" mode toggle in the toolbar, like Mail's Edit mode. | 1.5 h | 8.3 | E2E on phone |
| N5 | Playwright visual regression: screenshots of 4 screens × 3 viewports, committed baselines. | 1.5 h | 11.2 | Runs in CI |
| N6 | Storybook for `components/ui`, deployed as a static site. | 3 h | 4.2 | Public Storybook link in the README |
| N7 | Standalone API: Dockerfile for `@modqueue/api` + a compose service. | 1.5 h | 2.5 | `docker compose up` serves Sandbox |
| N8 | GraphQL hardening: depth limit (8), alias limit, simple rate limit on mutations. The depth limit (8) and the alias limit (5) are done (review fixes, 2026-12-12, `packages/api/src/lib/query-limits.ts`); the rate limit is open. | 1.5 h | 2.5 | Integration tests |
| N9 | Neon branch per preview deployment through the Vercel–Neon integration. | 1 h | 5.1 | Each PR has its own database |
| N10 | Density A/B test (compact vs comfortable) through `useFlag()`, without flicker, measured by time to action. | 3 h | 7.2 | Variant stored and visible in Health |
| N11 | Analytics: client events + Web Vitals stored in Postgres, with a metrics panel. | 3 h | 10.2 | Panel shows real data |
| N12 | Mod log row virtualization. | 1.5 h | 10.1 | ≤ 60 rows in the DOM |
| N13 | Reason editor: "Insert placeholder" buttons + drag-free reordering (up/down buttons). | 1 h | 9.3 | Tests |
| N14 | Pre-commit hooks (`simple-git-hooks` + `lint-staged`) and `knip` for unused code. | 0.5 h | 1.2 | Runs on commit |
| N15 | Auth.js with GitHub sign-in and roles (moderator / admin). Post-v1. | 4 h+ | all | — |
| N16 | Less first-load JS on `/queue`: Zod is in the first load through `use-url-state.ts` and the schemas of `@modqueue/shared` (32.8 KB compressed), Sentry is about 49 KB ([quality.md](../quality.md), "Bundle sizes"). | 2 h | 11.3 | A smaller first load, measured with the Next.js analyzer; the LHCI script budgets lowered to match |

Bugs deferred from the bug bash (task 12.1) are added below this table with the IDs B1, B2, ….

| ID | Bug | Where | Severity | Found in |
|---|---|---|---|---|
| B1 | A page load gets slower as the moderator loads more items: from about 4,600 loaded items each page adds long tasks (51 ms at 4,600, up to 285 ms at 6,000), because Apollo Client 4.3.8 reads the whole `queue` list three or four times per page. A fix stores the pages apart or limits the loaded items ([quality.md](../quality.md), "Queue scroll profile, second look"). | Queue list | minor | 5.4, 11.3 |
| B2 | Narrator scan mode keeps the letters that are its own keys, such as `b`, so the shortcut does not reach the app. The shortcuts dialog tells only NVDA users how to pass the keys through (NVDA + Space); the Narrator key + Space turns scan mode off. | Shortcuts dialog | minor | 11.5 |
| B3 | The error below To is not spoken when it appears (the count "0 actions" is); it is read only as the description of To when the focus is in the field. | Mod log filters | minor | 11.5 |
| B4 | Under the text spacing of WCAG 1.4.12, the native date fields and the Moderator select cut their text. | Mod log filters | minor | 11.5 |
| B5 | The date picker button of From and To has the focus ring of Chrome, not the outline of the app. | Mod log filters | minor | 11.5 |
| B6 | The acting moderator is one cookie for the whole browser: after a switch in one tab, another tab still names the old moderator in its header but acts as the new one. A fix reloads the data of the other tabs on the switch (a `storage` or `BroadcastChannel` message). | Header | minor | 12.1 |
| B7 | `z` with nothing to undo does nothing and says nothing, for example after a moderator switch, which clears the undo stack. A fix announces "Nothing to undo." | Queue | minor | 12.1 |
| B8 | On a phone the toast says "Press Z to undo.", but a phone has no Z key; the Undo button of the toast works. A fix chooses the text by the input of the device. Fixed in the review fixes (2026-12-13): the phone layout says "Select Undo to revert."; a phone turned sideways gets the tablet layout (from 768 px) and still the Z hint. | Toasts on a phone | minor | 12.1 |
| B9 | After Undo in a toast, NVDA reads the closed toast once more ("Approved, Press Z to undo., Undo button, Close button") before the restored row and "Undone". Radix Toast moves the focus to the list of toasts when the toast closes, and the focus goes to the restored row only with the response of the undo. A fix could move the focus to the active row at the click, before the toast closes. | Queue, toasts | minor | 12.1 |
| B10 | Once in five runs of `bulk-perf.spec.ts` (local production build), after the bulk approve of 200 of 500 items the list said "100 reports" while the Queue link said "300 pending": the `totalCount` of the cached list fell by 200 twice. The next four runs passed. The cause is not known; the trace of that run was not kept. | Queue list | minor | 12.1 |
| B11 | In the item sheet, `Esc` closes the open toasts first, one per press, and closes the sheet only after them: after an action in the sheet, the first `Esc` seems to do nothing. Seen in a throwaway Playwright check at 960 × 720 (tablet): with two toasts open, the third `Esc` closed the sheet; with no toast, the first one did. The phone sheet was not checked. Task 9.4 saw the same in the moderation dialog, with a toast that opened while the dialog was open, and recorded it as behaviour, not as a defect ([accessibility.md](../accessibility.md), "Second run"). Probable cause, not proved: Radix takes the toast, which opened after the sheet, for the top layer and gives it `Esc` first. | Item sheet, toasts | minor | 12.5 |
