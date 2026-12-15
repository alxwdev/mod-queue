import { useHotkeys } from '@/features/shortcuts/use-hotkeys';

type QueueShortcutsOptions = {
  /** The item of the open sheet, else the active one: `x` acts on it. */
  currentId: string | null;
  /** The selected items in list order: the actions act on them, else on the current item. */
  selectedIds: readonly string[];
  /** Makes the next (`1`) or the previous (`-1`) item active. */
  move: (delta: 1 | -1) => void;
  toggleSelect: (id: string) => void;
  approve: (ids: readonly string[]) => void;
  /** Opens the remove dialog. */
  remove: (ids: readonly string[]) => void;
  /** Opens the ban dialog. */
  ban: (ids: readonly string[]) => void;
  undo: () => void;
  clearSelection: () => void;
};

/**
 * Connects the shortcuts of the queue to the queue screen: the single keys `j`, `k`, `x`, `a`, `r`,
 * `b` and `z`, `Ctrl` / `⌘` + `Z`, and `Esc`, which a Radix layer or the preview handles first.
 */
export function useQueueShortcuts({
  currentId,
  selectedIds,
  move,
  toggleSelect,
  approve,
  remove,
  ban,
  undo,
  clearSelection,
}: QueueShortcutsOptions) {
  const onTargets = (action: (ids: readonly string[]) => void) => () => {
    if (selectedIds.length > 0) action(selectedIds);
    else if (currentId !== null) action([currentId]);
  };

  useHotkeys({
    next: () => move(1),
    previous: () => move(-1),
    toggleSelect: () => {
      if (currentId !== null) toggleSelect(currentId);
    },
    approve: onTargets(approve),
    remove: onTargets(remove),
    ban: onTargets(ban),
    undo,
    undoWithModifier: undo,
    escape: clearSelection,
  });
}
