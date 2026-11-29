'use client';

import { useApolloClient } from '@apollo/client/react';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useAnnounce } from '@/components/feedback/announcer';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { Button } from '@/components/ui/button';
import { CONTENT_PREVIEW_QUERY } from '@/features/queue/graphql/queue.graphql';
import { useQueue } from '@/features/queue/hooks/use-queue';
import { useQueueSearchParams } from '@/features/queue/hooks/use-queue-search-params';
import { useQueueState } from '@/features/queue/hooks/use-queue-state';
import {
  CLEARED_QUEUE_FILTERS,
  hasQueueFilters,
  toQueueVariables,
} from '@/features/queue/lib/queue-search-params';
import { formatCount } from '@/lib/format/number';
import { useLayoutMode } from '@/lib/hooks/use-layout-mode';
import { ItemSheet } from './item-sheet';
import { PreviewPane } from './preview-pane';
import { QueueList, type QueueListHandle } from './queue-list';
import { QueueListSkeleton } from './queue-skeleton';
import { QueueToolbar } from './queue-toolbar';

/**
 * The queue screen: the toolbar, the list of reported items with its loading, empty and error
 * states, and the preview of the active item: inline on desktop, in a sheet on tablet and phone.
 */
export function QueueScreen() {
  const { items, totalCount, hasNextPage, isLoading, error, loadMoreError, loadMore, refetch } =
    useQueue();
  const [params, setParams] = useQueueSearchParams();
  const layoutMode = useLayoutMode();
  // A link with `?item=` opens that item.
  const { activeId, selectedIds, ids, dispatch } = useQueueState(items, params.item ?? null);
  const listRef = useRef<QueueListHandle>(null);
  const announce = useAnnounce();
  const client = useApolloClient();
  // Whether the `?item=` entry of the open sheet was pushed here: then closing goes back to the
  // entry before it, so Back after a close does not open the sheet again.
  const pushedItemRef = useRef(false);

  // Desktop: the inline preview follows the active item. Below it, the item opens in a sheet.
  const activateItem = useCallback(
    (id: string) => {
      dispatch({ type: 'activate', id });
      if (layoutMode === 'desktop') return;
      pushedItemRef.current = true;
      setParams({ item: id }, { history: 'push' });
    },
    [dispatch, layoutMode, setParams],
  );

  function closeItem() {
    if (pushedItemRef.current) {
      pushedItemRef.current = false;
      window.history.back();
    } else {
      setParams({ item: undefined }, { history: 'replace' });
    }
  }

  function focusActiveRow(event: Event) {
    // The active row is the tab stop, which the list always renders. An item that is not loaded
    // has no row: then Radix returns the focus to where it was.
    const row = activeId === null ? null : document.getElementById(`queue-row-${activeId}`);
    if (!row) return;
    event.preventDefault();
    row.focus();
  }

  // The preview of the next item loads in advance, so it shows at once when that item opens.
  const activeIndex = activeId === null ? -1 : items.findIndex((item) => item.id === activeId);
  const nextId = activeIndex === -1 ? undefined : items[activeIndex + 1]?.id;
  useEffect(() => {
    if (nextId === undefined) return;
    client
      .query({
        query: CONTENT_PREVIEW_QUERY,
        variables: { id: nextId },
        fetchPolicy: 'cache-first',
      })
      // Fire and forget: the error link reports a failure, and the preview of that item asks for
      // it again when it opens.
      .catch(() => undefined);
  }, [client, nextId]);

  const toggleSelect = useCallback(
    (id: string) => dispatch({ type: 'toggleSelect', id }),
    [dispatch],
  );

  // The filters and the sort of the results on screen. When the results of other ones arrive (a
  // filter change, Back or Forward), the first item becomes active, the list scrolls to the top and
  // screen readers hear the new count. The first load is not a change. `itemsChanged` would keep
  // an active item that is in the new results too, so the first one is set here.
  const viewKey = JSON.stringify(toQueueVariables(params));
  const [shownViewKey, setShownViewKey] = useState(viewKey);
  if (!isLoading && error === undefined && shownViewKey !== viewKey) {
    setShownViewKey(viewKey);
    dispatch({ type: 'moveTo', position: 'first', ids });
  }
  const showNewResults = useEffectEvent(() => {
    listRef.current?.scrollToIndex(0);
    announce(`Showing ${formatCount(totalCount, 'report')}`);
  });
  const handledViewKey = useRef(shownViewKey);
  useEffect(() => {
    if (handledViewKey.current === shownViewKey) return;
    handledViewKey.current = shownViewKey;
    showNewResults();
  }, [shownViewKey]);

  function renderResults() {
    if (error) {
      return (
        <ErrorState
          title="Couldn't load the queue"
          description="Check your connection, then retry."
          onRetry={refetch}
        />
      );
    }
    if (items.length === 0) {
      const hasFilters = hasQueueFilters(params);
      return (
        <EmptyState
          title="Queue is clear"
          description={
            hasFilters ? 'No reports match the filters.' : 'No reports are waiting for review.'
          }
          action={
            hasFilters && (
              <Button onClick={() => setParams(CLEARED_QUEUE_FILTERS, { history: 'push' })}>
                Clear filters
              </Button>
            )
          }
        />
      );
    }
    return (
      <QueueList
        ref={listRef}
        items={items}
        totalCount={totalCount}
        activeId={activeId}
        selectedIds={selectedIds}
        hasNextPage={hasNextPage}
        loadMoreFailed={loadMoreError !== undefined}
        onLoadMore={loadMore}
        onActivate={activateItem}
        onToggleSelect={toggleSelect}
      />
    );
  }

  return (
    // The toolbar stays while the results load, so the focus stays on the filter control.
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <QueueToolbar totalCount={error ? undefined : totalCount} isLoading={isLoading} />
      {/*
       * CSS sets the columns (architecture.md, "Responsive layout"): the list, and from lg the
       * preview. Nothing moves when the layout mode is known; QueueSkeleton has the same grid.
       */}
      <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(22rem,2fr)_3fr]">
        {isLoading ? (
          <QueueListSkeleton />
        ) : (
          <div className="min-h-0 overflow-y-auto rounded-lg border border-line bg-surface">
            {renderResults()}
          </div>
        )}
        <div className="hidden min-h-0 overflow-hidden rounded-lg border border-line bg-surface lg:flex lg:flex-col">
          {layoutMode === 'desktop' &&
            (activeId === null ? (
              // While the queue loads, no item is active yet: the first one becomes active.
              !isLoading && (
                <EmptyState
                  title="No report selected"
                  description="Select a report in the list to see its details."
                />
              )
            ) : (
              // A new pane for each item: its scroll position and its clock start again.
              <PreviewPane key={activeId} contentId={activeId} />
            ))}
        </div>
      </div>
      <ItemSheet
        open={layoutMode !== 'desktop' && params.item !== undefined}
        contentId={params.item ?? activeId}
        side={layoutMode === 'phone' ? 'full' : 'right'}
        onClose={closeItem}
        onCloseAutoFocus={focusActiveRow}
      />
    </div>
  );
}
