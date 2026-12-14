# Architecture

How ModQueue is built: the parts of the system, how the data moves between them, and the optimistic flow of a moderation action. The layers, the routes, the keyboard model and the focus rules are in the plan ([`plan/architecture.md`](plan/architecture.md)); the data model and the GraphQL schema are in [`plan/api.md`](plan/api.md).

## System overview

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

One Vercel project serves the whole app. The GraphQL API is the workspace package `@modqueue/api`, and the Next.js app mounts it as the route handler `/api/graphql`: the browser calls it on the same origin, so there is no CORS and one preview per pull request. The same package also runs standalone with Apollo Sandbox (`pnpm dev:api`). `@modqueue/shared` holds the code that both sides use: the Zod schemas of the forms, the constants and the message templates.

## Data flow

**Reading.** Pages and layouts are server components: they render the static shell and skeletons of a fixed size. The client components load the data in the browser with Apollo Client (`useQuery`), which sends `POST /api/graphql`. Apollo shows the cached data at once and asks the server again (`cache-and-network`). The queue and the mod log are cursor-paginated: `relayStylePagination` merges their pages in the cache, one list for each filter and sort.

**On the server.** The route handler (Node.js runtime) passes the request to Apollo Server. Thin resolvers parse the input and call a service; the services hold the business rules and the Prisma queries. DataLoader batches the lookups of authors and contents, so a page of the queue takes a fixed number of SQL queries. Prisma connects to PostgreSQL through the `pg` driver adapter: Neon in production, Docker on a developer's computer.

**View state.** Filters, sort and the open item are in the URL (`?reasons=SPAM&item=…`), so a link opens the same view and Back works. The active and the selected items are in a reducer of the queue screen, the settings in localStorage, and the acting moderator in the cookie `mq_moderator`, which the API reads.

**Writing.** A moderation action changes the Apollo cache at once through an optimistic response and sends the mutation; the server's answer confirms the change, or the cache drops it (next section). The server guards against two moderators with `UPDATE … WHERE status = 'PENDING' RETURNING`: an item that another moderator handled first comes back as `ALREADY_HANDLED`, and the app names that moderator in a toast.

**Demo data.** A Vercel cron job calls `/api/cron/reset-demo` every day between 05:00 and 06:00 UTC (the free plan runs a cron job at some time in its hour) and replaces all data with the deterministic seed. On the Vercel free plan a cron job runs only once a day, so the GitHub Actions workflow `demo-heal.yml` checks the live demo every hour and calls the same route when fewer than 10,000 reports are pending. The seed also creates reports for the next 30 hours, and the API shows each one only after its time, so the queue fills during the day without real traffic.

**Monitoring.** Sentry gets the errors of the browser and of the server, and the Web Vitals of the sampled page loads.

## Optimistic action flow

```mermaid
sequenceDiagram
  actor M as Moderator
  participant S as QueueScreen
  participant R as queueReducer
  participant C as Apollo cache
  participant A as /api/graphql
  M->>S: presses "a"
  S->>R: removeItems(ids) gives the next active id
  S->>C: approveContent with optimisticResponse
  C-->>S: optimistic layer, item removed from all queue variants
  S->>M: focus on the next row
  S->>A: mutation
  alt success
    A-->>C: results + batchId
    C->>C: replace optimistic layer, evict queueHealth + modLog, gc
    S->>S: push batchId + item snapshots to the undo stack
    S->>M: toast "Approved. Press Z to undo.", warning about ALREADY_HANDLED items
    S->>A: refetch QueuePendingCount (navigation badge)
  else network or server error
    A-->>C: error
    C->>C: drop optimistic layer (item comes back)
    S->>M: error toast with Retry, focus stays
  end
```

A bulk action takes the same path: up to 200 items in one mutation and one cache transaction. The success toast comes with the server's answer, because only then is the batch known.

**Undo.** `z` and the Undo button of a toast send `undoModeration(batchId)`. Its optimistic response puts the items back into the list from the snapshots, not from the cache, because `gc()` has dropped them there. `z` first waits for the actions that have no answer yet, so `z` right after `a` undoes that approve. The undo stack holds the last 20 batches while the queue screen is open, and the server accepts an undo for 10 minutes.
