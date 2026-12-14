import {
  defaultRangeExtractor,
  measureElement,
  type Range,
  type ScrollToOptions,
  useVirtualizer,
} from '@tanstack/react-virtual';
import {
  type FocusEvent,
  type KeyboardEvent,
  type Ref,
  useCallback,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useRef,
} from 'react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type { QueueItemFieldsFragment } from '@/gql/graphql';
import { formatRelativeTime } from '@/lib/format/relative-time';
import { useMediaQuery } from '@/lib/hooks/use-media-query';
import { useMinuteClock } from '@/lib/hooks/use-minute-clock';
import { QueueRow, topReasonOf } from './queue-row';

// The row heights of design.md, as least heights: text spacing of a user style sheet (WCAG 1.4.12)
// makes the rows higher. Below md, a row has a fourth line.
const ROW_HEIGHT_PX = { desktop: 72, phone: 88 };
const PHONE_QUERY = '(width < 48rem)';
const OVERSCAN = 8;
// The next page loads when one of the last 10 loaded items renders.
const LOAD_MORE_THRESHOLD = 10;
// The element id of a row is this prefix and the item id (QueueRow).
const ROW_ID_PREFIX = 'queue-row-';

/** The item id of a row element, else `null`. */
function rowIdOf(target: EventTarget): string | null {
  return target instanceof HTMLElement && target.id.startsWith(ROW_ID_PREFIX)
    ? target.id.slice(ROW_ID_PREFIX.length)
    : null;
}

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
  /** A row that is not active got the focus (Tab, a click): it must become active. */
  onFocusRow: (id: string) => void;
  onToggleSelect: (id: string) => void;
  /** `↓` / `↑`: the next or the previous item becomes active. */
  onMove: (delta: 1 | -1) => void;
  /** `Home` / `End`: the first or the last loaded item becomes active. */
  onMoveTo: (position: 'first' | 'last') => void;
  /** `Enter` on a row. */
  onOpen: (id: string) => void;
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
  onFocusRow,
  onToggleSelect,
  onMove,
  onMoveTo,
  onOpen,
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
    // Only the resize observer measures a row. A row that mounts keeps the height it had, else
    // gets `rowHeight`, so a mount reads no layout.
    measureElement: (element, entry, instance) =>
      entry
        ? measureElement(element, entry, instance)
        : (instance.itemSizeCache.get(getItemKey(instance.indexFromElement(element))) ?? rowHeight),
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

  // The keys and the preview act on the active item: it must be the focused row, the one that
  // screen readers have read. The tab stop is not active while a link names an item without a row.
  function handleFocus(event: FocusEvent<HTMLDivElement>) {
    const rowId = rowIdOf(event.target);
    if (rowId !== null && rowId !== activeId) onFocusRow(rowId);
  }

  // The keys of the listbox (architecture.md, "Keyboard model"); they work also while the
  // single-key shortcuts are off. A key with a modifier is not one of them.
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    // Space and Enter act on the focused row, the one that screen readers have read.
    const rowId = rowIdOf(event.target);
    switch (event.key) {
      case 'ArrowDown':
        onMove(1);
        break;
      case 'ArrowUp':
        onMove(-1);
        break;
      case 'Home':
        onMoveTo('first');
        break;
      // The next page loads by itself when the last rows render.
      case 'End':
        onMoveTo('last');
        break;
      case ' ':
        if (rowId !== null) onToggleSelect(rowId);
        break;
      case 'Enter':
        if (rowId !== null) onOpen(rowId);
        break;
      default:
        return;
    }
    // The scroll container must not scroll by itself: the list scrolls to the active row.
    event.preventDefault();
  }

  return (
    <div ref={scrollRef} className="h-full overflow-y-auto overscroll-contain">
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {/* Roving tabindex (WAI-ARIA APG): the options take the focus, the listbox gets their keys. */}
        {/* eslint-disable-next-line jsx-a11y/interactive-supports-focus */}
        <div
          role="listbox"
          aria-label="Report queue"
          aria-multiselectable="true"
          onFocus={handleFocus}
          onKeyDown={handleKeyDown}
        >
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
                minHeight={rowHeight}
                measureRef={virtualizer.measureElement}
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
