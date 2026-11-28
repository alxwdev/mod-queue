import { act, renderHook } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { createElement } from 'react';
import { useMediaQuery } from './use-media-query';

// A matchMedia whose result the test changes; it calls the listeners like a browser does.
function mockMatchMedia(initial: boolean) {
  let matches = initial;
  const listeners = new Set<() => void>();
  const spy = jest.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        get matches() {
          return matches;
        },
        media: query,
        addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
        removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
      }) as unknown as MediaQueryList,
  );
  return {
    setMatches(next: boolean) {
      matches = next;
      for (const listener of listeners) listener();
    },
    listenerCount: () => listeners.size,
    restore: () => spy.mockRestore(),
  };
}

describe('useMediaQuery', () => {
  let media: ReturnType<typeof mockMatchMedia>;

  afterEach(() => media.restore());

  it('returns whether the query matches and follows its changes', () => {
    media = mockMatchMedia(true);
    const { result } = renderHook(() => useMediaQuery('(width < 48rem)'));

    expect(result.current).toBe(true);

    act(() => media.setMatches(false));

    expect(result.current).toBe(false);
  });

  it('stops listening on unmount', () => {
    media = mockMatchMedia(false);
    const { unmount } = renderHook(() => useMediaQuery('(width < 48rem)'));

    expect(media.listenerCount()).toBe(1);

    unmount();

    expect(media.listenerCount()).toBe(0);
  });

  it('renders false on the server', () => {
    media = mockMatchMedia(true);
    function Probe() {
      return String(useMediaQuery('(width < 48rem)'));
    }

    expect(renderToString(createElement(Probe))).toBe('false');
  });
});
