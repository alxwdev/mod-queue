import { act, renderHook } from '@testing-library/react';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { mockViewport } from '@/test/viewport';
import { useLayoutMode } from './use-layout-mode';

describe('useLayoutMode', () => {
  let viewport: ReturnType<typeof mockViewport>;

  afterEach(() => viewport.restore());

  it.each([
    { width: 1280, mode: 'desktop' },
    { width: 1024, mode: 'desktop' },
    { width: 1023, mode: 'tablet' },
    { width: 768, mode: 'tablet' },
    { width: 767, mode: 'phone' },
    { width: 320, mode: 'phone' },
  ])('returns $mode at $width px', ({ width, mode }) => {
    viewport = mockViewport(width);

    const { result } = renderHook(() => useLayoutMode());

    expect(result.current).toBe(mode);
  });

  it('follows a resize', () => {
    viewport = mockViewport(1280);
    const { result } = renderHook(() => useLayoutMode());

    act(() => viewport.resize(800));

    expect(result.current).toBe('tablet');

    act(() => viewport.resize(375));

    expect(result.current).toBe('phone');
  });

  it('renders desktop on the server', () => {
    viewport = mockViewport(320);
    function Probe() {
      return useLayoutMode();
    }

    expect(renderToString(createElement(Probe))).toBe('desktop');
  });
});
