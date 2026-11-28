'use client';

import { type ReactNode, useCallback, useState } from 'react';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { Button } from '@/components/ui/button';
import { useQueue } from '@/features/queue/hooks/use-queue';
import { useQueueSearchParams } from '@/features/queue/hooks/use-queue-search-params';
import { QueueList } from './queue-list';
import { QueueSkeleton } from './queue-skeleton';

/** The queue screen: the list of reported items with its loading, empty and error states. */
export function QueueScreen() {
  const { items, totalCount, hasNextPage, isLoading, error, loadMoreError, loadMore, refetch } =
    useQueue();
  const [params, setParams] = useQueueSearchParams();
  // Local state until the queue reducer of task 6.3 replaces it.
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  if (isLoading) return <QueueSkeleton />;

  const hasFilters =
    params.reasons.length > 0 ||
    params.types.length > 0 ||
    params.communities.length > 0 ||
    params.age !== undefined;

  let content: ReactNode;
  if (error) {
    content = (
      <ErrorState
        title="Couldn't load the queue"
        description="Check your connection, then retry."
        onRetry={refetch}
      />
    );
  } else if (items.length === 0) {
    content = (
      <EmptyState
        title="Queue is clear"
        description={
          hasFilters ? 'No reports match the filters.' : 'No reports are waiting for review.'
        }
        action={
          hasFilters && (
            <Button
              onClick={() =>
                setParams(
                  { reasons: [], types: [], communities: [], age: undefined },
                  { history: 'push' },
                )
              }
            >
              Clear filters
            </Button>
          )
        }
      />
    );
  } else {
    content = (
      <QueueList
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
    <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-line bg-surface">
      {content}
    </div>
  );
}
