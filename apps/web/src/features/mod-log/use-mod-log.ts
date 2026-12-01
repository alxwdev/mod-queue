import type { ErrorLike } from '@apollo/client';
import { toErrorLike } from '@apollo/client/errors';
import { useQuery } from '@apollo/client/react';
import { useMemo, useState } from 'react';
import { MOD_LOG_QUERY } from './mod-log.graphql';
import { toModLogVariables, useModLogSearchParams } from './mod-log-search-params';

/** Loads the mod log for the filters in the URL, one page at a time. */
export function useModLog() {
  const [params] = useModLogSearchParams();
  const variables = toModLogVariables(params);
  const variablesKey = JSON.stringify(variables);
  const { data, previousData, loading, error, fetchMore, refetch } = useQuery(MOD_LOG_QUERY, {
    variables,
  });
  // While the actions of another filter load, the ones on screen stay.
  const log = (data ?? previousData)?.modLog;
  const actions = useMemo(() => log?.edges.map((edge) => edge.node) ?? [], [log]);
  const hasNextPage = log?.pageInfo.hasNextPage ?? false;

  // A failed fetchMore leaves the query without an error; the failure belongs to the list of
  // these variables, so it disappears when the filters change.
  const [loadMoreFailure, setLoadMoreFailure] = useState<{
    error: ErrorLike;
    variablesKey: string;
  } | null>(null);

  /** Not while `isBusy`: the list on screen can be the one of other filters. */
  function loadMore() {
    setLoadMoreFailure(null);
    fetchMore({ variables: { after: log?.pageInfo.endCursor } }).catch((fetchError: unknown) => {
      setLoadMoreFailure({ error: toErrorLike(fetchError), variablesKey });
    });
  }

  return {
    actions,
    /** Of the whole log for these filters; undefined until it is known, and after an error. */
    totalCount: error ? undefined : data?.modLog.totalCount,
    /** The number of actions that are not on screen yet. */
    leftCount: hasNextPage && log ? log.totalCount - actions.length : 0,
    hasNextPage,
    /** There is nothing to show yet. */
    isLoading: loading && !log,
    /** Any request is in flight. */
    isBusy: loading,
    error,
    loadMoreError:
      loadMoreFailure?.variablesKey === variablesKey ? loadMoreFailure.error : undefined,
    loadMore,
    // The query result gives a refetch error as `error`, and Apollo handles the rejection.
    refetch: () => void refetch(),
  };
}
