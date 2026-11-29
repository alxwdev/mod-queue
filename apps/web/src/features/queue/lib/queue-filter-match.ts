import type { QueueAge } from '@modqueue/shared';
import type { QueueFilter, QueueItemFieldsFragment } from '@/gql/graphql';

const HOUR_MS = 3_600_000;

type MatchableItem = Pick<
  QueueItemFieldsFragment,
  'type' | 'firstReportedAt' | 'reasonCounts' | 'community'
>;

// The API's age rule (api.md, "Age filter").
function matchesAge(age: QueueAge, reportedAt: number, now: Date) {
  switch (age) {
    case 'LAST_HOUR':
      return reportedAt >= now.getTime() - HOUR_MS;
    case 'LAST_24_HOURS':
      return reportedAt >= now.getTime() - 24 * HOUR_MS;
    case 'OLDER_THAN_24_HOURS':
      return reportedAt < now.getTime() - 24 * HOUR_MS;
  }
}

// As in the API, an empty list filters nothing, like a missing one.
function isOn<T>(values: readonly T[] | null | undefined): values is readonly T[] {
  return values !== null && values !== undefined && values.length > 0;
}

/** Whether the API would return the item in a queue with this filter at `now`. */
export function matchesQueueFilter(item: MatchableItem, filter: QueueFilter, now: Date): boolean {
  const { reasons, types, communitySlugs, age } = filter;
  if (isOn(reasons) && !item.reasonCounts.some(({ reason }) => reasons.includes(reason))) {
    return false;
  }
  if (isOn(types) && !types.includes(item.type)) return false;
  if (isOn(communitySlugs) && !communitySlugs.includes(item.community.slug)) return false;
  return !age || matchesAge(age, Date.parse(item.firstReportedAt), now);
}
