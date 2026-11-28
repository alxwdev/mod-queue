import { formatRelativeTime, formatTimeAgo } from './relative-time';

const NOW = Date.parse('2026-11-28T12:00:00.000Z');

function ago(ms: number) {
  return new Date(NOW - ms).toISOString();
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe('formatRelativeTime', () => {
  it.each([
    ['0 s', 0, 'just now'],
    ['59 s', 59 * SECOND, 'just now'],
    ['1 min', MINUTE, '1 min'],
    ['5 min 59 s', 5 * MINUTE + 59 * SECOND, '5 min'],
    ['59 min', 59 * MINUTE, '59 min'],
    ['1 h', HOUR, '1 h'],
    ['3 h 59 min', 3 * HOUR + 59 * MINUTE, '3 h'],
    ['23 h', 23 * HOUR, '23 h'],
    ['1 d', DAY, '1 d'],
    ['2 d 23 h', 2 * DAY + 23 * HOUR, '2 d'],
    ['400 d', 400 * DAY, '400 d'],
  ])('formats %s ago as "%s"', (_label, elapsed, expected) => {
    expect(formatRelativeTime(ago(elapsed), NOW)).toBe(expected);
  });

  it('formats a time in the future as "just now"', () => {
    // The clocks of the server and the browser can differ by a few seconds.
    expect(formatRelativeTime(ago(-5 * SECOND), NOW)).toBe('just now');
  });
});

describe('formatTimeAgo', () => {
  it.each([
    ['5 min', 5 * MINUTE, '5 min ago'],
    ['2 d', 2 * DAY, '2 d ago'],
    ['30 s', 30 * SECOND, 'just now'],
  ])('formats %s ago as "%s"', (_label, elapsed, expected) => {
    expect(formatTimeAgo(ago(elapsed), NOW)).toBe(expected);
  });
});
