'use client';

import { useApolloClient } from '@apollo/client/react';
import { MAX_BULK_IDS } from '@modqueue/shared';
import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';
import { useAnnounce } from '@/components/feedback/announcer';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { Button } from '@/components/ui/button';
import { CONTENT_PREVIEW_QUERY } from '@/features/queue/graphql/queue.graphql';
import { useFocusRow } from '@/features/queue/hooks/use-focus-row';
import { useModeration } from '@/features/queue/hooks/use-moderation';
import { useQueue } from '@/features/queue/hooks/use-queue';
import { useQueueSearchParams } from '@/features/queue/hooks/use-queue-search-params';
import { useQueueShortcuts } from '@/features/queue/hooks/use-queue-shortcuts';
import { useQueueState } from '@/features/queue/hooks/use-queue-state';
import {
  getNextActiveId,
  queueReducer,
  type QueueUiAction,
} from '@/features/queue/lib/queue-reducer';
import {
  CLEARED_QUEUE_FILTERS,
  hasQueueFilters,
  toQueueVariables,
} from '@/features/queue/lib/queue-search-params';
import { formatCount } from '@/lib/format/number';
import { useLayoutMode } from '@/lib/hooks/use-layout-mode';
import { ActionBar } from './action-bar';
import { BulkBar, formatSelectedCount, SelectAllCheckbox } from './bulk-bar';
import { ItemSheet } from './item-sheet';
import { PreviewPane, type PreviewPaneHandle } from './preview-pane';
import { QueueList, type QueueListHandle } from './queue-list';
import { QueueListSkeleton } from './queue-skeleton';
import { QueueToolbar, type QueueToolbarHandle } from './queue-toolbar';

// On desktop the URL follows the active item after this pause, so holding j writes it once.
const ITEM_URL_DELAY_MS = 150;
// Screen readers hear the size of the selection after this pause, so quick changes are read once.
const SELECTION_ANNOUNCE_DELAY_MS = 500;

/**
 * A change moves the focus only from the queue region or `body`, never from the filters, menus or
 * the header (architecture.md, "Focus and announcement rules"). The region is the list, the preview
 * and the bulk bar (`data-queue-region`); the open item sheet moves its focus itself.
 */
function canMoveFocus() {
  const focused = document.activeElement;
  return (
    focused === null || focused === document.body || focused.closest('[data-queue-region]') !== null
  );
}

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
  // In list order. Phone has no selection UI (backlog N4): it hides a selection made before a
  // resize, so the keys do not act on it.
  const bulkIds = layoutMode === 'phone' ? [] : ids.filter((id) => selectedIds.has(id));
  const listRef = useRef<QueueListHandle>(null);
  const emptyStateRef = useRef<HTMLHeadingElement>(null);
  const { focusRow, focusItem } = useFocusRow(ids, listRef, emptyStateRef);
  // Where the focus goes after the next render: the row of an item, or the empty-state heading
  // (`null`). An action sets it before its items leave the list.
  const pendingFocusRef = useRef<{ id: string | null } | null>(null);
  // The loaded ids of the last render: the response of an undo arrives later.
  const idsRef = useRef(ids);
  useEffect(() => {
    idsRef.current = ids;
  });
  const previewRef = useRef<PreviewPaneHandle>(null);
  const sheetPreviewRef = useRef<PreviewPaneHandle>(null);
  const toolbarRef = useRef<QueueToolbarHandle>(null);
  const announce = useAnnounce();
  const client = useApolloClient();
  const queueVariables = toQueueVariables(params);
  const moderation = useModeration({ queueVariables });
  const selectAllRef = useRef<HTMLButtonElement>(null);
  const bulkBarRef = useRef<HTMLDivElement>(null);
  // The changes that the moderator made to the selection since the last action. The toast of an
  // action says what happened to the selected items, so its change is not announced.
  const [selectionChanges, setSelectionChanges] = useState(0);
  // Whether the focus was in the bulk bar before the last of these changes.
  const wasBulkBarFocusedRef = useRef(false);
  // Whether the `?item=` entry of the open sheet was pushed here: then closing goes back to the
  // entry before it, so Back after a close does not open the sheet again.
  const pushedItemRef = useRef(false);
  const isSheetOpen = layoutMode !== 'desktop' && params.item !== undefined;
  // After an action the sheet shows the next item at once. Next.js applies the `replaceState` to
  // `useSearchParams()` in a transition, so for a few frames the URL still names the handled item,
  // which the optimistic response has already marked as approved.
  const [sheetSwap, setSheetSwap] = useState<{ from: string; to: string } | null>(null);
  if (sheetSwap !== null && params.item !== sheetSwap.from) setSheetSwap(null);
  const sheetItemId =
    sheetSwap !== null && params.item === sheetSwap.from ? sheetSwap.to : (params.item ?? activeId);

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

  /** `Enter` on a row: desktop moves the focus to the preview, tablet and phone open the sheet. */
  function openItem(id: string) {
    activateItem(id);
    if (layoutMode !== 'desktop') return;
    // The preview of an item that was not active mounts in the next render.
    window.requestAnimationFrame(() => previewRef.current?.focus());
  }

  /** `Esc` in the desktop preview returns the focus to the row. */
  function leavePreview(event: KeyboardEvent) {
    // A Radix layer, such as a tooltip or a toast, prevents the Esc that closes it.
    if (event.key !== 'Escape' || event.defaultPrevented || activeId === null) return;
    event.preventDefault();
    focusRow(activeId);
  }

  /** Makes another item active: the focus follows it, or the open sheet shows it. */
  function navigate(action: Extract<QueueUiAction, { type: 'move' | 'moveTo' }>) {
    // The reducer is pure: it gives the item that becomes active.
    const { activeId: nextId } = queueReducer({ activeId, selectedIds }, action);
    dispatch(action);
    if (nextId === null) return;
    // The sheet holds the focus; replace, so Back closes the sheet and does not step through items.
    if (isSheetOpen) setParams({ item: nextId }, { history: 'replace' });
    else focusRow(nextId);
  }

  function closeItem() {
    if (pushedItemRef.current) {
      pushedItemRef.current = false;
      window.history.back();
    } else {
      setParams({ item: undefined }, { history: 'replace' });
    }
  }

  /** Approves `targetIds`: the next item becomes active before the items leave the list. */
  function runCommand(kind: 'approve', targetIds: readonly string[]) {
    const removed = new Set(targetIds);
    const nextId = getNextActiveId(ids, removed, activeId);
    // Before the mutation: its optimistic response takes the items out of `ids` at once.
    dispatch({ type: 'removeItems', removedIds: targetIds, ids });
    setSelectionChanges(0);
    // The rows are behind the open sheet, which keeps the focus.
    if (!isSheetOpen) pendingFocusRef.current = { id: nextId };
    if (isSheetOpen && params.item !== undefined && removed.has(params.item)) {
      // Replace, not push: Back must not show the handled item again.
      if (nextId === null) {
        closeItem();
      } else {
        setSheetSwap({ from: params.item, to: nextId });
        setParams({ item: nextId }, { history: 'replace' });
      }
    }
    // The promise never rejects; the hook shows the toasts.
    void moderation[kind](targetIds);
  }

  /** `z`: undoes the last action; its first restored item becomes active and gets the focus. */
  function undo() {
    const focused = document.activeElement;
    // The promise never rejects; the hook shows the toasts.
    void moderation.undoLast().then((result) => {
      if (!result?.ok) return;
      // The moderator moved the focus while the undo was on its way (j, a click): it stays there.
      if (document.activeElement !== focused && document.activeElement !== document.body) return;
      const restored = new Set(result.restoredIds);
      // In list order: the API gives the items in another order.
      const restoredIds = idsRef.current.filter((id) => restored.has(id));
      const [firstId] = restoredIds;
      // An item that sorts after the loaded pages is not in the list.
      if (firstId === undefined) return;
      dispatch({ type: 'restoreItems', restoredIds });
      if (isSheetOpen) setParams({ item: firstId }, { history: 'replace' });
      else pendingFocusRef.current = { id: firstId };
    });
  }

  function clearFilters() {
    // The button goes away with the filters: the focus goes to the filter controls.
    toolbarRef.current?.focusFilters();
    setParams(CLEARED_QUEUE_FILTERS, { history: 'push' });
  }

  /** Changes the selection for the moderator, not after an action. */
  const changeSelection = useCallback(
    (action: Extract<QueueUiAction, { type: 'toggleSelect' | 'selectAll' | 'clearSelection' }>) => {
      wasBulkBarFocusedRef.current = bulkBarRef.current?.contains(document.activeElement) ?? false;
      dispatch(action);
      setSelectionChanges((count) => count + 1);
    },
    [dispatch],
  );

  function clearSelection() {
    changeSelection({ type: 'clearSelection' });
    // The bulk bar and its Clear button go away: the focus stays in the toolbar row.
    selectAllRef.current?.focus();
  }

  /** `Esc` clears the selection from the queue region, `body` and the select-all checkbox. */
  function escapeSelection() {
    if (bulkIds.length === 0) return;
    if (!canMoveFocus() && document.activeElement !== selectAllRef.current) return;
    changeSelection({ type: 'clearSelection' });
  }

  function focusActiveRow(event: Event) {
    if (activeId === null) {
      // The sheet closed after the last item: the queue is empty.
      event.preventDefault();
      focusItem(null);
      return;
    }
    // The active row is the tab stop, which the list always renders. An item that is not loaded
    // has no row: then Radix returns the focus to where it was.
    const row = document.getElementById(`queue-row-${activeId}`);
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
    (id: string) => {
      // Phone has no selection UI (backlog N4): x and Space would select items that nobody sees.
      if (layoutMode === 'phone') return;
      changeSelection({ type: 'toggleSelect', id, limit: MAX_BULK_IDS });
    },
    [changeSelection, layoutMode],
  );

  useQueueShortcuts({
    currentId: isSheetOpen ? sheetItemId : activeId,
    selectedIds: bulkIds,
    move: (delta) => navigate({ type: 'move', delta, ids }),
    toggleSelect,
    approve: (targetIds) => runCommand('approve', targetIds),
    undo,
    clearSelection: escapeSelection,
  });

  const announceSelection = useEffectEvent(() => announce(formatSelectedCount(selectedIds.size)));
  useEffect(() => {
    if (selectionChanges === 0) return;
    // The bulk bar went away with the focus (Esc, or x on the last selected item): the focus stays
    // in the toolbar row.
    if (wasBulkBarFocusedRef.current && bulkBarRef.current === null) selectAllRef.current?.focus();
    const timer = window.setTimeout(() => announceSelection(), SELECTION_ANNOUNCE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [selectionChanges]);

  // After an action or an undo, the focus follows the item when the list has rendered.
  useEffect(() => {
    const pending = pendingFocusRef.current;
    if (pending === null) return;
    pendingFocusRef.current = null;
    if (canMoveFocus()) focusItem(pending.id);
  });

  // The sheet shows another item (an action, an undo, j or k), and the preview mounts again. A focus
  // inside the old preview is lost, and Radix gives it to the sheet itself: it goes to the heading of
  // the new item. The title and Close of the sheet keep the focus.
  const shownSheetItemRef = useRef(sheetItemId);
  useEffect(() => {
    if (shownSheetItemRef.current === sheetItemId) return;
    shownSheetItemRef.current = sheetItemId;
    const focused = document.activeElement;
    const isLost =
      focused === null || focused === document.body || focused.getAttribute('role') === 'dialog';
    if (isSheetOpen && isLost) sheetPreviewRef.current?.focus();
  }, [isSheetOpen, sheetItemId]);

  // Desktop: the URL names the active item, so a reload or a copied link opens it again. Below
  // desktop the URL names the item of the open sheet.
  useEffect(() => {
    if (layoutMode !== 'desktop') return;
    const timer = window.setTimeout(
      () => setParams({ item: activeId ?? undefined }, { history: 'replace' }),
      ITEM_URL_DELAY_MS,
    );
    return () => window.clearTimeout(timer);
  }, [activeId, layoutMode, setParams]);

  // The filters and the sort of the results on screen. When the results of other ones arrive (a
  // filter change, Back or Forward), the first item becomes active, the list scrolls to the top and
  // screen readers hear the new count. The first load is not a change. `itemsChanged` would keep
  // an active item that is in the new results too, so the first one is set here.
  const viewKey = JSON.stringify(queueVariables);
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
          action={hasFilters && <Button onClick={clearFilters}>Clear filters</Button>}
          headingRef={emptyStateRef}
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
        onMove={(delta) => navigate({ type: 'move', delta, ids })}
        onMoveTo={(position) => navigate({ type: 'moveTo', position, ids })}
        onOpen={openItem}
      />
    );
  }

  return (
    // The toolbar stays while the results load, so the focus stays on the filter control.
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <QueueToolbar
        ref={toolbarRef}
        totalCount={error ? undefined : totalCount}
        isLoading={isLoading}
        selectAll={
          <SelectAllCheckbox
            ref={selectAllRef}
            ids={ids}
            selectedIds={selectedIds}
            disabled={ids.length === 0}
            onToggle={() => changeSelection({ type: 'selectAll', ids, limit: MAX_BULK_IDS })}
          />
        }
        bulkBar={
          selectedIds.size > 0 ? (
            <BulkBar
              ref={bulkBarRef}
              selectedCount={selectedIds.size}
              onApprove={() => runCommand('approve', bulkIds)}
              onClear={clearSelection}
            />
          ) : null
        }
      />
      {/*
       * CSS sets the columns (architecture.md, "Responsive layout"): the list, and from lg the
       * preview. Nothing moves when the layout mode is known; QueueSkeleton has the same grid.
       */}
      <div
        // The list and the preview are in the queue region (canMoveFocus).
        data-queue-region
        className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(22rem,2fr)_3fr]"
      >
        {isLoading ? (
          <QueueListSkeleton />
        ) : (
          <div className="min-h-0 overflow-y-auto rounded-lg border border-line bg-surface">
            {renderResults()}
          </div>
        )}
        {/* Not a control: it gets the Esc of the controls and the region of the preview. */}
        {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
        <div
          className="hidden min-h-0 overflow-hidden rounded-lg border border-line bg-surface lg:flex lg:flex-col"
          onKeyDown={leavePreview}
        >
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
              <PreviewPane
                ref={previewRef}
                key={activeId}
                contentId={activeId}
                actions={
                  <ActionBar
                    onApprove={() => runCommand('approve', [activeId])}
                    hasShortcuts={bulkIds.length === 0}
                  />
                }
              />
            ))}
        </div>
      </div>
      <ItemSheet
        open={isSheetOpen}
        contentId={sheetItemId}
        side={layoutMode === 'phone' ? 'full' : 'right'}
        onClose={closeItem}
        onCloseAutoFocus={focusActiveRow}
        previewRef={sheetPreviewRef}
        actions={
          sheetItemId !== null && (
            <ActionBar
              onApprove={() => runCommand('approve', [sheetItemId])}
              hasShortcuts={bulkIds.length === 0}
            />
          )
        }
      />
    </div>
  );
}
