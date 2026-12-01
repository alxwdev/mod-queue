import { formatDate, formatDateTime, formatTime, formatUtcDate } from './date';

// The parts of a local time, so the tests pass in every time zone.
function local(day: number, hours: number, minutes = 0, seconds = 0) {
  return new Date(2026, 10, day, hours, minutes, seconds).toISOString();
}

describe('formatDateTime', () => {
  it('formats the date and the time in the local time zone, from 00:00 to 23:59', () => {
    expect(formatDateTime(local(3, 0, 5))).toBe('Nov 3, 2026, 00:05');
    expect(formatDateTime(local(3, 9, 5))).toBe('Nov 3, 2026, 09:05');
    expect(formatDateTime(local(3, 14, 5, 59))).toBe('Nov 3, 2026, 14:05');
  });
});

describe('formatDate', () => {
  it('formats the day in the local time zone', () => {
    expect(formatDate(local(3, 0))).toBe('Nov 3');
    expect(formatDate(local(3, 23, 59))).toBe('Nov 3');
  });
});

describe('formatTime', () => {
  it('formats the time in the local time zone, from 00:00 to 23:59', () => {
    expect(formatTime(local(3, 0))).toBe('00:00');
    expect(formatTime(local(3, 9, 5))).toBe('09:05');
    expect(formatTime(local(3, 14))).toBe('14:00');
    expect(formatTime(local(3, 23, 59))).toBe('23:59');
  });
});

describe('formatUtcDate', () => {
  it('formats the UTC day, whatever the local time zone is', () => {
    expect(formatUtcDate('2026-11-30T00:00:00.000Z')).toBe('Nov 30');
    expect(formatUtcDate('2026-11-30T23:59:59.999Z')).toBe('Nov 30');
  });
});
