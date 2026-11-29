import { useMediaQuery } from './use-media-query';

export type LayoutMode = 'desktop' | 'tablet' | 'phone';

/**
 * The queue layout of the viewport: `desktop` from 1024 px, `tablet` from 768 px, else `phone`.
 * The server renders `desktop`.
 */
export function useLayoutMode(): LayoutMode {
  // Both queries ask for a narrower viewport, so the server (no query matches) gives desktop.
  const isBelowLg = useMediaQuery('(width < 64rem)');
  const isBelowMd = useMediaQuery('(width < 48rem)');
  if (isBelowMd) return 'phone';
  return isBelowLg ? 'tablet' : 'desktop';
}
