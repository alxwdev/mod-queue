import type { QueueFilter } from '@/gql/graphql';
import { buildQueueItem, type QueueItemData } from '@/test/fixtures/queue';
import { matchesQueueFilter } from './queue-filter-match';

const NOW = new Date('2026-11-28T12:00:00.000Z');
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

function reportedAgo(ms: number) {
  return new Date(NOW.getTime() - ms).toISOString();
}

// A comment in Home Gardening, reported for spam (2) and off-topic (1), 30 minutes ago.
const ITEM = buildQueueItem({
  type: 'COMMENT',
  reportCount: 3,
  reasonCounts: [
    { __typename: 'ReasonCount', reason: 'SPAM', count: 2 },
    { __typename: 'ReasonCount', reason: 'OFF_TOPIC', count: 1 },
  ],
  community: {
    __typename: 'Community',
    id: 'community-home-gardening',
    slug: 'home-gardening',
    name: 'Home Gardening',
  },
  firstReportedAt: reportedAgo(30 * MINUTE_MS),
});

type Row = { name: string; filter: QueueFilter; item?: QueueItemData; matches: boolean };

function check({ filter, item = ITEM, matches }: Row) {
  expect(matchesQueueFilter(item, filter, NOW)).toBe(matches);
}

describe('matchesQueueFilter', () => {
  describe('no filter', () => {
    const rows: Row[] = [
      { name: 'matches an empty filter', filter: {}, matches: true },
      {
        name: 'matches empty lists, like the API',
        filter: { reasons: [], types: [], communitySlugs: [] },
        matches: true,
      },
      {
        name: 'matches null fields',
        filter: { reasons: null, types: null, communitySlugs: null, age: null },
        matches: true,
      },
    ];

    it.each(rows)('$name', check);
  });

  describe('reasons (any report with one of the reasons)', () => {
    const rows: Row[] = [
      { name: 'matches the top reason', filter: { reasons: ['SPAM'] }, matches: true },
      {
        name: 'matches a reason that is not the top one',
        filter: { reasons: ['OFF_TOPIC'] },
        matches: true,
      },
      {
        name: 'matches when one of several reasons fits',
        filter: { reasons: ['OTHER', 'OFF_TOPIC'] },
        matches: true,
      },
      {
        name: 'does not match a reason without reports',
        filter: { reasons: ['MISLEADING'] },
        matches: false,
      },
    ];

    it.each(rows)('$name', check);
  });

  describe('types', () => {
    const rows: Row[] = [
      { name: 'matches the type', filter: { types: ['COMMENT'] }, matches: true },
      {
        name: 'matches when both types are on',
        filter: { types: ['POST', 'COMMENT'] },
        matches: true,
      },
      { name: 'does not match another type', filter: { types: ['POST'] }, matches: false },
    ];

    it.each(rows)('$name', check);
  });

  describe('community slugs', () => {
    const rows: Row[] = [
      { name: 'matches the slug', filter: { communitySlugs: ['home-gardening'] }, matches: true },
      {
        name: 'matches when one of several slugs fits',
        filter: { communitySlugs: ['budget-travel', 'home-gardening'] },
        matches: true,
      },
      {
        name: 'does not match another slug',
        filter: { communitySlugs: ['budget-travel'] },
        matches: false,
      },
    ];

    it.each(rows)('$name', check);
  });

  describe('age (firstReportedAt against now)', () => {
    function reported(ms: number) {
      return buildQueueItem({ firstReportedAt: reportedAgo(ms) });
    }

    const rows: Row[] = [
      {
        name: 'LAST_HOUR matches 30 minutes ago',
        filter: { age: 'LAST_HOUR' },
        item: reported(30 * MINUTE_MS),
        matches: true,
      },
      {
        name: 'LAST_HOUR matches exactly 1 hour ago',
        filter: { age: 'LAST_HOUR' },
        item: reported(HOUR_MS),
        matches: true,
      },
      {
        name: 'LAST_HOUR does not match 1 hour and 1 ms ago',
        filter: { age: 'LAST_HOUR' },
        item: reported(HOUR_MS + 1),
        matches: false,
      },
      {
        name: 'LAST_24_HOURS matches exactly 24 hours ago',
        filter: { age: 'LAST_24_HOURS' },
        item: reported(24 * HOUR_MS),
        matches: true,
      },
      {
        name: 'LAST_24_HOURS does not match 24 hours and 1 ms ago',
        filter: { age: 'LAST_24_HOURS' },
        item: reported(24 * HOUR_MS + 1),
        matches: false,
      },
      {
        name: 'OLDER_THAN_24_HOURS matches 24 hours and 1 ms ago',
        filter: { age: 'OLDER_THAN_24_HOURS' },
        item: reported(24 * HOUR_MS + 1),
        matches: true,
      },
      {
        name: 'OLDER_THAN_24_HOURS does not match exactly 24 hours ago',
        filter: { age: 'OLDER_THAN_24_HOURS' },
        item: reported(24 * HOUR_MS),
        matches: false,
      },
    ];

    it.each(rows)('$name', check);
  });

  describe('several fields', () => {
    const rows: Row[] = [
      {
        name: 'matches when every field fits',
        filter: {
          reasons: ['SPAM'],
          types: ['COMMENT'],
          communitySlugs: ['home-gardening'],
          age: 'LAST_HOUR',
        },
        matches: true,
      },
      {
        name: 'does not match when one field does not fit',
        filter: {
          reasons: ['SPAM'],
          types: ['COMMENT'],
          communitySlugs: ['home-gardening'],
          age: 'OLDER_THAN_24_HOURS',
        },
        matches: false,
      },
    ];

    it.each(rows)('$name', check);
  });
});
