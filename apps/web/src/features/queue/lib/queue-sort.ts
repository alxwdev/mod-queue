import type { QueueSort } from '@modqueue/shared';
import type { QueueItemFieldsFragment } from '@/gql/graphql';

type SortableItem = Pick<QueueItemFieldsFragment, 'id' | 'firstReportedAt' | 'reportCount'>;

function compareTimes(a: SortableItem, b: SortableItem) {
  return Date.parse(a.firstReportedAt) - Date.parse(b.firstReportedAt);
}

// Postgres orders a uuid by its bytes: the order of the lowercase hex strings that the API returns,
// which `<` and `>` give. `localeCompare` follows the rules of a locale instead.
function compareIds(a: SortableItem, b: SortableItem) {
  if (a.id < b.id) return -1;
  return a.id > b.id ? 1 : 0;
}

/** The comparator of a queue sort: the same order as the API's `queue` (api.md, "Queue ordering"). */
export function compareQueueItems(sort: QueueSort): (a: SortableItem, b: SortableItem) => number {
  switch (sort) {
    case 'OLDEST':
      return (a, b) => compareTimes(a, b) || compareIds(a, b);
    case 'NEWEST':
      return (a, b) => compareTimes(b, a) || compareIds(b, a);
    case 'MOST_REPORTED':
      return (a, b) => b.reportCount - a.reportCount || compareTimes(a, b) || compareIds(a, b);
  }
}
