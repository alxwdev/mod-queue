import { useApolloClient } from '@apollo/client/react';
import { act, renderHook } from '@testing-library/react';
import { ApolloProvider } from '@/lib/apollo/apollo-provider';
import { buildQueueItem } from '@/test/fixtures/queue';
import { type UndoEntry, useUndoStack } from './use-undo-stack';

function entry(n: number): UndoEntry {
  return {
    batchId: `batch-${n}`,
    items: [buildQueueItem({ id: `content-${String(n).padStart(5, '0')}` })],
    label: 'Approved',
  };
}

function renderUndoStack() {
  return renderHook(() => ({ stack: useUndoStack(), client: useApolloClient() }), {
    wrapper: ApolloProvider,
  });
}

describe('useUndoStack', () => {
  it('starts empty', () => {
    const { result } = renderUndoStack();

    expect(result.current.stack.canUndo).toBe(false);
    let popped: UndoEntry | null = entry(0);
    act(() => {
      popped = result.current.stack.pop();
    });
    expect(popped).toBeNull();
  });

  it('pops the newest batch first', () => {
    const { result } = renderUndoStack();

    act(() => {
      result.current.stack.push(entry(1));
      result.current.stack.push(entry(2));
    });
    expect(result.current.stack.canUndo).toBe(true);

    const popped: (UndoEntry | null)[] = [];
    act(() => {
      popped.push(result.current.stack.pop());
    });
    expect(result.current.stack.canUndo).toBe(true);
    act(() => {
      popped.push(result.current.stack.pop());
    });

    expect(popped).toEqual([entry(2), entry(1)]);
    expect(result.current.stack.canUndo).toBe(false);
  });

  it('gives two pops in the same event two different batches', () => {
    const { result } = renderUndoStack();
    act(() => {
      result.current.stack.push(entry(1));
      result.current.stack.push(entry(2));
    });

    const popped: (UndoEntry | null)[] = [];
    act(() => {
      popped.push(result.current.stack.pop(), result.current.stack.pop());
    });

    expect(popped).toEqual([entry(2), entry(1)]);
  });

  it('takes a batch by its id and keeps the others in order', () => {
    const { result } = renderUndoStack();
    act(() => {
      [1, 2, 3].forEach((n) => result.current.stack.push(entry(n)));
    });

    let taken: UndoEntry | null = null;
    act(() => {
      taken = result.current.stack.take('batch-2');
    });
    expect(taken).toEqual(entry(2));

    let missing: UndoEntry | null = entry(0);
    act(() => {
      missing = result.current.stack.take('batch-2');
    });
    expect(missing).toBeNull();

    const popped: (UndoEntry | null)[] = [];
    act(() => {
      popped.push(result.current.stack.pop(), result.current.stack.pop());
    });
    expect(popped).toEqual([entry(3), entry(1)]);
    expect(result.current.stack.canUndo).toBe(false);
  });

  it('keeps at most 20 batches and drops the oldest', () => {
    const { result } = renderUndoStack();
    act(() => {
      for (let n = 1; n <= 21; n += 1) result.current.stack.push(entry(n));
    });

    const popped: (UndoEntry | null)[] = [];
    act(() => {
      for (let n = 1; n <= 21; n += 1) popped.push(result.current.stack.pop());
    });

    expect(popped).toHaveLength(21);
    expect(popped.slice(0, 20).map((batch) => batch?.batchId)).toEqual(
      Array.from({ length: 20 }, (_, index) => `batch-${21 - index}`),
    );
    expect(popped[20]).toBeNull();
  });

  it('clears the batches when the moderator changes (the store is reset)', async () => {
    const { result } = renderUndoStack();
    act(() => {
      result.current.stack.push(entry(1));
      result.current.stack.push(entry(2));
    });

    await act(async () => {
      await result.current.client.resetStore();
    });

    expect(result.current.stack.canUndo).toBe(false);
    let popped: UndoEntry | null = entry(0);
    act(() => {
      popped = result.current.stack.pop();
    });
    expect(popped).toBeNull();
  });
});
