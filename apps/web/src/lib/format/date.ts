// A fixed locale, as in number.ts; the time zone is the moderator's.
const dateTimeFormat = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
  hourCycle: 'h23',
});

const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

const timeFormat = new Intl.DateTimeFormat('en-US', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const utcDateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

/** Formats an ISO date in the local time zone: "Nov 3, 2026, 14:05". */
export function formatDateTime(isoDate: string) {
  return dateTimeFormat.format(Date.parse(isoDate));
}

/** Formats the day of an ISO date in the local time zone: "Nov 3". */
export function formatDate(isoDate: string) {
  return dateFormat.format(Date.parse(isoDate));
}

/** Formats the time of an ISO date in the local time zone: "14:05". */
export function formatTime(isoDate: string) {
  return timeFormat.format(Date.parse(isoDate));
}

/** Formats the UTC day of an ISO date: "Nov 3". For a day that starts at 00:00 UTC. */
export function formatUtcDate(isoDate: string) {
  return utcDateFormat.format(Date.parse(isoDate));
}
