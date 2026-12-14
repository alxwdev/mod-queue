import { act, render, renderHook, screen } from '@testing-library/react';
import type { QueueListHandle } from '@/features/queue/components/queue-list';
import { useFocusRow } from './use-focus-row';

const MAX_FRAMES = 10;

// The rows that the list has rendered; a row of the list has the id `queue-row-<content id>`.
function Rows({ ids }: { ids: readonly string[] }) {
  return ids.map((id) => (
    <button key={id} id={`queue-row-${id}`} type="button">
      {id}
    </button>
  ));
}

// The heading of the empty state, which the queue renders when no item is left.
function EmptyHeading() {
  return <h2 tabIndex={-1}>Queue is clear</h2>;
}

function renderFocusRow(ids: readonly string[] = ['a', 'b', 'c']) {
  const handle: QueueListHandle = { scrollToIndex: jest.fn() };
  const emptyStateRef = {
    get current() {
      return screen.queryByRole('heading', { name: 'Queue is clear' });
    },
  };
  const { result, unmount } = renderHook(() =>
    useFocusRow(ids, { current: handle }, emptyStateRef),
  );
  return { ...result.current, handle, unmount };
}

function nextFrames(count: number) {
  for (let frame = 0; frame < count; frame += 1) act(() => jest.advanceTimersToNextFrame());
}

describe('useFocusRow', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('scrolls the list to the row and focuses it on the next frame', () => {
    render(<Rows ids={['a', 'b']} />);
    const { focusRow, handle } = renderFocusRow();

    act(() => focusRow('b'));

    expect(handle.scrollToIndex).toHaveBeenCalledWith(1, { align: 'auto' });
    expect(screen.getByRole('button', { name: 'b' })).not.toHaveFocus();

    nextFrames(1);

    expect(screen.getByRole('button', { name: 'b' })).toHaveFocus();
  });

  it('waits up to 10 frames for the row to render', () => {
    const { rerender } = render(<Rows ids={['a']} />);
    const { focusRow } = renderFocusRow();

    act(() => focusRow('b'));
    nextFrames(MAX_FRAMES - 1);
    rerender(<Rows ids={['a', 'b']} />);
    nextFrames(1);

    expect(screen.getByRole('button', { name: 'b' })).toHaveFocus();
  });

  it('stops waiting after 10 frames', () => {
    const { rerender } = render(<Rows ids={['a']} />);
    const { focusRow } = renderFocusRow();

    act(() => focusRow('b'));
    nextFrames(MAX_FRAMES);
    rerender(<Rows ids={['a', 'b']} />);
    nextFrames(MAX_FRAMES);

    expect(screen.getByRole('button', { name: 'b' })).not.toHaveFocus();
  });

  it('stops the wait for a row when another row is to get the focus', () => {
    const { rerender } = render(<Rows ids={['b']} />);
    const { focusRow } = renderFocusRow();

    // Row a is not rendered yet; row b is.
    act(() => focusRow('a'));
    act(() => focusRow('b'));
    nextFrames(1);
    rerender(<Rows ids={['a', 'b']} />);
    nextFrames(MAX_FRAMES);

    expect(screen.getByRole('button', { name: 'b' })).toHaveFocus();
  });

  it('stops waiting when the list unmounts', () => {
    const { rerender } = render(<Rows ids={[]} />);
    const { focusRow, unmount } = renderFocusRow();

    act(() => focusRow('a'));
    unmount();
    rerender(<Rows ids={['a']} />);
    nextFrames(MAX_FRAMES);

    expect(screen.getByRole('button', { name: 'a' })).not.toHaveFocus();
  });

  // Radix calls the close handler of a dialog in a timeout, also after the screen has unmounted. A
  // row with the same id then belongs to another screen, where its focus would make it active.
  it('does nothing when it is called after the list has unmounted', () => {
    render(<Rows ids={['a']} />);
    const { focusRow, unmount } = renderFocusRow();
    unmount();

    act(() => focusRow('a'));
    nextFrames(1);

    expect(screen.getByRole('button', { name: 'a' })).not.toHaveFocus();
  });

  it('does not scroll for an item that is not loaded', () => {
    const { focusRow, handle } = renderFocusRow();

    act(() => focusRow('x'));

    expect(handle.scrollToIndex).not.toHaveBeenCalled();
  });

  describe('focusItem', () => {
    it('focuses the row of an item', () => {
      render(<Rows ids={['a', 'b']} />);
      const { focusItem, handle } = renderFocusRow();

      act(() => focusItem('b'));
      nextFrames(1);

      expect(handle.scrollToIndex).toHaveBeenCalledWith(1, { align: 'auto' });
      expect(screen.getByRole('button', { name: 'b' })).toHaveFocus();
    });

    it('focuses the empty-state heading for no item, when the heading has rendered', () => {
      const { rerender } = render(<Rows ids={['a']} />);
      const { focusItem } = renderFocusRow();

      act(() => focusItem(null));
      nextFrames(MAX_FRAMES - 1);
      rerender(<EmptyHeading />);
      nextFrames(1);

      expect(screen.getByRole('heading', { name: 'Queue is clear' })).toHaveFocus();
    });

    it('stops the wait for the empty-state heading when a row is to get the focus', () => {
      const { rerender } = render(<Rows ids={['a']} />);
      const { focusItem } = renderFocusRow();

      act(() => focusItem(null));
      act(() => focusItem('a'));
      nextFrames(1);
      rerender(<EmptyHeading />);
      nextFrames(MAX_FRAMES);

      expect(screen.getByRole('heading', { name: 'Queue is clear' })).not.toHaveFocus();
    });
  });
});
