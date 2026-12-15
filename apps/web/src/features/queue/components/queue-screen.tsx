'use client';

import { useApolloClient } from '@apollo/client/react';
import { MAX_BULK_IDS, type ModerationFormValues } from '@modqueue/shared';
import dynamic from 'next/dynamic';
import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAnnounce } from '@/components/feedback/announcer';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { Button } from '@/components/ui/button';
import { toastListOf } from '@/components/ui/toast';
import type { ModerationMode } from '@/features/moderation-form/form-defaults';
import { CONTENT_PREVIEW_QUERY } from '@/features/queue/graphql/queue.graphql';
import { useFocusRow } from '@/features/queue/hooks/use-focus-row';
import { useModeration } from '@/features/queue/hooks/use-moderation';
import { useQueue } from '@/features/queue/hooks/use-queue';
import { useQueueSearchParams } from '@/features/queue/hooks/use-queue-search-params';
import { useQueueShortcuts } from '@/features/queue/hooks/use-queue-shortcuts';
import { useQueueState } from '@/features/queue/hooks/use-queue-state';
import { readQueueItems } from '@/features/queue/lib/queue-cache';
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
import { REMOVAL_REASONS_QUERY } from '@/features/removal-reasons/removal-reasons.graphql';
import type { QueueItemFieldsFragment } from '@/gql/graphql';
import { formatCount } from '@/lib/format/number';
import { useLayoutMode } from '@/lib/hooks/use-layout-mode';
import { ActionBar } from './action-bar';
import { BulkBar, formatSelectedCount, SelectAllCheckbox } from './bulk-bar';
import { ItemSheet } from './item-sheet';
import { PreviewPane, type PreviewPaneHandle } from './preview-pane';
import { QueueList, type QueueListHandle } from './queue-list';
import { QueueListSkeleton } from './queue-skeleton';
import { QueueToolbar, type QueueToolbarHandle } from './queue-toolbar';

// One function for the dialog and for its preload: Turbopack makes other chunks for an `import()`
// inside `dynamic()`, so a preload with its own `import()` would load the code twice.
async function loadModerationDialog() {
  const { ModerationDialog } = await import('@/features/moderation-form/moderation-dialog');
  return ModerationDialog;
}

const ModerationDialog = dynamic(loadModerationDialog, { ssr: false });

// On desktop the URL follows the active item after this pause, so holding j writes it once.
const ITEM_URL_DELAY_MS = 150;
// Screen readers hear the size of the selection after this pause, so quick changes are read once.
const SELECTION_ANNOUNCE_DELAY_MS = 500;
const IDLE_FALLBACK_MS = 200;

/** Runs `callback` when the browser is idle; returns a function that cancels the wait. */
function whenIdle(callback: () => void) {
  if ('requestIdleCallback' in window) {
    const handle = window.requestIdleCallback(callback);
    return () => window.cancelIdleCallback(handle);
  }
  // Older versions of Safari do not have it.
  const timer = setTimeout(callback, IDLE_FALLBACK_MS);
  return () => clearTimeout(timer);
}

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
  const {
    items,
    totalCount,
    hasNextPage,
    isLoading,
    isRefreshing,
    error,
    loadMoreError,
    loadMore,
    refetch,
  } = useQueue();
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
  // Whether an undo was sent with the focus on the empty-state heading.
  const leavesEmptyStateRef = useRef(false);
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
  const moderation = useModeration({ queueVariables, onToastUndo: focusRestored });
  const selectAllRef = useRef<HTMLButtonElement>(null);
  const bulkBarRef = useRef<HTMLDivElement>(null);
  // The changes that the moderator made to the selection since the last action. The toast of an
  // action says what happened to the selected items, so its change is not announced.
  const [selectionChanges, setSelectionChanges] = useState(0);
  // Whether the focus was in the bulk bar before the last of these changes.
  const wasBulkBarFocusedRef = useRef(false);
  // The moderation dialog and what it acts on. It stays mounted while it is closed, so that it can
  // fade out; `null` until the browser is idle for the first time.
  const [dialog, setDialog] = useState<{
    open: boolean;
    mode: ModerationMode;
    targets: QueueItemFieldsFragment[];
  } | null>(null);
  // The element that had the focus when the dialog opened; null after a submit.
  const dialogOpenerRef = useRef<HTMLElement | null>(null);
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

  /**
   * Runs an action on `targetIds` with `send`: the next item becomes active before the items leave
   * the list.
   */
  function runCommand(targetIds: readonly string[], send: () => void) {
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
    send();
  }

  // The promises of `moderation` never reject; the hook shows the toasts.
  function approve(targetIds: readonly string[]) {
    runCommand(targetIds, () => void moderation.approve(targetIds));
  }

  function openDialog(mode: ModerationMode, targetIds: readonly string[]) {
    // From the cache: the item of a link may not be in the list. Until its details have loaded,
    // there is nothing to show in the dialog.
    const targets = readQueueItems(client.cache, targetIds);
    if (targets.length < targetIds.length) return;
    dialogOpenerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setDialog({ open: true, mode, targets });
  }

  function submitDialog(values: ModerationFormValues) {
    if (dialog === null) return;
    // The focus goes on to the next item, not back.
    dialogOpenerRef.current = null;
    const targetIds = dialog.targets.map((item) => item.id);
    runCommand(targetIds, () => {
      if (values.action === 'remove') void moderation.remove(targetIds, values);
      else void moderation.ban(targetIds, values);
    });
  }

  /** Moves the focus when the moderation dialog has closed, after a submit or a cancel. */
  function focusAfterDialog(event: Event) {
    event.preventDefault();
    const opener = dialogOpenerRef.current;
    if (isSheetOpen) {
      // The row is behind the sheet.
      if (opener) opener.focus();
      else sheetPreviewRef.current?.focus();
    } else if (activeId !== null && !ids.includes(activeId)) {
      // The item of a link, which has no row.
      opener?.focus();
    } else {
      focusItem(activeId);
    }
  }

  /** `z`: undoes the last action; its first restored item becomes active and gets the focus. */
  function undo() {
    const focused = document.activeElement;
    leavesEmptyStateRef.current = focused !== null && focused === emptyStateRef.current;
    // The promise never rejects; the hook shows the toasts.
    void moderation.undoLast().then((result) => {
      leavesEmptyStateRef.current = false;
      // An empty stack, for example after a moderator switch (B7). Not a toast: in the item sheet,
      // a toast would take the next Esc (B11).
      if (result === null) announce('Nothing to undo.');
      else if (result.ok) focusRestored(result.restoredIds, focused);
    });
  }

  /** After an undo by `z` or in a toast: the first restored item becomes active and gets the focus. */
  function focusRestored(restoredIds: string[], focused: Element | null) {
    // The moderator moved the focus while the undo was on its way (j, a click): it stays there.
    if (document.activeElement !== focused && document.activeElement !== document.body) return;
    const restored = new Set(restoredIds);
    // In list order: the API gives the items in another order.
    const inListOrder = idsRef.current.filter((id) => restored.has(id));
    const [firstId] = inListOrder;
    // An item that sorts after the loaded pages is not in the list.
    if (firstId === undefined) return;
    dispatch({ type: 'restoreItems', restoredIds: inListOrder });
    if (isSheetOpen) setParams({ item: firstId }, { history: 'replace' });
    else pendingFocusRef.current = { id: firstId };
  }

  function clearFilters() {
    // The button goes away with the filters: the focus goes to the filter controls.
    toolbarRef.current?.focusFilters();
    // As a filter change in the toolbar: the active item stays in the history entry before.
    setParams({ ...CLEARED_QUEUE_FILTERS, item: undefined }, { history: 'push' });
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

  // The same element while the ids and the selection stay, so the memoized toolbar skips `j` and `k`.
  const selectAll = useMemo(
    () => (
      <SelectAllCheckbox
        ref={selectAllRef}
        ids={ids}
        selectedIds={selectedIds}
        disabled={ids.length === 0}
        onToggle={() => changeSelection({ type: 'selectAll', ids, limit: MAX_BULK_IDS })}
      />
    ),
    [ids, selectedIds, changeSelection],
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
    // Radix calls this in a timeout, also after the screen has unmounted: a row with this id then
    // belongs to another screen, and its focus would make that row active there.
    if (listRef.current === null) return;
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

  // So that `r` and `b` open the dialog at once. The code alone is not enough: a dialog that mounts
  // with the key waits about 300 ms, because React delays what a Suspense boundary shows.
  useEffect(() => {
    if (isLoading) return;
    return whenIdle(() => {
      // Fire and forget: the dialog loads what is missing when it opens. Without the code it must
      // not mount, because the failed load would replace the queue with the error page.
      loadModerationDialog()
        .then(() => setDialog((current) => current ?? { open: false, mode: 'remove', targets: [] }))
        .catch(() => undefined);
      client
        .query({ query: REMOVAL_REASONS_QUERY, fetchPolicy: 'cache-first' })
        .catch(() => undefined);
    });
  }, [client, isLoading]);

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
    approve,
    remove: (targetIds) => openDialog('remove', targetIds),
    ban: (targetIds) => openDialog('ban', targetIds),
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
    // Radix moves the focus from a toast that closes, such as after its Undo, to the list of toasts.
    const focused = document.activeElement;
    if (canMoveFocus() || toastListOf(focused) === focused) focusItem(pending.id);
  });

  // An undo from the empty queue: its optimistic response takes the empty-state heading away, with
  // the focus. The first row gets it in the same task, when the list has rendered its rows, so that
  // NVDA does not read the document.
  useLayoutEffect(() => {
    const [firstId] = ids;
    if (!leavesEmptyStateRef.current || firstId === undefined) return;
    leavesEmptyStateRef.current = false;
    queueMicrotask(() => {
      if (document.activeElement !== document.body) return;
      document.getElementById(`queue-row-${firstId}`)?.focus({ preventScroll: true });
    });
  }, [ids]);

  // The sheet shows another item (an action, an undo, j or k), and the preview mounts again. A focus
  // inside the old preview is lost: it goes to the heading of the new item, as a focus on the sheet
  // itself does. Close keeps the focus. A layout effect, because after it Radix gives a lost focus to
  // the sheet itself, and NVDA reads that.
  const shownSheetItemRef = useRef<string | null>(null);
  useLayoutEffect(() => {
    const shownItem = shownSheetItemRef.current;
    shownSheetItemRef.current = isSheetOpen ? sheetItemId : null;
    // A sheet that opens focuses its preview itself.
    if (shownItem === null || !isSheetOpen || shownItem === sheetItemId) return;
    const focused = document.activeElement;
    const isLost =
      focused === null || focused === document.body || focused.getAttribute('role') === 'dialog';
    if (isLost) sheetPreviewRef.current?.focus();
  }, [isSheetOpen, sheetItemId]);

  // The filters and the sort of the results on screen. When the results of other ones arrive (a
  // filter change, Back or Forward), the item of the URL becomes active, as with a link: Back and
  // Forward restore the item of their history entry. A filter change leaves it out, so the first
  // item becomes active. The list scrolls to the active row, and screen readers hear the new count.
  // The first load is not a change. `itemsChanged` would keep an active item that is in the new
  // results too, so the item is set here.
  const viewKey = JSON.stringify(queueVariables);
  const [shownViewKey, setShownViewKey] = useState(viewKey);
  const isViewChanging = shownViewKey !== viewKey;
  if (!isLoading && error === undefined && isViewChanging) {
    setShownViewKey(viewKey);
    if (params.item === undefined) dispatch({ type: 'moveTo', position: 'first', ids });
    else dispatch({ type: 'activate', id: params.item });
  }
  const handledViewKey = useRef(shownViewKey);
  const hasCountToAnnounceRef = useRef(false);
  const scrollToActiveRow = useEffectEvent(() => {
    const index = activeId === null ? -1 : ids.indexOf(activeId);
    listRef.current?.scrollToIndex(Math.max(index, 0));
  });
  useEffect(() => {
    if (handledViewKey.current === shownViewKey) return;
    handledViewKey.current = shownViewKey;
    hasCountToAnnounceRef.current = true;
    scrollToActiveRow();
  }, [shownViewKey]);

  // Desktop: the URL names the active item, so a reload or a copied link opens it again. Below
  // desktop the URL names the item of the open sheet. Not while the results of another view load:
  // the list is empty then, and the item of the URL must wait for them. Next.js renders a new URL a
  // moment after pushState: a URL that changed after the timer started belongs to a newer view.
  useEffect(() => {
    if (layoutMode !== 'desktop' || isLoading || isViewChanging) return;
    const startUrl = window.location.href;
    const timer = window.setTimeout(() => {
      if (window.location.href !== startUrl) return;
      setParams({ item: activeId ?? undefined }, { history: 'replace' });
    }, ITEM_URL_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [activeId, isLoading, isViewChanging, layoutMode, setParams]);

  // The count of a list from the cache can be out of date: an undo raises only the count of the list
  // on screen. So the count is announced when the server has answered.
  const announceCount = useEffectEvent(() =>
    announce(`Showing ${formatCount(totalCount, 'report')}`),
  );
  const isCountFresh = !isRefreshing && error === undefined;
  useEffect(() => {
    if (!hasCountToAnnounceRef.current || !isCountFresh) return;
    hasCountToAnnounceRef.current = false;
    announceCount();
  }, [shownViewKey, isCountFresh]);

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
        // Not `activateItem`: a row that gets the focus does not open the sheet.
        onFocusRow={(id) => dispatch({ type: 'activate', id })}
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
        selectAll={selectAll}
        bulkBar={
          selectedIds.size > 0 ? (
            <BulkBar
              ref={bulkBarRef}
              selectedCount={selectedIds.size}
              onApprove={() => approve(bulkIds)}
              onRemove={() => openDialog('remove', bulkIds)}
              onBan={() => openDialog('ban', bulkIds)}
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
                    onApprove={() => approve([activeId])}
                    onRemove={() => openDialog('remove', [activeId])}
                    onBan={() => openDialog('ban', [activeId])}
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
              onApprove={() => approve([sheetItemId])}
              onRemove={() => openDialog('remove', [sheetItemId])}
              onBan={() => openDialog('ban', [sheetItemId])}
              hasShortcuts={bulkIds.length === 0}
            />
          )
        }
      />
      {dialog && (
        <ModerationDialog
          {...dialog}
          onOpenChange={(open) => setDialog({ ...dialog, open })}
          onSubmitted={submitDialog}
          onCloseAutoFocus={focusAfterDialog}
        />
      )}
    </div>
  );
}
