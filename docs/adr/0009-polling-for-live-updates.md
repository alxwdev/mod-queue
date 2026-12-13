# 0009. Polling, not SSE or WebSockets, for live updates

- Status: Accepted
- Decided: 2026-11-13 ([decisions.md](../plan/decisions.md))
- Written: 2026-12-08, after the release; it also records what the implementation showed.

## Context

New reports arrive all the time, and other moderators handle items from the same queue. Live updates (N1 in the [backlog](../plan/backlog.md)) should show a "12 new reports" banner and take out the items that someone else handled. The API runs in the serverless functions of Vercel ([0002](0002-graphql-api-package-mounted-in-nextjs.md)), which do not hold connections.

We considered these options:

- Server-Sent Events on Vercel: a function that streams is still limited in duration, so the client must reconnect, and each open tab keeps a function busy.
- A WebSocket service: extra infrastructure, a second deployment to run and to watch.
- Polling a small query.

## Decision

Live updates poll the query `queueUpdates(since, filter)` every 15 seconds, and stop while the tab is hidden. The answer is small: the count of new items, the ids handled elsewhere and the server time. For a moderation queue, a delay of up to 15 seconds is enough.

## Consequences

- No new infrastructure: the same route, the same function, the same database.
- Each open tab sends one small request every 15 seconds; a hidden tab sends none.
- An update can be up to 15 seconds late. Two moderators can still act on the same item in that time; the conflict guard of [0006](0006-optimistic-moderation-and-undo.md) catches that, and the app tells who was faster.
- v1.0.0 does not have live updates: N1 is the first Nice item of the backlog. Until then, new reports and the actions of other moderators appear after a reload.
