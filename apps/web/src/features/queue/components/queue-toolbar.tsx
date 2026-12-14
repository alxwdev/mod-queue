import { useQuery } from '@apollo/client/react';
import { memo, type ReactNode, type Ref, useImperativeHandle, useMemo, useRef } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { QUEUE_META_QUERY } from '@/features/queue/graphql/queue.graphql';
import { useQueueSearchParams } from '@/features/queue/hooks/use-queue-search-params';
import type { QueueSearchParams } from '@/features/queue/lib/queue-search-params';
import { cn } from '@/lib/cn';
import { formatCount } from '@/lib/format/number';
import { FilterChips } from './filter-chips';
import { QueueFilters } from './queue-filters';

export type QueueToolbarHandle = {
  /** Focuses the first visible filter control: Reason from md, Filters below. */
  focusFilters: () => void;
};

type QueueToolbarProps = {
  /** The size of the filtered queue; undefined when it is not known (after an error). */
  totalCount: number | undefined;
  isLoading: boolean;
  /** The select-all checkbox at the start of the first row. */
  selectAll: ReactNode;
  /** The bulk bar while items are selected, else null. */
  bulkBar: ReactNode;
  ref?: Ref<QueueToolbarHandle>;
};

/**
 * The size of the queue, the filter and sort controls, and a chip for each filter that is on.
 * While items are selected, the bulk bar takes the place of the size and the controls.
 * `memo`: `j` and `k` change only the active item, and the filter menus are most of the components
 * of the screen.
 */
export const QueueToolbar = memo(function QueueToolbar({
  totalCount,
  isLoading,
  selectAll,
  bulkBar,
  ref,
}: QueueToolbarProps) {
  const [params, setParams] = useQueueSearchParams();
  const { data, error } = useQuery(QUEUE_META_QUERY);
  const communities = data?.communities;
  const communityNames = useMemo(
    () => new Map(communities?.map(({ slug, name }) => [slug, name])),
    [communities],
  );
  const filtersRef = useRef<HTMLDivElement>(null);

  function changeParams(patch: Partial<QueueSearchParams>) {
    // Each change is a history entry, so Back takes it back. The active item stays in the entry
    // before; the new results start with their first item.
    setParams({ ...patch, item: undefined }, { history: 'push' });
  }

  function focusFilters() {
    // CSS hides either the menus or the Filters button, and a hidden button takes no focus.
    for (const button of filtersRef.current?.querySelectorAll('button') ?? []) {
      button.focus();
      if (document.activeElement === button) return;
    }
  }

  useImperativeHandle(ref, () => ({ focusFilters }));

  return (
    <div className="flex flex-col gap-2">
      {/* The height of the toolbar placeholder in QueueSkeleton. */}
      <div className="flex min-h-8 flex-wrap items-center gap-2">
        {selectAll}
        {/*
         * Hidden, not removed, under the bulk bar: CSS hides the bulk bar on phone, which has no
         * bulk selection (backlog N4), and the size and the controls stay there.
         */}
        <div className={cn('contents', bulkBar !== null && 'md:hidden')}>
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
        {bulkBar}
      </div>
      <FilterChips
        params={params}
        communityNames={communityNames}
        onChange={changeParams}
        onFocusFilters={focusFilters}
      />
    </div>
  );
});
