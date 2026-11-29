import type { ApolloCache, Reference } from '@apollo/client';
import { QUEUE_ITEM_FIELDS, QUEUE_QUERY } from '@/features/queue/graphql/queue.graphql';
import type { QueueItemFieldsFragment, QueueQuery, QueueQueryVariables } from '@/gql/graphql';
import { matchesQueueFilter } from './queue-filter-match';
import { compareQueueItems } from './queue-sort';

type QueueEdge = QueueQuery['queue']['edges'][number];

/** The `queue` field as `relayStylePagination` stores it: the nodes are references. */
interface StoredQueue {
  edges: readonly { cursor: string; node: Reference }[];
  pageInfo: { endCursor?: string | null };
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

/** Removes the items from every stored queue list and lowers its `totalCount` by its removals. */
export function removeFromQueue(cache: ApolloCache, ids: readonly string[]) {
  const removed = new Set(ids);
  cache.modify<{ queue: StoredQueue }>({
    id: 'ROOT_QUERY',
    fields: {
      // Called once for each stored list: one per filter and sort.
      queue(existing, { isReference, readField }) {
        // A connection has no id, so the cache stores it in place; the type also allows a reference.
        if (isReference(existing)) return existing;
        const edges = existing.edges.filter((edge) => {
          const id = readField<string>('id', edge.node);
          return id === undefined || !removed.has(id);
        });
        const removedCount = existing.edges.length - edges.length;
        if (removedCount === 0) return existing;
        // The next page starts after `endCursor`. When the last loaded items go, it must start after
        // the last remaining one, or a restored item that sorts between them would never come back.
        // A restored edge has no cursor; '' (no cursor) makes the next page the first one.
        return {
          ...existing,
          edges,
          totalCount: existing.totalCount - removedCount,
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
 * its `totalCount` by the number put back. Skips an item that does not match the filter, is already
 * in the list, or sorts after the last loaded item while a next page exists (that page brings it).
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
    for (const item of items) {
      if (!matchesQueueFilter(item, variables.filter, now)) continue;
      if (nextEdges.some((edge) => edge.node.id === item.id)) continue;
      const index = nextEdges.findIndex((edge) => compare(item, edge.node) < 0);
      if (index === -1 && pageInfo.hasNextPage) continue;
      nextEdges.splice(index === -1 ? nextEdges.length : index, 0, restoredEdge(item));
    }
    const added = nextEdges.length - edges.length;
    if (added === 0) return;
    return { queue: { ...data.queue, edges: nextEdges, totalCount: totalCount + added } };
  });
}

/** Drops the cached queue health and mod log, which an action makes stale, then collects garbage. */
export function evictQueueAggregates(cache: ApolloCache) {
  cache.evict({ id: 'ROOT_QUERY', fieldName: 'queueHealth' });
  cache.evict({ id: 'ROOT_QUERY', fieldName: 'modLog' });
  // `gc()` also drops the `Content` objects that no list holds any more: undo uses snapshots.
  cache.gc();
}
