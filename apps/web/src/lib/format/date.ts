// A fixed locale, as in number.ts; the time zone is the moderator's.
const dateTimeFormat = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** Formats an ISO date in the local time zone: "Nov 3, 2026, 2:05 PM". */
export function formatDateTime(isoDate: string) {
  return dateTimeFormat.format(Date.parse(isoDate));
}
