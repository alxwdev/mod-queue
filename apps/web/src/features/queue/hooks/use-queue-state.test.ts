import { act, renderHook } from '@testing-library/react';
import { useQueueState } from './use-queue-state';

function itemsOf(...ids: string[]) {
  return ids.map((id) => ({ id }));
}

function renderUseQueueState(items: readonly { id: string }[], initialActiveId: string | null) {
  return renderHook((props) => useQueueState(props.items, initialActiveId), {
    initialProps: { items },
  });
}

describe('useQueueState', () => {
  it('makes the first item active when the items load', () => {
    const { result, rerender } = renderUseQueueState([], null);
    expect(result.current.activeId).toBeNull();

    rerender({ items: itemsOf('a', 'b', 'c') });

    expect(result.current.activeId).toBe('a');
    expect(result.current.ids).toEqual(['a', 'b', 'c']);
  });

  it('starts from the given item, also when it is not loaded', () => {
    const { result, rerender } = renderUseQueueState([], 'x');

    rerender({ items: itemsOf('a', 'b') });

    expect(result.current.activeId).toBe('x');
  });

  it('follows the changes of the list', () => {
    const { result, rerender } = renderUseQueueState(itemsOf('a', 'b', 'c', 'd', 'e'), null);
    act(() => {
      result.current.dispatch({ type: 'activate', id: 'c' });
      result.current.dispatch({ type: 'toggleSelect', id: 'b', limit: 200 });
      result.current.dispatch({ type: 'toggleSelect', id: 'd', limit: 200 });
    });

    // Item c leaves the list: item d moves up into its place.
    rerender({ items: itemsOf('a', 'b', 'd', 'e') });
    expect(result.current.activeId).toBe('d');
    expect(result.current.selectedIds).toEqual(new Set(['b', 'd']));

    // Items b and d leave: d was at index 2, and the list now ends before it.
    rerender({ items: itemsOf('a', 'e') });
    expect(result.current.activeId).toBe('e');
    expect(result.current.selectedIds).toEqual(new Set());
  });
});
