import type { ApolloCache, Reference } from '@apollo/client';
import type { QueueSort } from '@modqueue/shared';
import { QUEUE_ITEM_FIELDS, QUEUE_QUERY } from '@/features/queue/graphql/queue.graphql';
import type {
  QueueFilter,
  QueueItemFieldsFragment,
  QueueQuery,
  QueueQueryVariables,
} from '@/gql/graphql';
import { matchesQueueFilter } from './queue-filter-match';
import { compareQueueItems } from './queue-sort';

type QueueEdge = QueueQuery['queue']['edges'][number];

/** The `queue` field as `relayStylePagination` stores it: the nodes are references. */
interface StoredQueue {
  edges: readonly { cursor: string; node: Reference }[];
  pageInfo: { endCursor?: string | null; hasNextPage: boolean };
  totalCount: number;
}

/** Returns the `QueueItemFields` data of each id whose data is complete in the cache, in order. */
export function readQueueItems(
  cache: ApolloCache,
  ids: readonly string[],
): QueueItemFieldsFragment[] {
  return ids.flatMap((id) => {
    const item = cache.readFragment({
      fragment: QUEUE_ITEM_FIELDS,
      from: { __typename: 'Content', id },
    });
    return item ? [item] : [];
  });
}

/**
 * How many of `items` a stored list counts in its `totalCount` without a loaded edge: the items that
 * match its filter and sort after its last loaded item (`lastId`), while a next page brings them.
 */
function countUnloaded(
  cache: ApolloCache,
  items: readonly QueueItemFieldsFragment[],
  storeFieldName: string,
  lastId: string | undefined,
  now: Date,
) {
  if (items.length === 0) return 0;
  // `relayStylePagination(['filter', 'sort'])` (type-policies.ts) stores each list under `queue:`
  // and the JSON of these two arguments.
  const { filter, sort } = JSON.parse(storeFieldName.slice('queue:'.length)) as {
    filter: QueueFilter;
    sort: QueueSort;
  };
  const compare = compareQueueItems(sort);
  const [last] = lastId === undefined ? [] : readQueueItems(cache, [lastId]);
  return items.filter(
    (item) =>
      matchesQueueFilter(item, filter, now) && (last === undefined || compare(item, last) > 0),
  ).length;
}

/**
 * Removes the items from every stored queue list and lowers its `totalCount` by each removal. A
 * list also counts an item that it has not loaded yet, when the item matches its filter and sorts
 * after its last loaded item while a next page exists; `items`, the data of the items from before
 * the action, finds those. An item without data lowers only the count of a list that holds it.
 */
export function removeFromQueue(
  cache: ApolloCache,
  ids: readonly string[],
  items: readonly QueueItemFieldsFragment[],
  now: Date,
) {
  const removed = new Set(ids);
  const removedItems = items.filter((item) => removed.has(item.id));
  cache.modify<{ queue: StoredQueue }>({
    id: 'ROOT_QUERY',
    fields: {
      // Called once for each stored list: one per filter and sort.
      queue(existing, { isReference, readField, storeFieldName }) {
        // A connection has no id, so the cache stores it in place; the type also allows a reference.
        if (isReference(existing)) return existing;
        const loadedIds = existing.edges.map((edge) => readField<string>('id', edge.node));
        const edges = existing.edges.filter((_edge, index) => {
          const id = loadedIds[index];
          return id === undefined || !removed.has(id);
        });
        const removedCount = existing.edges.length - edges.length;
        const unloadedCount = existing.pageInfo.hasNextPage
          ? countUnloaded(
              cache,
              removedItems.filter((item) => !loadedIds.includes(item.id)),
              storeFieldName,
              loadedIds.at(-1),
              now,
            )
          : 0;
        if (removedCount === 0 && unloadedCount === 0) return existing;
        // The next page starts after `endCursor`. When the last loaded items go, it must start after
        // the last remaining one, or a restored item that sorts between them would never come back.
        // A restored edge has no cursor; '' (no cursor) makes the next page the first one.
        return {
          ...existing,
          edges,
          totalCount: existing.totalCount - removedCount - unloadedCount,
          pageInfo: {
            ...existing.pageInfo,
            endCursor: edges.findLast((edge) => edge.cursor)?.cursor ?? '',
          },
        };
      },
    },
  });
}

// The API makes the cursors, so a restored item has none: '' is Apollo's "no cursor". Only
// `pageInfo.endCursor` goes out as `after`, and `removeFromQueue` never takes it from this edge.
function restoredEdge(item: QueueItemFieldsFragment): QueueEdge {
  // The cache stores the type name of every object; the generated types leave it out.
  const edge = { __typename: 'ContentEdge', cursor: '', node: item };
  return edge;
}

/**
 * Puts restored items back into the stored list of `variables` at their sorted positions and raises
 * its `totalCount` by each item that it counts again. Skips an item that does not match the filter
 * or is already in the list. An item that sorts after the last loaded item while a next page exists
 * is counted, but not put in: that page brings it.
 */
export function restoreToQueue(
  cache: ApolloCache,
  variables: QueueQueryVariables,
  items: readonly QueueItemFieldsFragment[],
  now: Date,
) {
  const compare = compareQueueItems(variables.sort);
  cache.updateQuery({ query: QUEUE_QUERY, variables }, (data) => {
    if (!data) return;
    const { edges, pageInfo, totalCount } = data.queue;
    const nextEdges = [...edges];
    let counted = 0;
    for (const item of items) {
      if (!matchesQueueFilter(item, variables.filter, now)) continue;
      if (nextEdges.some((edge) => edge.node.id === item.id)) continue;
      counted += 1;
      const index = nextEdges.findIndex((edge) => compare(item, edge.node) < 0);
      if (index === -1 && pageInfo.hasNextPage) continue;
      nextEdges.splice(index === -1 ? nextEdges.length : index, 0, restoredEdge(item));
    }
    if (counted === 0) return;
    return { queue: { ...data.queue, edges: nextEdges, totalCount: totalCount + counted } };
  });
}

/**
 * Drops the cached queue health and mod log, which an action or an undo makes stale, then collects
 * garbage.
 */
export function evictQueueAggregates(cache: ApolloCache) {
  cache.evict({ id: 'ROOT_QUERY', fieldName: 'queueHealth' });
  cache.evict({ id: 'ROOT_QUERY', fieldName: 'modLog' });
  // `gc()` also drops the `Content` objects that no list holds any more: undo uses snapshots.
  cache.gc();
}
