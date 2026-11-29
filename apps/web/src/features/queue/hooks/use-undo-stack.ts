import { useApolloClient } from '@apollo/client/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { QueueItemFieldsFragment } from '@/gql/graphql';

/** One moderation batch that undo can revert. */
export type UndoEntry = {
  batchId: string;
  /** The `QueueItemFields` data of the batch's items, taken before the action. */
  items: QueueItemFieldsFragment[];
  /** What the batch did, as its toast said it: "Approved 3 items". */
  label: string;
};

const MAX_UNDO_ENTRIES = 20;

/**
 * Keeps the last 20 moderation batches in memory, newest last, and clears them when the acting
 * moderator changes: the API lets only the moderator who made a batch undo it.
 */
export function useUndoStack() {
  const client = useApolloClient();
  // The ref gives the current entries to two calls in the same event (two quick `z` presses must
  // take two different batches); the state re-renders `canUndo`.
  const entries = useRef<UndoEntry[]>([]);
  const [size, setSize] = useState(0);

  const replace = useCallback((next: UndoEntry[]) => {
    entries.current = next;
    setSize(next.length);
  }, []);

  // The moderator switcher resets the store, because the cache holds the previous moderator's data.
  useEffect(
    () =>
      client.onResetStore(() => {
        replace([]);
        return Promise.resolve();
      }),
    [client, replace],
  );

  /** Adds a batch on top; the oldest batch goes when the stack is full. */
  const push = useCallback(
    (entry: UndoEntry) => replace([...entries.current, entry].slice(-MAX_UNDO_ENTRIES)),
    [replace],
  );

  /** Takes the newest batch out of the stack, or returns null when the stack is empty. */
  const pop = useCallback(() => {
    const entry = entries.current.at(-1) ?? null;
    if (entry) replace(entries.current.slice(0, -1));
    return entry;
  }, [replace]);

  /** Takes the batch `batchId` out of the stack, or returns null when the stack does not hold it. */
  const take = useCallback(
    (batchId: string) => {
      const entry = entries.current.find((candidate) => candidate.batchId === batchId) ?? null;
      if (entry) replace(entries.current.filter((candidate) => candidate !== entry));
      return entry;
    },
    [replace],
  );

  return { canUndo: size > 0, push, pop, take };
}
