'use client';

import { createContext, use, useCallback, useEffect, useRef, type ReactNode } from 'react';
import { VisuallyHidden } from '@/components/ui/visually-hidden';

type Politeness = 'polite' | 'assertive';

type Announce = (message: string, politeness?: Politeness) => void;

const AnnounceContext = createContext<Announce | null>(null);

/** Renders the polite and the assertive live regions and gives `useAnnounce()` to its children. */
export function AnnouncerProvider({ children }: { children: ReactNode }) {
  // The parents of two regions each. The regions take the messages in turns: in one region, NVDA did
  // not read the same message again (docs/accessibility.md), so it goes into the other one.
  const politeRef = useRef<HTMLDivElement>(null);
  const assertiveRef = useRef<HTMLDivElement>(null);
  const lastRegions = useRef<Partial<Record<Politeness, Element>>>({});
  const frames = useRef<Partial<Record<Politeness, number>>>({});

  const announce = useCallback<Announce>((message, politeness = 'polite') => {
    const parent = (politeness === 'polite' ? politeRef : assertiveRef).current;
    const regions = Array.from(parent?.children ?? []);
    const region = regions.find((each) => each !== lastRegions.current[politeness]);
    if (!region) return;
    const pending = frames.current[politeness];
    if (pending !== undefined) cancelAnimationFrame(pending);
    // Screen readers read a live region when its text changes. The old text is cleared first, and
    // the message is set on the next frame. The DOM is written directly: React could join both
    // updates into one render.
    regions.forEach((each) => {
      each.textContent = '';
    });
    frames.current[politeness] = requestAnimationFrame(() => {
      region.textContent = message;
      lastRegions.current[politeness] = region;
    });
  }, []);

  useEffect(() => {
    const pendingFrames = frames.current;
    return () => Object.values(pendingFrames).forEach((frame) => cancelAnimationFrame(frame));
  }, []);

  return (
    <AnnounceContext value={announce}>
      {children}
      {/*
        The explicit aria-live keeps the regions readable while a dialog is open: Radix hides the
        rest of the page with aria-hidden, except elements that have aria-live.
      */}
      <div ref={politeRef}>
        <VisuallyHidden role="status" aria-live="polite" aria-atomic="true" />
        <VisuallyHidden role="status" aria-live="polite" aria-atomic="true" />
      </div>
      <div ref={assertiveRef}>
        <VisuallyHidden role="alert" aria-live="assertive" aria-atomic="true" />
        <VisuallyHidden role="alert" aria-live="assertive" aria-atomic="true" />
      </div>
    </AnnounceContext>
  );
}

/** Returns `announce(message, politeness)`, which reads a message to screen reader users. */
export function useAnnounce(): Announce {
  const announce = use(AnnounceContext);
  if (!announce) throw new Error('useAnnounce needs an AnnouncerProvider above it.');
  return announce;
}
