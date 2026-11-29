import { useMemo, useReducer, useState } from 'react';
import { queueReducer } from '@/features/queue/lib/queue-reducer';

const NO_SELECTION: ReadonlySet<string> = new Set();

/** Keeps the active item and the selection of the queue in step with the loaded items. */
export function useQueueState(items: readonly { id: string }[], initialActiveId: string | null) {
  const ids = useMemo(() => items.map((item) => item.id), [items]);
  const [state, dispatch] = useReducer(queueReducer, {
    activeId: initialActiveId,
    selectedIds: NO_SELECTION,
  });

  // The update runs during the render, so no frame shows an active item that is no longer loaded.
  // The first render counts as a change from an empty list.
  const [knownIds, setKnownIds] = useState<readonly string[]>([]);
  if (knownIds !== ids) {
    setKnownIds(ids);
    dispatch({ type: 'itemsChanged', ids, previousIds: knownIds });
  }

  return { ...state, ids, dispatch };
}
