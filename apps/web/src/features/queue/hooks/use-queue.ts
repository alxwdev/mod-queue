import { type ErrorLike, NetworkStatus } from '@apollo/client';
import { toErrorLike } from '@apollo/client/errors';
import { useQuery } from '@apollo/client/react';
import { useCallback, useMemo, useState } from 'react';
import { QUEUE_QUERY } from '@/features/queue/graphql/queue.graphql';
import { useQueueSearchParams } from '@/features/queue/hooks/use-queue-search-params';
import { toQueueVariables } from '@/features/queue/lib/queue-search-params';

/** Loads the queue for the filters and the sort in the URL, one page at a time. */
export function useQueue() {
  const [params] = useQueueSearchParams();
  const variables = toQueueVariables(params);
  const variablesKey = JSON.stringify(variables);
  const { data, loading, error, networkStatus, fetchMore, refetch } = useQuery(QUEUE_QUERY, {
    variables,
  });
  const queue = data?.queue;
  const items = useMemo(() => queue?.edges.map((edge) => edge.node) ?? [], [queue]);
  const hasNextPage = queue?.pageInfo.hasNextPage ?? false;
  const endCursor = queue?.pageInfo.endCursor ?? null;

  // A failed fetchMore leaves the query without an error; the failure belongs to the list of
  // these variables, so it disappears when the filters or the sort change.
  const [loadMoreFailure, setLoadMoreFailure] = useState<{
    error: ErrorLike;
    variablesKey: string;
  } | null>(null);

  const loadMore = useCallback(() => {
    // `loading` is true only from the next render. A second call in the same event sends the same
    // request, and Apollo joins it to the one in flight (`queryDeduplication`).
    if (loading || !hasNextPage) return;
    setLoadMoreFailure(null);
    fetchMore({ variables: { after: endCursor } }).catch((fetchError: unknown) => {
      setLoadMoreFailure({ error: toErrorLike(fetchError), variablesKey });
    });
  }, [loading, hasNextPage, fetchMore, endCursor, variablesKey]);

  const retry = useCallback(() => {
    // The query result gives a refetch error as `error`, and Apollo handles the rejection.
    void refetch();
  }, [refetch]);

  return {
    items,
    totalCount: queue?.totalCount ?? 0,
    hasNextPage,
    isLoading: loading && !queue,
    isFetchingMore: networkStatus === NetworkStatus.fetchMore,
    // The server has not answered yet: what shows, if anything, is from the cache.
    isRefreshing: loading && networkStatus !== NetworkStatus.fetchMore,
    error,
    loadMoreError:
      loadMoreFailure?.variablesKey === variablesKey ? loadMoreFailure.error : undefined,
    loadMore,
    refetch: retry,
  };
}
