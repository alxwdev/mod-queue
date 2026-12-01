import { useEffect, useState } from 'react';

const MINUTE_MS = 60_000;

/** The time (ms) that ages count from; it moves on every minute, so the ages stay true. */
export function useMinuteClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), MINUTE_MS);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}
