import { useHotkeys } from '@/features/shortcuts/use-hotkeys';

type QueueShortcutsOptions = {
  /** The item of the open sheet, else the active one: `x` acts on it. */
  currentId: string | null;
  /** The selected items in list order: `a` acts on them, or on the current item when none is. */
  selectedIds: readonly string[];
  /** Makes the next (`1`) or the previous (`-1`) item active. */
  move: (delta: 1 | -1) => void;
  toggleSelect: (id: string) => void;
  approve: (ids: readonly string[]) => void;
  undo: () => void;
  clearSelection: () => void;
};

/**
 * Connects the shortcuts of the queue to the queue screen: the single keys `j`, `k`, `x`, `a` and
 * `z`, and `Esc`, which a Radix layer or the preview handles first. `r` and `b` open the remove and
 * ban dialogs, which come in task 9.2.
 */
export function useQueueShortcuts({
  currentId,
  selectedIds,
  move,
  toggleSelect,
  approve,
  undo,
  clearSelection,
}: QueueShortcutsOptions) {
  useHotkeys({
    next: () => move(1),
    previous: () => move(-1),
    toggleSelect: () => {
      if (currentId !== null) toggleSelect(currentId);
    },
    approve: () => {
      if (selectedIds.length > 0) approve(selectedIds);
      else if (currentId !== null) approve([currentId]);
    },
    undo,
    escape: clearSelection,
  });
}
