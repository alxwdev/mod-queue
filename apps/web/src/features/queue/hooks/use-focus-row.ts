import { type RefObject, useCallback, useEffect, useRef } from 'react';
import type { QueueListHandle } from '@/features/queue/components/queue-list';

// The row renders after the next commit of React; the frames give the virtualizer time to render it.
const MAX_TRIES = 10;

/**
 * Returns `focusRow(id)`: it scrolls the virtualized list to the row of the item and focuses the row
 * when it has rendered.
 */
export function useFocusRow(ids: readonly string[], listRef: RefObject<QueueListHandle | null>) {
  const frameRef = useRef<number | null>(null);

  const cancel = useCallback(() => {
    if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
  }, []);

  useEffect(() => cancel, [cancel]);

  return useCallback(
    (id: string) => {
      // Only the newest row gets the focus: an older wait would take it back while j is held.
      cancel();
      const index = ids.indexOf(id);
      if (index !== -1) listRef.current?.scrollToIndex(index, { align: 'auto' });
      let tries = 0;
      const tryFocus = () => {
        tries += 1;
        const row = document.getElementById(`queue-row-${id}`);
        if (row) {
          frameRef.current = null;
          // The list has scrolled already; the browser would scroll the row to the edge of the view.
          row.focus({ preventScroll: true });
        } else {
          frameRef.current = tries < MAX_TRIES ? window.requestAnimationFrame(tryFocus) : null;
        }
      };
      frameRef.current = window.requestAnimationFrame(tryFocus);
    },
    [ids, listRef, cancel],
  );
}
