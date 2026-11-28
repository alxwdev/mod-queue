import {
  QUEUE_SEARCH_PARAMS_DEFAULTS,
  queueSearchParamsSchema,
} from '@/features/queue/lib/queue-search-params';
import { useUrlState } from '@/lib/url/use-url-state';

/** Reads and writes the queue filters, the sort and the open item in the URL. */
export function useQueueSearchParams() {
  return useUrlState(queueSearchParamsSchema, { defaults: QUEUE_SEARCH_PARAMS_DEFAULTS });
}
