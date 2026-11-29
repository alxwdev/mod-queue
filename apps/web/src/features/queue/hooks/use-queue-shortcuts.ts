import { useHotkeys } from '@/features/shortcuts/use-hotkeys';

type QueueShortcutsOptions = {
  /** The item that `x` and `a` act on: the item of the open sheet, else the active one. */
  currentId: string | null;
  /** Makes the next (`1`) or the previous (`-1`) item active. */
  move: (delta: 1 | -1) => void;
  toggleSelect: (id: string) => void;
  approve: (ids: readonly string[]) => void;
  undo: () => void;
};

/**
 * Connects the single-key shortcuts of the queue to the queue screen: `j`, `k`, `x`, `a` and `z`.
 * `r` and `b` open the remove and ban dialogs, which come in task 9.2.
 */
export function useQueueShortcuts({
  currentId,
  move,
  toggleSelect,
  approve,
  undo,
}: QueueShortcutsOptions) {
  useHotkeys({
    next: () => move(1),
    previous: () => move(-1),
    toggleSelect: () => {
      if (currentId !== null) toggleSelect(currentId);
    },
    approve: () => {
      if (currentId !== null) approve([currentId]);
    },
    undo,
  });
}
