import { act, renderHook } from '@testing-library/react';
import { useDebouncedValue } from './use-debounced-value';

const DELAY_MS = 300;

function renderDebounced(initial: string) {
  return renderHook(({ value }) => useDebouncedValue(value, DELAY_MS), {
    initialProps: { value: initial },
  });
}

describe('useDebouncedValue', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('gives the first value at once', () => {
    const { result } = renderDebounced('a');

    expect(result.current).toBe('a');
  });

  it('gives a new value after the delay, not before', () => {
    const { result, rerender } = renderDebounced('a');

    rerender({ value: 'ab' });
    act(() => jest.advanceTimersByTime(DELAY_MS - 1));
    expect(result.current).toBe('a');

    act(() => jest.advanceTimersByTime(1));
    expect(result.current).toBe('ab');
  });

  it('starts the delay again with each change, and skips the values in between', () => {
    const { result, rerender } = renderDebounced('a');

    rerender({ value: 'ab' });
    act(() => jest.advanceTimersByTime(DELAY_MS - 1));
    rerender({ value: 'abc' });
    act(() => jest.advanceTimersByTime(DELAY_MS - 1));
    expect(result.current).toBe('a');

    act(() => jest.advanceTimersByTime(1));
    expect(result.current).toBe('abc');
  });

  it('leaves no timer behind on unmount', () => {
    const { rerender, unmount } = renderDebounced('a');

    rerender({ value: 'ab' });
    unmount();

    expect(jest.getTimerCount()).toBe(0);
  });
});
