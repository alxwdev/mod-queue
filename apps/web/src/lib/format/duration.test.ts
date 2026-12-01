import { formatDuration } from './duration';

const HOUR = 60;
const DAY = 24 * HOUR;

describe('formatDuration', () => {
  it.each([
    [0, '0 min'],
    [0.4, '0 min'],
    [41.6, '42 min'],
    [59.4, '59 min'],
    [59.6, '1 h'],
    [HOUR, '1 h'],
    [190, '3 h 10 min'],
    [DAY - 1, '23 h 59 min'],
    [DAY - 0.4, '1 d'],
    [DAY, '1 d'],
    // From a day on, the minutes are rounded to hours.
    [DAY + 29, '1 d'],
    [DAY + 31, '1 d 1 h'],
    [2 * DAY + 18 * HOUR, '2 d 18 h'],
    [2 * DAY - 1, '2 d'],
    [400 * DAY, '400 d'],
  ])('formats %d minutes as "%s"', (minutes, expected) => {
    expect(formatDuration(minutes)).toBe(expected);
  });
});
