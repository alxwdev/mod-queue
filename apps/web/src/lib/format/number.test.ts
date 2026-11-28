import { formatCount, formatNumber } from './number';

describe('formatNumber', () => {
  it('groups the thousands with commas', () => {
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(999)).toBe('999');
    expect(formatNumber(10512)).toBe('10,512');
    expect(formatNumber(1234567)).toBe('1,234,567');
  });
});

describe('formatCount', () => {
  it('uses the singular noun only for 1', () => {
    expect(formatCount(0, 'report')).toBe('0 reports');
    expect(formatCount(1, 'report')).toBe('1 report');
    expect(formatCount(2, 'report')).toBe('2 reports');
    expect(formatCount(10512, 'report')).toBe('10,512 reports');
  });
});
