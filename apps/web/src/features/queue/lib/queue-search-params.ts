import {
  CONTENT_TYPES,
  QUEUE_AGES,
  QUEUE_PAGE_SIZE,
  QUEUE_SORTS,
  REPORT_REASONS,
} from '@modqueue/shared';
import { z } from 'zod';

/** The queue view state in the URL: filters, sort and the open item. */
export const queueSearchParamsSchema = z.object({
  reasons: z.array(z.enum(REPORT_REASONS)),
  types: z.array(z.enum(CONTENT_TYPES)),
  // Community slugs: readable, and they stay valid after a reseed.
  communities: z.array(z.string()),
  age: z.enum(QUEUE_AGES).optional(),
  sort: z.enum(QUEUE_SORTS),
  item: z.string().optional(),
});

export type QueueSearchParams = z.output<typeof queueSearchParamsSchema>;

export const QUEUE_SEARCH_PARAMS_DEFAULTS: QueueSearchParams = {
  reasons: [],
  types: [],
  communities: [],
  sort: 'OLDEST',
};

/** The patch that turns every filter off; the sort and the open item stay. */
export const CLEARED_QUEUE_FILTERS = {
  reasons: [],
  types: [],
  communities: [],
  age: undefined,
} satisfies Partial<QueueSearchParams>;

/** Whether a reason, type, community or age filter is on. */
export function hasQueueFilters(params: QueueSearchParams) {
  return (
    params.reasons.length > 0 ||
    params.types.length > 0 ||
    params.communities.length > 0 ||
    params.age !== undefined
  );
}

/** Turns the queue search params into the variables of the first `Queue` page. */
export function toQueueVariables(params: QueueSearchParams) {
  return {
    first: QUEUE_PAGE_SIZE,
    filter: {
      reasons: params.reasons,
      types: params.types,
      communitySlugs: params.communities,
      age: params.age,
    },
    sort: params.sort,
  };
}
