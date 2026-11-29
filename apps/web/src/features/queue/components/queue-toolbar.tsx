import { useQuery } from '@apollo/client/react';
import { useMemo, useRef } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { QUEUE_META_QUERY } from '@/features/queue/graphql/queue.graphql';
import { useQueueSearchParams } from '@/features/queue/hooks/use-queue-search-params';
import type { QueueSearchParams } from '@/features/queue/lib/queue-search-params';
import { formatCount } from '@/lib/format/number';
import { FilterChips } from './filter-chips';
import { QueueFilters } from './queue-filters';

type QueueToolbarProps = {
  /** The size of the filtered queue; undefined when it is not known (after an error). */
  totalCount: number | undefined;
  isLoading: boolean;
};

/** The size of the queue, the filter and sort controls, and a chip for each filter that is on. */
export function QueueToolbar({ totalCount, isLoading }: QueueToolbarProps) {
  const [params, setParams] = useQueueSearchParams();
  const { data, error } = useQuery(QUEUE_META_QUERY);
  const communities = data?.communities;
  const communityNames = useMemo(
    () => new Map(communities?.map(({ slug, name }) => [slug, name])),
    [communities],
  );
  const filtersRef = useRef<HTMLDivElement>(null);

  function changeParams(patch: Partial<QueueSearchParams>) {
    // Each change is a history entry, so Back takes it back.
    setParams(patch, { history: 'push' });
  }

  function focusFilters() {
    // CSS hides either the menus or the Filters button, and a hidden button takes no focus.
    for (const button of filtersRef.current?.querySelectorAll('button') ?? []) {
      button.focus();
      if (document.activeElement === button) return;
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {/* The height of the toolbar placeholder in QueueSkeleton. */}
      <div className="flex min-h-8 flex-wrap items-center gap-2">
        {isLoading ? (
          <Skeleton className="h-3 w-24" />
        ) : (
          totalCount !== undefined && (
            <p className="text-sm text-fg-muted tabular-nums">
              {formatCount(totalCount, 'report')}
            </p>
          )
        )}
        <QueueFilters
          ref={filtersRef}
          params={params}
          onChange={changeParams}
          communities={communities}
          communitiesFailed={error !== undefined}
        />
      </div>
      <FilterChips
        params={params}
        communityNames={communityNames}
        onChange={changeParams}
        onFocusFilters={focusFilters}
      />
    </div>
  );
}
