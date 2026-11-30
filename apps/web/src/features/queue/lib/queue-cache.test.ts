import { gql, InMemoryCache, type TypedDocumentNode } from '@apollo/client';
import type { QueueSort } from '@modqueue/shared';
import { QUEUE_ITEM_FIELDS, QUEUE_QUERY } from '@/features/queue/graphql/queue.graphql';
import {
  QUEUE_SEARCH_PARAMS_DEFAULTS,
  type QueueSearchParams,
  toQueueVariables,
} from '@/features/queue/lib/queue-search-params';
import { typePolicies } from '@/lib/apollo/type-policies';
import {
  buildQueueItem,
  buildQueuePage,
  type QueueItemData,
  type QueuePageData,
} from '@/test/fixtures/queue';
import {
  evictQueueAggregates,
  readQueueItems,
  removeFromQueue,
  restoreToQueue,
} from './queue-cache';

const NOW = new Date('2026-11-28T12:00:00.000Z');

function createCache() {
  return new InMemoryCache({ typePolicies });
}

/** The `Queue` variables of the app for the given filters and sort. */
function variables(params: Partial<QueueSearchParams> = {}) {
  return toQueueVariables({ ...QUEUE_SEARCH_PARAMS_DEFAULTS, ...params });
}

type Variables = ReturnType<typeof variables>;

function writePage(cache: InMemoryCache, vars: Variables, page: QueuePageData) {
  cache.writeQuery({ query: QUEUE_QUERY, variables: vars, data: { queue: page } });
}

function readQueue(cache: InMemoryCache, vars: Variables = variables()) {
  return cache.readQuery({ query: QUEUE_QUERY, variables: vars })?.queue;
}

function readIds(cache: InMemoryCache, vars: Variables = variables()) {
  return readQueue(cache, vars)?.edges.map((edge) => edge.node.id);
}

/** Item `id`, first reported `minute` minutes after 2026-11-01. */
function item(id: string, minute: number, reportCount = 1, overrides: Partial<QueueItemData> = {}) {
  return buildQueueItem({
    id,
    firstReportedAt: new Date(Date.UTC(2026, 10, 1, 0, minute)).toISOString(),
    reportCount,
    ...overrides,
  });
}

const oldestLoaded = [item('10', 1), item('30', 3), item('50', 5)];
const newestLoaded = [item('50', 5), item('30', 3), item('10', 1)];

/** Removes the items as the app does: with their data, read from the cache before the action. */
function remove(cache: InMemoryCache, ids: string[]) {
  removeFromQueue(cache, ids, readQueueItems(cache, ids), NOW);
}

/** A page of the given items, in the given order, with the API's edges and page info. */
function pageOf(
  items: QueueItemData[],
  { hasNextPage = false, totalCount = items.length } = {},
): QueuePageData {
  const lastId = items.at(-1)?.id;
  return {
    __typename: 'ContentConnection',
    edges: items.map((node) => ({ __typename: 'ContentEdge', cursor: `cursor-${node.id}`, node })),
    pageInfo: {
      __typename: 'PageInfo',
      hasNextPage,
      endCursor: lastId === undefined ? null : `cursor-${lastId}`,
    },
    totalCount,
  };
}

describe('readQueueItems', () => {
  it('returns the complete QueueItemFields data of each id, in the order of the ids', () => {
    const cache = createCache();
    const page = buildQueuePage(3);
    writePage(cache, variables(), page);
    const [first, , third] = page.edges.map((edge) => edge.node);

    expect(readQueueItems(cache, ['content-00003', 'content-00001'])).toEqual([third, first]);
  });

  it('leaves out an id that is not in the cache', () => {
    const cache = createCache();
    writePage(cache, variables(), buildQueuePage(3));

    expect(readQueueItems(cache, ['content-00002', 'content-99999']).map(({ id }) => id)).toEqual([
      'content-00002',
    ]);
  });

  it('leaves out an item whose cached data is not complete', () => {
    const cache = createCache();
    const STATUS: TypedDocumentNode<{ __typename: 'Content'; id: string; status: string }> = gql`
      fragment TestStatus on Content {
        id
        status
      }
    `;
    cache.writeFragment({
      fragment: STATUS,
      data: { __typename: 'Content', id: 'content-00009', status: 'APPROVED' },
    });

    expect(readQueueItems(cache, ['content-00009'])).toEqual([]);
  });
});

describe('removeFromQueue', () => {
  it('removes the items from every stored variant and lowers each totalCount by its removals', () => {
    const cache = createCache();
    const oldest = variables();
    const spam = variables({ reasons: ['SPAM'] });
    const newest = variables({ sort: 'NEWEST' });
    writePage(cache, oldest, buildQueuePage(5, { totalCount: 120 }));
    writePage(cache, spam, buildQueuePage(3, { totalCount: 3 }));
    writePage(cache, newest, buildQueuePage(3, { after: 'cursor-5', totalCount: 8 }));

    remove(cache, ['content-00002', 'content-00004']);

    expect(readIds(cache, oldest)).toEqual(['content-00001', 'content-00003', 'content-00005']);
    expect(readQueue(cache, oldest)?.totalCount).toBe(118);
    expect(readIds(cache, spam)).toEqual(['content-00001', 'content-00003']);
    expect(readQueue(cache, spam)?.totalCount).toBe(2);
    expect(readIds(cache, newest)).toEqual(['content-00006', 'content-00007', 'content-00008']);
    expect(readQueue(cache, newest)?.totalCount).toBe(8);
  });

  it('keeps endCursor while the last loaded item stays', () => {
    const cache = createCache();
    writePage(cache, variables(), buildQueuePage(5, { totalCount: 120 }));

    remove(cache, ['content-00002']);

    expect(readQueue(cache)?.pageInfo).toMatchObject({ hasNextPage: true, endCursor: 'cursor-5' });
  });

  it('moves endCursor to the last remaining item when it removes the last loaded items', () => {
    const cache = createCache();
    writePage(cache, variables(), buildQueuePage(5, { totalCount: 120 }));

    remove(cache, ['content-00004', 'content-00005']);

    expect(readQueue(cache)?.pageInfo).toMatchObject({ hasNextPage: true, endCursor: 'cursor-3' });
  });

  it('clears endCursor when it removes every loaded item, so the next page is the first one', () => {
    const cache = createCache();
    writePage(cache, variables(), buildQueuePage(2, { totalCount: 120 }));

    remove(cache, ['content-00001', 'content-00002']);

    expect(readQueue(cache)).toMatchObject({
      edges: [],
      totalCount: 118,
      pageInfo: { hasNextPage: true, endCursor: '' },
    });
  });

  it('takes endCursor from the last remaining item that has a cursor, not from a restored one', () => {
    const cache = createCache();
    writePage(cache, variables(), buildQueuePage(5, { totalCount: 120 }));
    const third = readQueueItems(cache, ['content-00003']);
    remove(cache, ['content-00003']);
    restoreToQueue(cache, variables(), third, NOW);

    remove(cache, ['content-00004', 'content-00005']);

    expect(readIds(cache)).toEqual(['content-00001', 'content-00002', 'content-00003']);
    expect(readQueue(cache)?.pageInfo.endCursor).toBe('cursor-2');
  });

  it('lets the next page bring back the loaded tail that was removed and then restored', () => {
    const cache = createCache();
    const vars = variables();
    writePage(cache, vars, buildQueuePage(5, { totalCount: 120 }));
    const tail = readQueueItems(cache, ['content-00004', 'content-00005']);
    remove(cache, ['content-00004', 'content-00005']);
    // An undo before the next page: the items sort after the last loaded one, so they wait for it.
    restoreToQueue(cache, vars, tail, NOW);
    expect(readIds(cache, vars)).toEqual(['content-00001', 'content-00002', 'content-00003']);
    expect(readQueue(cache, vars)?.totalCount).toBe(120);

    const after = readQueue(cache, vars)?.pageInfo.endCursor ?? null;
    cache.writeQuery({
      query: QUEUE_QUERY,
      variables: { ...vars, after },
      data: { queue: buildQueuePage(3, { after, totalCount: 120 }) },
    });

    expect(readIds(cache, vars)).toEqual([
      'content-00001',
      'content-00002',
      'content-00003',
      'content-00004',
      'content-00005',
      'content-00006',
    ]);
  });

  // A list counts an item that it has not loaded when the item matches its filter and sorts after
  // its last loaded item while a next page exists: that page would bring it.
  it('lowers totalCount for an item that the list counts but has not loaded', () => {
    const cache = createCache();
    writePage(cache, variables(), pageOf(oldestLoaded, { hasNextPage: true, totalCount: 10 }));

    removeFromQueue(cache, ['60'], [item('60', 6)], NOW);

    expect(readIds(cache)).toEqual(['10', '30', '50']);
    expect(readQueue(cache)?.totalCount).toBe(9);
    expect(readQueue(cache)?.pageInfo.endCursor).toBe('cursor-50');
  });

  it.each([
    { name: 'no next page exists', hasNextPage: false, removed: item('60', 6), reasons: [] },
    {
      name: 'it sorts before the last loaded item',
      hasNextPage: true,
      removed: item('40', 4),
      reasons: [],
    },
    // The fixture items are reported for spam only.
    {
      name: 'it does not match the filter',
      hasNextPage: true,
      removed: item('60', 6),
      reasons: ['OFF_TOPIC' as const],
    },
  ])(
    'keeps totalCount for an item that is not loaded when $name',
    ({ hasNextPage, removed, reasons }) => {
      const cache = createCache();
      const vars = variables({ reasons });
      writePage(cache, vars, pageOf(oldestLoaded, { hasNextPage, totalCount: 10 }));

      removeFromQueue(cache, [removed.id], [removed], NOW);

      expect(readQueue(cache, vars)?.totalCount).toBe(10);
    },
  );

  it('keeps totalCount for an item that is not removed, such as one that the API did not find', () => {
    const cache = createCache();
    writePage(cache, variables(), pageOf(oldestLoaded, { hasNextPage: true, totalCount: 10 }));

    removeFromQueue(cache, [], [item('60', 6)], NOW);

    expect(readQueue(cache)?.totalCount).toBe(10);
  });

  it('counts a loaded item once, also when its data now sorts after the last loaded item', () => {
    const cache = createCache();
    const vars = variables({ sort: 'MOST_REPORTED' });
    writePage(
      cache,
      vars,
      pageOf([item('10', 1, 9), item('30', 2, 5), item('50', 3, 5)], {
        hasNextPage: true,
        totalCount: 10,
      }),
    );
    // A refetch of the preview brings a new count of reports; the list keeps its order.
    cache.writeFragment({ fragment: QUEUE_ITEM_FIELDS, data: item('10', 1, 1) });

    remove(cache, ['10']);

    expect(readIds(cache, vars)).toEqual(['30', '50']);
    expect(readQueue(cache, vars)?.totalCount).toBe(9);
  });

  it('keeps totalCount for an item that is not loaded when its data is unknown', () => {
    const cache = createCache();
    writePage(cache, variables(), pageOf(oldestLoaded, { hasNextPage: true, totalCount: 10 }));

    removeFromQueue(cache, ['60'], [], NOW);

    expect(readQueue(cache)?.totalCount).toBe(10);
  });

  it('takes the sort of each stored list', () => {
    const cache = createCache();
    const newest = variables({ sort: 'NEWEST' });
    writePage(cache, variables(), pageOf(oldestLoaded, { hasNextPage: true, totalCount: 10 }));
    writePage(cache, newest, pageOf(newestLoaded, { hasNextPage: true, totalCount: 10 }));

    // Item 60 is the newest: after the loaded items when the oldest come first, before them else.
    removeFromQueue(cache, ['60'], [item('60', 6)], NOW);

    expect(readQueue(cache)?.totalCount).toBe(9);
    expect(readQueue(cache, newest)?.totalCount).toBe(10);
  });
});

describe('restoreToQueue', () => {
  type Row = {
    sort: QueueSort;
    name: string;
    loaded: QueueItemData[];
    restored: QueueItemData;
    order: string[];
  };

  const mostReportedLoaded = [
    item('10', 1, 9),
    item('30', 2, 5),
    item('50', 3, 5),
    item('70', 1, 1),
  ];

  const rows: Row[] = [
    {
      sort: 'OLDEST',
      name: 'between two items',
      loaded: oldestLoaded,
      restored: item('40', 4),
      order: ['10', '30', '40', '50'],
    },
    {
      sort: 'OLDEST',
      name: 'before the first item',
      loaded: oldestLoaded,
      restored: item('05', 0),
      order: ['05', '10', '30', '50'],
    },
    {
      sort: 'OLDEST',
      name: 'on a time tie, by the id',
      loaded: oldestLoaded,
      restored: item('20', 3),
      order: ['10', '20', '30', '50'],
    },
    {
      sort: 'NEWEST',
      name: 'between two items',
      loaded: newestLoaded,
      restored: item('40', 4),
      order: ['50', '40', '30', '10'],
    },
    {
      sort: 'NEWEST',
      name: 'before the first item',
      loaded: newestLoaded,
      restored: item('60', 6),
      order: ['60', '50', '30', '10'],
    },
    {
      sort: 'NEWEST',
      name: 'on a time tie, by the id',
      loaded: newestLoaded,
      restored: item('20', 3),
      order: ['50', '30', '20', '10'],
    },
    {
      sort: 'MOST_REPORTED',
      name: 'between two counts',
      loaded: mostReportedLoaded,
      restored: item('60', 0, 3),
      order: ['10', '30', '50', '60', '70'],
    },
    {
      sort: 'MOST_REPORTED',
      name: 'on a count tie, by the time',
      loaded: mostReportedLoaded,
      restored: item('40', 1, 5),
      order: ['10', '40', '30', '50', '70'],
    },
    {
      sort: 'MOST_REPORTED',
      name: 'on a count and time tie, by the id',
      loaded: mostReportedLoaded,
      restored: item('20', 2, 5),
      order: ['10', '20', '30', '50', '70'],
    },
  ];

  it.each(rows)(
    '$sort: puts the item at its sorted position, $name',
    ({ sort, loaded, restored, order }) => {
      const cache = createCache();
      const vars = variables({ sort });
      writePage(cache, vars, pageOf(loaded));

      restoreToQueue(cache, vars, [restored], NOW);

      expect(readIds(cache, vars)).toEqual(order);
      expect(readQueue(cache, vars)?.totalCount).toBe(loaded.length + 1);
    },
  );

  it('skips an item that does not match the filter', () => {
    const cache = createCache();
    const offTopic = (id: string, minute: number) =>
      item(id, minute, 1, {
        reasonCounts: [{ __typename: 'ReasonCount', reason: 'OFF_TOPIC', count: 1 }],
      });
    const vars = variables({ reasons: ['OFF_TOPIC'] });
    writePage(cache, vars, pageOf([offTopic('10', 1), offTopic('50', 5)]));

    // The fixture items are reported for spam only.
    restoreToQueue(cache, vars, [item('20', 2), offTopic('30', 3)], NOW);

    expect(readIds(cache, vars)).toEqual(['10', '30', '50']);
    expect(readQueue(cache, vars)?.totalCount).toBe(3);
  });

  it('counts an item after the last loaded one while a next page exists, but leaves it to that page', () => {
    const cache = createCache();
    writePage(cache, variables(), pageOf(oldestLoaded, { hasNextPage: true, totalCount: 10 }));

    restoreToQueue(cache, variables(), [item('60', 6), item('40', 4)], NOW);

    expect(readIds(cache)).toEqual(['10', '30', '40', '50']);
    expect(readQueue(cache)?.totalCount).toBe(12);
  });

  it('puts an item after the last loaded one when no next page exists', () => {
    const cache = createCache();
    writePage(cache, variables(), pageOf(oldestLoaded));

    restoreToQueue(cache, variables(), [item('60', 6)], NOW);

    expect(readIds(cache)).toEqual(['10', '30', '50', '60']);
    expect(readQueue(cache)?.totalCount).toBe(4);
  });

  it('skips an item that is already in the list', () => {
    const cache = createCache();
    writePage(cache, variables(), pageOf(oldestLoaded));

    restoreToQueue(cache, variables(), [item('30', 3)], NOW);

    expect(readIds(cache)).toEqual(['10', '30', '50']);
    expect(readQueue(cache)?.totalCount).toBe(3);
  });

  it('changes only the list of the given variables', () => {
    const cache = createCache();
    const newest = variables({ sort: 'NEWEST' });
    writePage(cache, variables(), pageOf(oldestLoaded));
    writePage(cache, newest, pageOf(newestLoaded));

    restoreToQueue(cache, variables(), [item('40', 4)], NOW);

    expect(readIds(cache, newest)).toEqual(['50', '30', '10']);
    expect(readQueue(cache, newest)?.totalCount).toBe(3);
  });

  it('writes nothing when the list of the variables is not in the cache', () => {
    const cache = createCache();

    restoreToQueue(cache, variables(), [item('40', 4)], NOW);

    expect(cache.extract()).toEqual({});
  });

  it('restores an item that was removed and garbage-collected, with all its fields', () => {
    const cache = createCache();
    writePage(cache, variables(), buildQueuePage(3));
    const snapshots = readQueueItems(cache, ['content-00002']);
    remove(cache, ['content-00002']);
    cache.gc();
    expect(Object.keys(cache.extract())).not.toContain('Content:content-00002');

    restoreToQueue(cache, variables(), snapshots, NOW);

    expect(readIds(cache)).toEqual(['content-00001', 'content-00002', 'content-00003']);
    expect(readQueueItems(cache, ['content-00002'])).toEqual(snapshots);
    expect(snapshots).toEqual([buildQueuePage(3).edges[1]?.node]);
  });
});

describe('evictQueueAggregates', () => {
  const QUEUE_HEALTH: TypedDocumentNode<{
    queueHealth: {
      __typename: 'QueueHealth';
      summary: { __typename: 'QueueSummary'; pendingCount: number };
    };
  }> = gql`
    query TestQueueHealth {
      queueHealth {
        summary {
          pendingCount
        }
      }
    }
  `;

  const MOD_LOG: TypedDocumentNode<{
    modLog: {
      __typename: 'ModActionConnection';
      totalCount: number;
      edges: {
        __typename: 'ModActionEdge';
        cursor: string;
        node: { __typename: 'ModAction'; id: string };
      }[];
      pageInfo: { __typename: 'PageInfo'; hasNextPage: boolean; endCursor: string | null };
    };
  }> = gql`
    query TestModLog {
      modLog {
        totalCount
        edges {
          cursor
          node {
            id
          }
        }
        pageInfo {
          hasNextPage
          endCursor
        }
      }
    }
  `;

  it('drops queueHealth, modLog and the objects only they held, and keeps the queue', () => {
    const cache = createCache();
    writePage(cache, variables(), buildQueuePage(2));
    cache.writeQuery({
      query: QUEUE_HEALTH,
      data: {
        queueHealth: {
          __typename: 'QueueHealth',
          summary: { __typename: 'QueueSummary', pendingCount: 2 },
        },
      },
    });
    cache.writeQuery({
      query: MOD_LOG,
      data: {
        modLog: {
          __typename: 'ModActionConnection',
          totalCount: 1,
          edges: [
            {
              __typename: 'ModActionEdge',
              cursor: 'cursor-a1',
              node: { __typename: 'ModAction', id: 'a1' },
            },
          ],
          pageInfo: { __typename: 'PageInfo', hasNextPage: false, endCursor: 'cursor-a1' },
        },
      },
    });

    evictQueueAggregates(cache);

    expect(cache.readQuery({ query: QUEUE_HEALTH })).toBeNull();
    expect(cache.readQuery({ query: MOD_LOG })).toBeNull();
    expect(Object.keys(cache.extract())).not.toContain('ModAction:a1');
    expect(readIds(cache)).toEqual(['content-00001', 'content-00002']);
  });
});
