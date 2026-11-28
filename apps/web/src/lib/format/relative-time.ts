const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * The short age of an ISO date at the time `now` (ms): "just now", "5 min", "3 h" or "2 d". Each
 * unit is rounded down.
 */
export function formatRelativeTime(isoDate: string, now: number) {
  const elapsed = now - Date.parse(isoDate);
  // Also a date in the future: the clocks of the server and the browser can differ a little.
  if (elapsed < MINUTE_MS) return 'just now';
  if (elapsed < HOUR_MS) return `${Math.floor(elapsed / MINUTE_MS)} min`;
  if (elapsed < DAY_MS) return `${Math.floor(elapsed / HOUR_MS)} h`;
  return `${Math.floor(elapsed / DAY_MS)} d`;
}

/** The age of an ISO date as a phrase: "just now", "5 min ago" or "2 d ago". */
export function formatTimeAgo(isoDate: string, now: number) {
  const age = formatRelativeTime(isoDate, now);
  return age === 'just now' ? age : `${age} ago`;
}
