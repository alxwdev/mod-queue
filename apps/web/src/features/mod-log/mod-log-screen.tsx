'use client';

import { useQuery } from '@apollo/client/react';
import { getCoreRowModel, useReactTable } from '@tanstack/react-table';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useAnnounce } from '@/components/feedback/announcer';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { VisuallyHidden } from '@/components/ui/visually-hidden';
import { formatCount, formatNumber } from '@/lib/format/number';
import { useMinuteClock } from '@/lib/hooks/use-minute-clock';
import { buildModLogColumns, type ModLogAction } from './columns';
import { MOD_LOG_META_QUERY } from './mod-log.graphql';
import { ModLogCards } from './mod-log-cards';
import { ModLogFilters } from './mod-log-filters';
import {
  CLEARED_MOD_LOG_FILTERS,
  hasModLogFilters,
  MOD_LOG_PAGE_SIZE,
  useModLogSearchParams,
} from './mod-log-search-params';
import { ModLogTable } from './mod-log-table';
import { useModLog } from './use-mod-log';

const SKELETON_ROW_COUNT = 8;

/** The mod log: the filters, and the moderator actions with their loading, empty and error states. */
export function ModLogScreen() {
  const [params, setParams] = useModLogSearchParams();
  const {
    actions,
    totalCount,
    leftCount,
    hasNextPage,
    isLoading,
    isBusy,
    error,
    loadMoreError,
    loadMore,
    refetch,
  } = useModLog();
  const { data: meta, error: metaError } = useQuery(MOD_LOG_META_QUERY);
  const filtersRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLParagraphElement>(null);
  // Whether the moderator asked for the page that can take the button away, with the focus.
  const askedForMoreRef = useRef(false);
  // The number of actions on screen when the moderator asked for the next page.
  const shownBeforeRef = useRef<number | null>(null);
  const announce = useAnnounce();

  useLayoutEffect(() => {
    if (hasNextPage || !askedForMoreRef.current) return;
    askedForMoreRef.current = false;
    // Not when the moderator moved on. The scroll position stays at the first new action.
    if (document.activeElement === document.body) endRef.current?.focus({ preventScroll: true });
  }, [hasNextPage]);

  useEffect(() => {
    const shownBefore = shownBeforeRef.current;
    if (shownBefore === null || actions.length <= shownBefore) return;
    shownBeforeRef.current = null;
    // The button keeps the focus, and NVDA does not read its new name. After the last page, the
    // end line gets the focus and is read instead.
    if (hasNextPage && totalCount !== undefined) {
      announce(`Showing ${formatNumber(actions.length)} of ${formatCount(totalCount, 'action')}`);
    }
  }, [actions.length, hasNextPage, totalCount, announce]);

  function handleLoadMore() {
    askedForMoreRef.current = true;
    shownBeforeRef.current = actions.length;
    loadMore();
  }

  function clearFilters() {
    // The button goes away with the filters: the focus goes to the first filter control.
    filtersRef.current?.querySelector('button')?.focus();
    setParams(CLEARED_MOD_LOG_FILTERS, { history: 'push' });
  }

  function renderResults() {
    if (error) {
      return (
        <ErrorState
          title="Couldn't load the mod log"
          description="Check your connection, then retry."
          onRetry={refetch}
        />
      );
    }
    if (isLoading) return <ModLogRowsSkeleton />;
    if (actions.length === 0) {
      const hasFilters = hasModLogFilters(params);
      return hasFilters ? (
        <EmptyState
          title="No actions match the filters"
          description="Change the filters or clear them."
          action={<Button onClick={clearFilters}>Clear filters</Button>}
        />
      ) : (
        <EmptyState
          title="No actions yet"
          description="An action in the queue shows here: approve, remove or ban."
        />
      );
    }
    return (
      <>
        <ModLogRows actions={actions} />
        {hasNextPage ? (
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            {loadMoreError && (
              <p role="alert" className="text-sm text-fg-muted">
                Couldn&apos;t load more actions.
              </p>
            )}
            <Button loading={isBusy} onClick={handleLoadMore}>
              {loadMoreError
                ? 'Retry'
                : `Load ${Math.min(leftCount, MOD_LOG_PAGE_SIZE)} more · ${formatNumber(leftCount)} left`}
            </Button>
          </div>
        ) : (
          actions.length > MOD_LOG_PAGE_SIZE && (
            <p ref={endRef} tabIndex={-1} className="mt-4 text-center text-sm text-fg-muted">
              All {formatCount(actions.length, 'action')} are shown.
            </p>
          )
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ModLogFilters
        ref={filtersRef}
        params={params}
        onChange={setParams}
        moderators={meta?.moderators}
        moderatorsFailed={metaError !== undefined}
      />
      <p role="status" className="min-h-5 text-sm text-fg-muted tabular-nums">
        {totalCount !== undefined
          ? formatCount(totalCount, 'action')
          : !error && <Skeleton className="h-5 w-24" />}
      </p>
      <div data-testid="mod-log-results" aria-busy={isBusy}>
        {renderResults()}
      </div>
    </div>
  );
}

/** The actions as a table from md and as cards below. CSS shows one of them, so nothing moves. */
function ModLogRows({ actions }: { actions: ModLogAction[] }) {
  const now = useMinuteClock();
  const columns = useMemo(() => buildModLogColumns(now), [now]);
  // The app does not use React Compiler.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: actions,
    columns,
    getRowId: (action) => action.id,
    getCoreRowModel: getCoreRowModel(),
    manualFiltering: true,
  });
  return (
    <>
      <ModLogTable table={table} className="hidden md:block" />
      <ModLogCards rows={table.getRowModel().rows} className="md:hidden" />
    </>
  );
}

/** The mod log until it reads the URL (the Suspense fallback of the page). */
export function ModLogSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      {/* The height of the filters: three rows, two from md and one from xl. */}
      <Skeleton className="h-51 w-full md:h-33 xl:h-15" />
      <Skeleton className="h-5 w-24" />
      <ModLogRowsSkeleton />
    </div>
  );
}

function ModLogRowsSkeleton() {
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface">
      <VisuallyHidden role="status">Loading the mod log</VisuallyHidden>
      <div className="flex flex-col divide-y divide-line">
        {Array.from({ length: SKELETON_ROW_COUNT }, (_, index) => (
          <div key={index} className="flex items-center gap-4 px-3 py-2">
            <Skeleton className="h-9 w-24" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-2/3" />
            </div>
            <Skeleton className="h-5 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}
