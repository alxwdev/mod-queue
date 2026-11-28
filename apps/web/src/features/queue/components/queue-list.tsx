import {
  defaultRangeExtractor,
  type Range,
  type ScrollToOptions,
  useVirtualizer,
} from '@tanstack/react-virtual';
import {
  type Ref,
  useCallback,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type { QueueItemFieldsFragment } from '@/gql/graphql';
import { formatRelativeTime } from '@/lib/format/relative-time';
import { useMediaQuery } from '@/lib/hooks/use-media-query';
import { QueueRow, topReasonOf } from './queue-row';

// Fixed row heights (design.md): the list never measures a row. Below md, a row has a fourth line.
const ROW_HEIGHT_PX = { desktop: 72, phone: 88 };
const PHONE_QUERY = '(width < 48rem)';
const OVERSCAN = 8;
// The next page loads when one of the last 10 loaded items renders.
const LOAD_MORE_THRESHOLD = 10;
const MINUTE_MS = 60_000;

export type QueueListHandle = {
  scrollToIndex: (index: number, options?: ScrollToOptions) => void;
};

type QueueListProps = {
  items: readonly QueueItemFieldsFragment[];
  /** The size of the whole queue, also of the items that are not loaded yet. */
  totalCount: number;
  activeId: string | null;
  selectedIds: ReadonlySet<string>;
  hasNextPage: boolean;
  /** The last page failed to load: the loader row shows Retry and loads nothing by itself. */
  loadMoreFailed: boolean;
  onLoadMore: () => void;
  onActivate: (id: string) => void;
  onToggleSelect: (id: string) => void;
  ref?: Ref<QueueListHandle>;
};

/**
 * The queue as a virtualized ARIA listbox in its own scroll container. While a next page exists,
 * a loader row follows the items.
 */
export function QueueList({
  items,
  totalCount,
  activeId,
  selectedIds,
  hasNextPage,
  loadMoreFailed,
  onLoadMore,
  onActivate,
  onToggleSelect,
  ref,
}: QueueListProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const rowHeight = useMediaQuery(PHONE_QUERY) ? ROW_HEIGHT_PX.phone : ROW_HEIGHT_PX.desktop;
  const count = items.length + (hasNextPage ? 1 : 0);

  // The active row, else the first one, is the tab stop of the list.
  const tabStopIndex = Math.max(
    items.findIndex((item) => item.id === activeId),
    0,
  );
  const rangeExtractor = useCallback(
    (range: Range) => {
      const indexes = defaultRangeExtractor(range);
      // The tab stop stays rendered, so Tab still reaches the list when it is scrolled away.
      if (tabStopIndex >= range.count || indexes.includes(tabStopIndex)) return indexes;
      return [...indexes, tabStopIndex].sort((a, b) => a - b);
    },
    [tabStopIndex],
  );
  const getItemKey = useCallback((index: number) => items[index]?.id ?? 'loader', [items]);

  // The app does not use React Compiler, and the rows get only values from the virtualizer, so
  // `memo` sees each change.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan: OVERSCAN,
    getItemKey,
    rangeExtractor,
  });

  // The virtualizer keeps the sizes it computed; a new row height needs them again.
  useEffect(() => {
    virtualizer.measure();
  }, [virtualizer, rowHeight]);

  useImperativeHandle(
    ref,
    () => ({ scrollToIndex: (index, options) => virtualizer.scrollToIndex(index, options) }),
    [virtualizer],
  );

  const virtualItems = virtualizer.getVirtualItems();
  // The end of the rendered range without the tab stop, which can be far below it.
  const lastRenderedIndex =
    virtualizer.range === null ? -1 : Math.min(virtualizer.range.endIndex + OVERSCAN, count - 1);
  const shouldLoadMore =
    hasNextPage && !loadMoreFailed && lastRenderedIndex >= items.length - LOAD_MORE_THRESHOLD;
  const loadMore = useEffectEvent(onLoadMore);
  useEffect(() => {
    // Only when the end comes into view or the items change, not on a new onLoadMore: Apollo ends a
    // failed page before loadMoreFailed is set, and a call in that gap would retry the page.
    if (shouldLoadMore) loadMore();
  }, [shouldLoadMore, items]);

  const now = useMinuteClock();
  const loaderItem = virtualItems.find((virtualItem) => virtualItem.index === items.length);

  return (
    <div ref={scrollRef} className="h-full overflow-y-auto overscroll-contain">
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        <div role="listbox" aria-label="Report queue" aria-multiselectable="true">
          {virtualItems.map((virtualItem) => {
            const item = items[virtualItem.index];
            if (item === undefined) return null;
            const { topReason, otherReasonCount } = topReasonOf(item.reasonCounts);
            return (
              <QueueRow
                key={virtualItem.key}
                id={item.id}
                type={item.type}
                title={item.title ?? null}
                body={item.body}
                communityName={item.community.name}
                authorUsername={item.author.username}
                topReason={topReason}
                otherReasonCount={otherReasonCount}
                reportCount={item.reportCount}
                firstReportedAt={item.firstReportedAt}
                age={formatRelativeTime(item.firstReportedAt, now)}
                position={virtualItem.index + 1}
                queueSize={totalCount}
                start={virtualItem.start}
                height={virtualItem.size}
                isActive={item.id === activeId}
                isSelected={selectedIds.has(item.id)}
                isTabStop={virtualItem.index === tabStopIndex}
                onActivate={onActivate}
                onToggleSelect={onToggleSelect}
              />
            );
          })}
        </div>
        {/* Outside the listbox: a listbox may hold only options. */}
        {loaderItem && (
          <div
            className="absolute top-0 left-0 flex w-full items-center justify-center gap-3 px-4 text-sm text-fg-muted"
            style={{ height: loaderItem.size, transform: `translateY(${loaderItem.start}px)` }}
          >
            {loadMoreFailed ? (
              <>
                <p role="alert">Couldn&apos;t load more reports.</p>
                <Button size="sm" onClick={onLoadMore}>
                  Retry
                </Button>
              </>
            ) : (
              <>
                <Spinner label="Loading more reports" />
                <span aria-hidden="true">Loading more…</span>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// The time for the ages in the rows; it moves on every minute, so the ages stay true.
function useMinuteClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), MINUTE_MS);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}
