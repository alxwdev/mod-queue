/** The interaction state of the queue: the active item and the items selected for a bulk action. */
export interface QueueUiState {
  activeId: string | null;
  selectedIds: ReadonlySet<string>;
}

export type QueueUiAction =
  // The loaded list changed (filters, pages, evictions). `previousIds` is the list before, so an
  // active item that is gone can give its place to the item that moved up into it.
  | { type: 'itemsChanged'; ids: readonly string[]; previousIds: readonly string[] }
  | { type: 'move'; delta: 1 | -1; ids: readonly string[] }
  | { type: 'moveTo'; position: 'first' | 'last'; ids: readonly string[] }
  | { type: 'activate'; id: string }
  // `limit` is the largest size of the selection.
  | { type: 'toggleSelect'; id: string; limit: number }
  | { type: 'selectAll'; ids: readonly string[]; limit: number }
  | { type: 'clearSelection' }
  // `ids` is the order before the removal.
  | { type: 'removeItems'; removedIds: readonly string[]; ids: readonly string[] }
  | { type: 'restoreItems'; restoredIds: readonly string[] };

/**
 * The item that is active after `removed` leave the list: the first remaining item after the
 * active one, else the nearest one before it, else `null`. An active item that stays, stays.
 */
export function getNextActiveId(
  ids: readonly string[],
  removed: ReadonlySet<string>,
  activeId: string | null,
): string | null {
  if (activeId === null || !removed.has(activeId)) return activeId;
  const remains = (id: string) => !removed.has(id);
  // An active item that is not loaded (a link to it) has no place: then the first remaining one.
  const index = ids.indexOf(activeId);
  return (
    ids.slice(index + 1).find(remains) ?? ids.slice(0, Math.max(index, 0)).findLast(remains) ?? null
  );
}

function activeAfterItemsChanged(
  activeId: string | null,
  ids: readonly string[],
  previousIds: readonly string[],
): string | null {
  if (activeId === null) return ids[0] ?? null;
  if (ids.includes(activeId)) return activeId;
  const oldIndex = previousIds.indexOf(activeId);
  // An item that was never in the list (a link to it) did not leave it.
  if (oldIndex === -1) return activeId;
  return ids[oldIndex] ?? ids.at(-1) ?? null;
}

function withoutIds(selectedIds: ReadonlySet<string>, drop: (id: string) => boolean) {
  return new Set([...selectedIds].filter((id) => !drop(id)));
}

/** Applies a queue interaction to the active item and the selection. */
export function queueReducer(state: QueueUiState, action: QueueUiAction): QueueUiState {
  switch (action.type) {
    case 'itemsChanged': {
      const loaded = new Set(action.ids);
      return {
        activeId: activeAfterItemsChanged(state.activeId, action.ids, action.previousIds),
        selectedIds: withoutIds(state.selectedIds, (id) => !loaded.has(id)),
      };
    }
    case 'move': {
      if (action.ids.length === 0) return state;
      const index = state.activeId === null ? -1 : action.ids.indexOf(state.activeId);
      if (index === -1) return { ...state, activeId: action.ids[0] ?? null };
      // No wrap-around: the ends stop the move.
      const next = Math.min(Math.max(index + action.delta, 0), action.ids.length - 1);
      return { ...state, activeId: action.ids[next] ?? null };
    }
    case 'moveTo':
      return {
        ...state,
        activeId: (action.position === 'first' ? action.ids[0] : action.ids.at(-1)) ?? null,
      };
    case 'activate':
      return { ...state, activeId: action.id };
    case 'toggleSelect': {
      const selectedIds = new Set(state.selectedIds);
      if (selectedIds.delete(action.id)) return { ...state, selectedIds };
      if (selectedIds.size >= action.limit) return state;
      return { ...state, selectedIds: selectedIds.add(action.id) };
    }
    case 'selectAll': {
      const first = action.ids.slice(0, action.limit);
      const allSelected = first.every((id) => state.selectedIds.has(id));
      return { ...state, selectedIds: allSelected ? new Set() : new Set(first) };
    }
    case 'clearSelection':
      return { ...state, selectedIds: new Set() };
    case 'removeItems': {
      const removed = new Set(action.removedIds);
      return {
        activeId: getNextActiveId(action.ids, removed, state.activeId),
        selectedIds: withoutIds(state.selectedIds, (id) => removed.has(id)),
      };
    }
    case 'restoreItems':
      return { ...state, activeId: action.restoredIds[0] ?? state.activeId };
  }
}
