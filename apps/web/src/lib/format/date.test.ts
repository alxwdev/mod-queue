import { formatDateTime } from './date';

describe('formatDateTime', () => {
  it('formats the date and the time in the local time zone', () => {
    // The parts of a local time, so the test passes in every time zone.
    const local = new Date(2026, 10, 3, 14, 5, 59);

    // Before AM and PM, Intl writes a narrow no-break space.
    expect(formatDateTime(local.toISOString()).replace(/\s/g, ' ')).toBe('Nov 3, 2026, 2:05 PM');
  });
});
