import { MOD_ACTION_TYPES } from '@modqueue/shared';
import { z } from 'zod';
import { useUrlState } from '@/lib/url/use-url-state';

export const MOD_LOG_PAGE_SIZE = 50;
/** The longest search that the API takes. */
export const MOD_LOG_SEARCH_MAX_LENGTH = 100;

/**
 * The days that a filter can name. While a moderator types the year 2026, a date input gives the
 * years 2, 20 and 202: with the limits they filter nothing.
 */
export const MOD_LOG_MIN_DATE = '2000-01-01';
export const MOD_LOG_MAX_DATE = '2099-12-31';

const dateSchema = z.iso
  .date()
  .refine((date) => date >= MOD_LOG_MIN_DATE && date <= MOD_LOG_MAX_DATE);

/** The mod log filters in the URL. The dates are days in the moderator's time zone, both included. */
export const modLogSearchParamsSchema = z.object({
  types: z.array(z.enum(MOD_ACTION_TYPES)),
  // Usernames: readable, and they stay valid after a reseed.
  mods: z.array(z.string()),
  q: z.string().max(MOD_LOG_SEARCH_MAX_LENGTH).optional(),
  from: dateSchema.optional(),
  to: dateSchema.optional(),
});

export type ModLogSearchParams = z.output<typeof modLogSearchParamsSchema>;

export const MOD_LOG_SEARCH_PARAMS_DEFAULTS: ModLogSearchParams = { types: [], mods: [] };

/** The patch that turns every filter off. */
export const CLEARED_MOD_LOG_FILTERS = {
  types: [],
  mods: [],
  q: undefined,
  from: undefined,
  to: undefined,
} satisfies Partial<ModLogSearchParams>;

/** Reads and writes the mod log filters in the URL. */
export function useModLogSearchParams() {
  return useUrlState(modLogSearchParamsSchema, { defaults: MOD_LOG_SEARCH_PARAMS_DEFAULTS });
}

/** The date of a date input, or undefined when it is not one that a filter can name. */
export function toValidDate(value: string) {
  return dateSchema.safeParse(value).data;
}

/** Whether a filter is on. */
export function hasModLogFilters({ types, mods, q, from, to }: ModLogSearchParams) {
  return (
    types.length > 0 || mods.length > 0 || q !== undefined || from !== undefined || to !== undefined
  );
}

/** The start of a day, or of the day after it, in the moderator's time zone. */
function startOfDay(date: string, daysLater: 0 | 1) {
  const start = new Date(`${date}T00:00:00`);
  // Not 24 hours: the days of the clock changes have 23 and 25.
  start.setDate(start.getDate() + daysLater);
  return start.toISOString();
}

/** Turns the mod log search params into the variables of the first `ModLog` page. */
export function toModLogVariables({ types, mods, q, from, to }: ModLogSearchParams) {
  return {
    first: MOD_LOG_PAGE_SIZE,
    filter: {
      types,
      moderatorUsernames: mods,
      search: q,
      from: from && startOfDay(from, 0),
      // The API leaves out the end: the whole day `to` is in the log.
      to: to && startOfDay(to, 1),
    },
  };
}
