import { type RefObject, useCallback, useEffect, useRef } from 'react';
import type { QueueListHandle } from '@/features/queue/components/queue-list';

// The row renders after the next commit of React; the frames give the virtualizer time to render it.
const MAX_TRIES = 10;

/**
 * Returns `focusRow(id)`: it scrolls the virtualized list to the row of the item and focuses the row
 * when it has rendered. `focusItem(id)` also takes `null`, for the empty-state heading of the queue.
 */
export function useFocusRow(
  ids: readonly string[],
  listRef: RefObject<QueueListHandle | null>,
  emptyStateRef: RefObject<HTMLElement | null>,
) {
  const frameRef = useRef<number | null>(null);
  // Radix calls the close handler of a dialog in a timeout, also after the screen has unmounted: a
  // row with the same id then belongs to another screen, where its focus would make it active.
  const isMountedRef = useRef(false);

  const cancel = useCallback(() => {
    if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      cancel();
    };
  }, [cancel]);

  const focusWhenRendered = useCallback(
    (find: () => HTMLElement | null, options?: FocusOptions) => {
      if (!isMountedRef.current) return;
      // Only the newest target gets the focus: an older wait would take it back while j is held.
      cancel();
      let tries = 0;
      const tryFocus = () => {
        tries += 1;
        const element = find();
        if (element) {
          frameRef.current = null;
          element.focus(options);
        } else {
          frameRef.current = tries < MAX_TRIES ? window.requestAnimationFrame(tryFocus) : null;
        }
      };
      frameRef.current = window.requestAnimationFrame(tryFocus);
    },
    [cancel],
  );

  const focusRow = useCallback(
    (id: string) => {
      const index = ids.indexOf(id);
      if (index !== -1) listRef.current?.scrollToIndex(index, { align: 'auto' });
      // The list has scrolled already; the browser would scroll the row to the edge of the view.
      focusWhenRendered(() => document.getElementById(`queue-row-${id}`), { preventScroll: true });
    },
    [ids, listRef, focusWhenRendered],
  );

  /** The row of `id`, or the empty-state heading when no item is left (`null`). */
  const focusItem = useCallback(
    (id: string | null) => {
      if (id === null) focusWhenRendered(() => emptyStateRef.current);
      else focusRow(id);
    },
    [emptyStateRef, focusRow, focusWhenRendered],
  );

  return { focusRow, focusItem };
}
