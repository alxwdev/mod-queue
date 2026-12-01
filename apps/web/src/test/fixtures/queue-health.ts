import type { QueueHealthQuery } from '@/gql/graphql';

type QueueHealth = QueueHealthQuery['queueHealth'];

// The API sends `__typename` on every object, but the generated types leave it out: the fixtures
// add it.

/** The `queueHealth` field as the API sends it, with the type names. */
export type QueueHealthData = {
  __typename: 'QueueHealth';
  summary: QueueHealth['summary'] & { __typename: 'QueueSummary' };
  reportsPerHour: (QueueHealth['reportsPerHour'][number] & { __typename: 'HourlyCount' })[];
  medianTimeToAction: (QueueHealth['medianTimeToAction'][number] & {
    __typename: 'DailyMedian';
  })[];
  topReasons: (QueueHealth['topReasons'][number] & { __typename: 'ReasonCount' })[];
};

export const HOUR_COUNT = 48;
export const DAY_COUNT = 14;

/**
 * The start of hour n of the fixture (from 0, the oldest); hour 47 starts on Nov 30, 2026, 15:00.
 * It is a local time, so the labels of the hours are the same in every time zone.
 */
export function fixtureHour(n: number) {
  return new Date(2026, 10, 30, 15 - (HOUR_COUNT - 1 - n)).toISOString();
}

/** Day n of the fixture (from 0, the oldest), a UTC day as the API gives it; day 13 is Nov 30, 2026. */
export function fixtureDay(n: number) {
  return new Date(Date.UTC(2026, 10, 30 - (DAY_COUNT - 1 - n))).toISOString();
}

/** `reportsPerHour` with these counts, the last one in the current hour. */
export function buildReportsPerHour(counts: readonly number[]): QueueHealthData['reportsPerHour'] {
  return counts.map((count, index) => ({
    __typename: 'HourlyCount',
    hour: fixtureHour(HOUR_COUNT - counts.length + index),
    count,
  }));
}

/** `medianTimeToAction` with these medians, the last one of today. */
export function buildMedianTimeToAction(
  medians: readonly (number | null)[],
): QueueHealthData['medianTimeToAction'] {
  return medians.map((medianMinutes, index) => ({
    __typename: 'DailyMedian',
    day: fixtureDay(DAY_COUNT - medians.length + index),
    medianMinutes,
  }));
}

/**
 * The queue health with the given fields changed. The peak is hour 46 (Nov 30, 14:00) with 412
 * reports, the slowest day is day 7 (Nov 24) with 190 minutes, and day 3 (Nov 20) has no actions.
 */
export function buildQueueHealth(overrides: Partial<QueueHealthData> = {}): QueueHealthData {
  return {
    __typename: 'QueueHealth',
    summary: {
      __typename: 'QueueSummary',
      pendingCount: 10512,
      reportsLast24h: 2345,
      handledLast24h: 187,
      medianMinutesLast24h: 41.6,
    },
    reportsPerHour: buildReportsPerHour(
      Array.from({ length: HOUR_COUNT }, (_, n) => (n === 46 ? 412 : 100 + n)),
    ),
    medianTimeToAction: buildMedianTimeToAction(
      Array.from({ length: DAY_COUNT }, (_, n) => {
        if (n === 3) return null;
        return n === 7 ? 190 : 30.4 + n;
      }),
    ),
    topReasons: [
      { __typename: 'ReasonCount', reason: 'SPAM', count: 8262 },
      { __typename: 'ReasonCount', reason: 'OFF_TOPIC', count: 5596 },
      { __typename: 'ReasonCount', reason: 'LOW_EFFORT', count: 4477 },
      { __typename: 'ReasonCount', reason: 'SELF_PROMOTION', count: 4449 },
      { __typename: 'ReasonCount', reason: 'MISLEADING', count: 3139 },
      { __typename: 'ReasonCount', reason: 'RULE_BREAK', count: 3129 },
    ],
    ...overrides,
  };
}

/** The `queueHealth` field as the `QueuePendingCount` query gets it. */
export function buildQueuePendingCount(pendingCount = 10512) {
  return {
    __typename: 'QueueHealth' as const,
    summary: { __typename: 'QueueSummary' as const, pendingCount },
  };
}
