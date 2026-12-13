# 0006. Optimistic moderation with batch undo and a conflict guard in SQL

- Status: Accepted
- Decided: 2026-11-13 ([decisions.md](../plan/decisions.md))
- Written: 2026-12-08, after the release; it also records what the implementation showed.

## Context

A moderator decides on a report in about a second. If the list waits for the server after each key, the work gets slow and the focus jumps. Several moderators work on the same queue, so two of them can act on the same item. A bulk action changes up to 200 items, and one undo must bring them all back.

We considered these options:

- Refetch the queue after each action: always correct, but slow, and the focus jumps when the list changes under it.
- Version columns (optimistic locking): they detect a conflict, but need a column and a version check on every write.
- An optimistic client and one guarded SQL statement on the server.

## Decision

Client: each mutation has an `optimisticResponse`. Cache helpers (`queue-cache.ts`) take the items out of every cached queue list at once and put them back at their sorted positions on undo. `useUndoStack` keeps the last 20 batches with snapshots of their items, so an undo does not depend on what is still in the cache.

Server: each command is one batch with a `batchId` (`moderation-service.ts`). One statement changes only the items that are still pending: `UPDATE … WHERE status = 'PENDING' … RETURNING`. Every other item comes back as `ALREADY_HANDLED`, with the moderator who handled it. An undo marks the actions of the batch as undone, within 10 minutes, and returns only the items that still have the status that the batch set.

## Consequences

- The list moves on at once; the server confirms in the background.
- Concurrency is correct without version columns: a parallel command waits for the row locks and then changes nothing. The app tells who was faster.
- A bulk action is one mutation, one transaction and one undo.
- The cache helpers must handle every cached list, with each filter and sort, and the counts of items that are not loaded yet.
- The aggregates (mod log, queue health, the pending count) are not updated optimistically: the app evicts them with the answer of the server, and they load again.
- An undo before the answer of the server must wait for that answer, because the batch is not known before it (fixed in task 12.1).
