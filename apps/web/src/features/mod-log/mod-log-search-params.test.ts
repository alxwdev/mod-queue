import {
  hasModLogFilters,
  MOD_LOG_SEARCH_PARAMS_DEFAULTS,
  modLogSearchParamsSchema,
  toModLogVariables,
  toValidDate,
} from './mod-log-search-params';

const DEFAULTS = MOD_LOG_SEARCH_PARAMS_DEFAULTS;

describe('modLogSearchParamsSchema', () => {
  it('takes a search of up to 100 characters, as the API does', () => {
    expect(modLogSearchParamsSchema.shape.q.safeParse('a'.repeat(100)).success).toBe(true);
    expect(modLogSearchParamsSchema.shape.q.safeParse('a'.repeat(101)).success).toBe(false);
  });

  it.each(['abc', '2026-02-30', '2026-1-5', '0202-11-03', '1999-12-31', '2100-01-01'])(
    'drops the date %s',
    (date) => {
      expect(modLogSearchParamsSchema.shape.from.safeParse(date).success).toBe(false);
      expect(modLogSearchParamsSchema.shape.to.safeParse(date).success).toBe(false);
    },
  );
});

describe('toValidDate', () => {
  it.each(['2000-01-01', '2026-11-03', '2099-12-31'])('keeps the date %s', (date) => {
    expect(toValidDate(date)).toBe(date);
  });

  // While a moderator types the year 2026, a date input gives the years 2, 20 and 202.
  it.each(['', '0002-11-03', '0020-11-03', '0202-11-03'])('gives undefined for "%s"', (date) => {
    expect(toValidDate(date)).toBeUndefined();
  });
});

describe('hasModLogFilters', () => {
  it('is false without filters', () => {
    expect(hasModLogFilters(DEFAULTS)).toBe(false);
  });

  it.each([
    { types: ['BAN' as const] },
    { mods: ['mod_birch'] },
    { q: 'spam' },
    { from: '2026-11-03' },
    { to: '2026-11-03' },
  ])('is true with %j', (patch) => {
    expect(hasModLogFilters({ ...DEFAULTS, ...patch })).toBe(true);
  });
});

describe('toModLogVariables', () => {
  it('asks for the first 50 actions', () => {
    expect(toModLogVariables(DEFAULTS).first).toBe(50);
  });

  it('passes the types, the moderators and the search', () => {
    const { filter } = toModLogVariables({
      ...DEFAULTS,
      types: ['REMOVE', 'BAN'],
      mods: ['mod_birch'],
      q: 'spam',
    });

    expect(filter).toMatchObject({
      types: ['REMOVE', 'BAN'],
      moderatorUsernames: ['mod_birch'],
      search: 'spam',
    });
  });

  it('leaves the dates out when there are none', () => {
    const { filter } = toModLogVariables(DEFAULTS);

    expect(filter.from).toBeUndefined();
    expect(filter.to).toBeUndefined();
  });

  // The API takes `from <= createdAt < to`, and the dates are days of the moderator.
  it('starts at the local start of the first day', () => {
    const { filter } = toModLogVariables({ ...DEFAULTS, from: '2026-11-03' });

    expect(filter.from).toBe(new Date(2026, 10, 3).toISOString());
  });

  it.each([
    ['2026-11-03', new Date(2026, 10, 4)],
    ['2026-11-30', new Date(2026, 11, 1)],
    ['2026-12-31', new Date(2027, 0, 1)],
    // The days of the clock changes in the EU, which are not 24 hours long.
    ['2026-03-29', new Date(2026, 2, 30)],
    ['2026-10-25', new Date(2026, 9, 26)],
  ])('ends before the local start of the day after %s', (to, end) => {
    const { filter } = toModLogVariables({ ...DEFAULTS, to });

    expect(filter.to).toBe(end.toISOString());
  });
});
