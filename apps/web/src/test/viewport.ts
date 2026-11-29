const REM_PX = 16;

/**
 * Makes `window.matchMedia` answer `(width < Nrem)` queries for a viewport of `width` px, and calls
 * the change listeners on `resize()` like a browser does. jsdom has no layout, and the default mock
 * of `jest.setup.ts` matches no query (the desktop layout).
 */
export function mockViewport(width: number) {
  let current = width;
  const listeners = new Set<() => void>();
  const matches = (query: string) => {
    const maxRem = /^\(width < ([\d.]+)rem\)$/.exec(query)?.[1];
    if (maxRem === undefined) throw new Error(`mockViewport does not know the query ${query}`);
    return current < Number(maxRem) * REM_PX;
  };
  const spy = jest.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        get matches() {
          return matches(query);
        },
        media: query,
        addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
        removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
      }) as unknown as MediaQueryList,
  );
  return {
    resize(next: number) {
      current = next;
      for (const listener of listeners) listener();
    },
    restore: () => spy.mockRestore(),
  };
}
