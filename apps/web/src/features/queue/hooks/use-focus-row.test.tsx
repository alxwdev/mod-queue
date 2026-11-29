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

function renderFocusRow(ids: readonly string[] = ['a', 'b', 'c']) {
  const handle: QueueListHandle = { scrollToIndex: jest.fn() };
  const { result, unmount } = renderHook(() => useFocusRow(ids, { current: handle }));
  return { focusRow: result.current, handle, unmount };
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

  it('does not scroll for an item that is not loaded', () => {
    const { focusRow, handle } = renderFocusRow();

    act(() => focusRow('x'));

    expect(handle.scrollToIndex).not.toHaveBeenCalled();
  });
});
