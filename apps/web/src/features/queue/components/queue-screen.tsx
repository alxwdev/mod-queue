'use client';

import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useAnnounce } from '@/components/feedback/announcer';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { Button } from '@/components/ui/button';
import { useQueue } from '@/features/queue/hooks/use-queue';
import { useQueueSearchParams } from '@/features/queue/hooks/use-queue-search-params';
import {
  CLEARED_QUEUE_FILTERS,
  hasQueueFilters,
  toQueueVariables,
} from '@/features/queue/lib/queue-search-params';
import { formatCount } from '@/lib/format/number';
import { QueueList, type QueueListHandle } from './queue-list';
import { QueueListSkeleton } from './queue-skeleton';
import { QueueToolbar } from './queue-toolbar';

/**
 * The queue screen: the toolbar, and the list of reported items with its loading, empty and error
 * states.
 */
export function QueueScreen() {
  const { items, totalCount, hasNextPage, isLoading, error, loadMoreError, loadMore, refetch } =
    useQueue();
  const [params, setParams] = useQueueSearchParams();
  // Local state until the queue reducer of task 6.3 replaces it.
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());
  const listRef = useRef<QueueListHandle>(null);
  const announce = useAnnounce();

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  // The filters and the sort of the results on screen. When the results of other ones arrive (a
  // filter change, Back or Forward), the first item becomes active, the list scrolls to the top and
  // screen readers hear the new count. The first load is not a change.
  const viewKey = JSON.stringify(toQueueVariables(params));
  const [shownViewKey, setShownViewKey] = useState(viewKey);
  if (!isLoading && error === undefined && shownViewKey !== viewKey) {
    setShownViewKey(viewKey);
    setActiveId(items[0]?.id ?? null);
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
        onActivate={setActiveId}
        onToggleSelect={toggleSelect}
      />
    );
  }

  return (
    // The toolbar stays while the results load, so the focus stays on the filter control.
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <QueueToolbar totalCount={error ? undefined : totalCount} isLoading={isLoading} />
      {isLoading ? (
        <QueueListSkeleton />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-line bg-surface">
          {renderResults()}
        </div>
      )}
    </div>
  );
}
