# 0004. State: each kind has one owner, no Redux

- Status: Accepted
- Decided: 2026-11-13 ([decisions.md](../plan/decisions.md))
- Written: 2026-12-08, after the release; it also records what the implementation showed.

## Context

The queue screen holds several kinds of state: the data of the server (queue pages, the preview), the view (filters, sort, the open item), the interaction (the active item, the selected items), the undo history, the preferences and the acting moderator. A link must open the same view, and an action must change the screen at once (see [0006](0006-optimistic-moderation-and-undo.md)).

We considered these options:

- Redux Toolkit or Zustand as one global store: they would keep a second copy of the server data next to the Apollo cache, and the two copies could differ.
- One owner for each kind of state, with no global store.

## Decision

Each kind of state has one owner:

| State                            | Owner                                                  |
| -------------------------------- | ------------------------------------------------------ |
| Server data                      | The Apollo cache                                       |
| View state that a link can share | URL search params (`useUrlState`)                      |
| Queue interaction                | `queueReducer`, a pure reducer, in `useQueueState`     |
| Undo history                     | `useUndoStack`, in memory: the last 20 batches         |
| Preferences                      | `SettingsProvider` and localStorage                    |
| Acting moderator                 | The cookie `mq_moderator`, which the API reads as well |

## Consequences

- Nothing is stored twice. The optimistic updates and the undo change only the Apollo cache.
- Deep links work, because the URL is the source of the view; Back and Forward restore the filters.
- The focus and selection rules are a pure reducer, which tests cover without a browser.
- The cache helpers must know the shape of every cached list: an action takes the item out of each list that holds it, and an undo puts it back in the right place.
- Some Apollo behaviour needs care: an evicted query is not fetched again while a request of it is in flight, so the moderation mutations refetch the pending count through `onQueryUpdated`.
- The undo history is lost on a reload. The server still allows an undo for 10 minutes, but the app no longer knows the batch.
