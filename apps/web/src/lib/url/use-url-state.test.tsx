import { act, renderHook } from '@testing-library/react';
import { z } from 'zod';
import { useUrlState } from './use-url-state';

// Jest runs no App Router, so `useSearchParams()` would return null. The mock reads the address
// at each render; Next.js re-renders after a history change, here the tests call `rerender`.
jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const schema = z.object({
  tags: z.array(z.enum(['a', 'b', 'c'])),
  sort: z.enum(['new', 'old']),
  q: z.string().optional(),
});
const defaults: z.output<typeof schema> = { tags: [], sort: 'new' };

function renderUrlState(url: string) {
  window.history.replaceState(null, '', url);
  return renderHook(() => useUrlState(schema, { defaults }));
}

describe('useUrlState', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('gives the defaults when the URL has no values', () => {
    const { result } = renderUrlState('/queue');

    expect(result.current[0]).toEqual({ tags: [], sort: 'new' });
  });

  it('reads the values from the URL', () => {
    const { result } = renderUrlState('/queue?tags=a,b&sort=old&q=two+words');

    expect(result.current[0]).toEqual({ tags: ['a', 'b'], sort: 'old', q: 'two words' });
  });

  it('drops invalid values and keeps the valid ones, without throwing', () => {
    const { result } = renderUrlState('/queue?tags=c,x,a&sort=sideways&q=ok');

    expect(result.current[0]).toEqual({ tags: ['a', 'c'], sort: 'new', q: 'ok' });
  });

  it('treats an empty value as a missing one', () => {
    const { result } = renderUrlState('/queue?tags=,&sort=&q=');

    expect(result.current[0]).toEqual({ tags: [], sort: 'new' });
  });

  it('reads a list in sorted order without repeated items', () => {
    const { result } = renderUrlState('/queue?tags=c,a,c');

    expect(result.current[0].tags).toEqual(['a', 'c']);
  });

  it('writes the values and leaves out the default ones', () => {
    const { result } = renderUrlState('/queue?sort=old&q=old+text');

    act(() =>
      result.current[1]({ tags: ['b'], sort: 'new', q: undefined }, { history: 'replace' }),
    );

    expect(window.location.pathname).toBe('/queue');
    expect(window.location.search).toBe('?tags=b');
  });

  it('writes a list as a sorted comma-separated value, whatever the order of the patch', () => {
    const { result } = renderUrlState('/queue');

    act(() => result.current[1]({ tags: ['c', 'a', 'b', 'a'] }, { history: 'replace' }));
    const first = window.location.search;
    act(() => result.current[1]({ tags: ['b', 'c', 'a'] }, { history: 'replace' }));

    expect(first).toBe('?tags=a,b,c');
    expect(window.location.search).toBe('?tags=a,b,c');
  });

  it('reads back what it wrote', () => {
    const { result, rerender } = renderUrlState('/queue');

    act(() =>
      result.current[1]({ tags: ['b', 'a'], sort: 'old', q: 'two words' }, { history: 'replace' }),
    );
    rerender();

    expect(result.current[0]).toEqual({ tags: ['a', 'b'], sort: 'old', q: 'two words' });
  });

  it('adds a history entry for push and none for replace', () => {
    const { result } = renderUrlState('/queue');
    const length = window.history.length;

    act(() => result.current[1]({ sort: 'old' }, { history: 'push' }));
    expect(window.history.length).toBe(length + 1);
    expect(window.location.search).toBe('?sort=old');

    act(() => result.current[1]({ q: 'x' }, { history: 'replace' }));
    expect(window.history.length).toBe(length + 1);
    expect(window.location.search).toBe('?sort=old&q=x');
  });

  it('adds no history entry when the URL stays the same', () => {
    const { result } = renderUrlState('/queue?tags=a');
    const length = window.history.length;

    act(() => result.current[1]({ tags: ['a'] }, { history: 'push' }));

    expect(window.history.length).toBe(length);
  });

  it('applies two calls in one event, not only the last one', () => {
    const { result } = renderUrlState('/queue');

    act(() => {
      result.current[1]({ tags: ['a'] }, { history: 'replace' });
      result.current[1]({ sort: 'old' }, { history: 'replace' });
    });

    expect(window.location.search).toBe('?tags=a&sort=old');
  });

  it('keeps the parameters of others and the hash', () => {
    const { result } = renderUrlState('/queue?ref=mail#main');

    act(() => result.current[1]({ q: 'x' }, { history: 'replace' }));

    expect(window.location.search).toBe('?ref=mail&q=x');
    expect(window.location.hash).toBe('#main');
  });
});
