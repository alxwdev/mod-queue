import type { QueueSort } from '@modqueue/shared';
import { buildQueueItem } from '@/test/fixtures/queue';
import { compareQueueItems } from './queue-sort';

// Lowercase hex ids, as the API returns them: '0a' < '0b' < 'a0' < 'b0' in byte order.
function item(id: string, minute: number, reportCount = 1) {
  return buildQueueItem({
    id,
    firstReportedAt: new Date(Date.UTC(2026, 10, 1, 0, minute)).toISOString(),
    reportCount,
  });
}

type Row = { name: string; items: ReturnType<typeof item>[]; order: string[] };

function sortIds(sort: QueueSort, items: ReturnType<typeof item>[]) {
  return [...items].sort(compareQueueItems(sort)).map(({ id }) => id);
}

describe('compareQueueItems', () => {
  describe('OLDEST: firstReportedAt asc, id asc', () => {
    const rows: Row[] = [
      {
        name: 'puts the earlier report first',
        items: [item('a1', 2), item('b2', 1)],
        order: ['b2', 'a1'],
      },
      {
        name: 'breaks a time tie by the id, ascending',
        items: [item('b0', 1), item('0b', 1), item('a0', 1)],
        order: ['0b', 'a0', 'b0'],
      },
      {
        name: 'ignores the report count',
        items: [item('a1', 2, 1), item('b2', 1, 9), item('c3', 3, 5)],
        order: ['b2', 'a1', 'c3'],
      },
    ];

    it.each(rows)('$name', ({ items, order }) => {
      expect(sortIds('OLDEST', items)).toEqual(order);
    });
  });

  describe('NEWEST: firstReportedAt desc, id desc', () => {
    const rows: Row[] = [
      {
        name: 'puts the later report first',
        items: [item('b2', 1), item('a1', 2)],
        order: ['a1', 'b2'],
      },
      {
        name: 'breaks a time tie by the id, descending',
        items: [item('0b', 1), item('b0', 1), item('a0', 1)],
        order: ['b0', 'a0', '0b'],
      },
      {
        name: 'ignores the report count',
        items: [item('a1', 2, 1), item('b2', 1, 9), item('c3', 3, 5)],
        order: ['c3', 'a1', 'b2'],
      },
    ];

    it.each(rows)('$name', ({ items, order }) => {
      expect(sortIds('NEWEST', items)).toEqual(order);
    });
  });

  describe('MOST_REPORTED: reportCount desc, firstReportedAt asc, id asc', () => {
    const rows: Row[] = [
      {
        name: 'puts the higher report count first',
        items: [item('a1', 1, 2), item('b2', 2, 10)],
        order: ['b2', 'a1'],
      },
      {
        name: 'breaks a count tie by the earlier report',
        items: [item('a1', 2, 3), item('b2', 1, 3)],
        order: ['b2', 'a1'],
      },
      {
        name: 'breaks a count and time tie by the id, ascending',
        items: [item('b0', 1, 3), item('0b', 1, 3), item('a0', 1, 3)],
        order: ['0b', 'a0', 'b0'],
      },
    ];

    it.each(rows)('$name', ({ items, order }) => {
      expect(sortIds('MOST_REPORTED', items)).toEqual(order);
    });
  });

  it.each<QueueSort>(['OLDEST', 'NEWEST', 'MOST_REPORTED'])(
    '%s: gives 0 for the same item',
    (sort) => {
      const same = item('a1', 1, 3);

      expect(compareQueueItems(sort)(same, { ...same })).toBe(0);
    },
  );
});
