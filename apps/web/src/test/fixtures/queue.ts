import type { QueueItemFieldsFragment, QueueQuery } from '@/gql/graphql';

// The API sends `__typename` on every object, and the Apollo cache needs it to store them, but
// the generated types leave it out: the fixtures add it.

/** The `QueueItemFields` data of one item as the API sends it, with the type names. */
export type QueueItemData = Omit<
  QueueItemFieldsFragment,
  'reasonCounts' | 'community' | 'author'
> & {
  __typename: 'Content';
  reasonCounts: (QueueItemFieldsFragment['reasonCounts'][number] & {
    __typename: 'ReasonCount';
  })[];
  community: QueueItemFieldsFragment['community'] & { __typename: 'Community' };
  author: QueueItemFieldsFragment['author'] & { __typename: 'Author' };
};

/** One page of the `queue` field as the API sends it, with the type names. */
export type QueuePageData = QueueQuery['queue'] & {
  __typename: 'ContentConnection';
  edges: { __typename: 'ContentEdge'; cursor: string; node: QueueItemData }[];
  pageInfo: { __typename: 'PageInfo'; hasNextPage: boolean; endCursor: string | null };
};

const FIRST_REPORTED_AT = Date.parse('2026-11-01T00:00:00.000Z');
const MINUTE_MS = 60_000;

// Item n (from 1) is reported n minutes after the start, so the items are in `OLDEST` order.
// Zero-padded ids sort like the numbers.
function numberedItem(n: number): QueueItemData {
  const isPost = n % 2 === 1;
  return {
    __typename: 'Content',
    id: `content-${String(n).padStart(5, '0')}`,
    type: isPost ? 'POST' : 'COMMENT',
    title: isPost ? `Post ${n}` : null,
    body: isPost ? `The body of post ${n}.` : `The text of comment ${n}.`,
    status: 'PENDING',
    firstReportedAt: new Date(FIRST_REPORTED_AT + n * MINUTE_MS).toISOString(),
    reportCount: 1,
    reasonCounts: [{ __typename: 'ReasonCount', reason: 'SPAM', count: 1 }],
    community: {
      __typename: 'Community',
      id: 'community-budget-travel',
      slug: 'budget-travel',
      name: 'Budget Travel',
    },
    author: { __typename: 'Author', id: `author-${n}`, username: `user_${n}` },
  };
}

function cursorOf(n: number) {
  return `cursor-${n}`;
}

// The number of the item that the cursor points to; the fixtures make the cursors themselves.
function numberOf(cursor: string) {
  const n = Number(/^cursor-(\d+)$/.exec(cursor)?.[1]);
  if (!Number.isInteger(n)) throw new Error(`Not a fixture cursor: ${cursor}`);
  return n;
}

/** A pending queue item (item 1 of a fixture queue) with the given fields changed. */
export function buildQueueItem(overrides: Partial<QueueItemData> = {}): QueueItemData {
  return { ...numberedItem(1), ...overrides };
}

/**
 * The page of `count` items after the cursor `after` (from the start without it), as the API
 * gives it for a queue of `totalCount` items: the page stops at the end of the queue.
 */
export function buildQueuePage(
  count: number,
  {
    after = null,
    hasNextPage,
    totalCount,
  }: { after?: string | null; hasNextPage?: boolean; totalCount?: number } = {},
): QueuePageData {
  const start = after === null ? 0 : numberOf(after);
  const total = totalCount ?? start + count;
  const end = Math.min(start + count, total);
  const numbers = Array.from({ length: Math.max(end - start, 0) }, (_, index) => start + index + 1);
  const lastNumber = numbers.at(-1);
  return {
    __typename: 'ContentConnection',
    edges: numbers.map((n) => ({
      __typename: 'ContentEdge',
      cursor: cursorOf(n),
      node: numberedItem(n),
    })),
    pageInfo: {
      __typename: 'PageInfo',
      hasNextPage: hasNextPage ?? end < total,
      endCursor: lastNumber === undefined ? null : cursorOf(lastNumber),
    },
    totalCount: total,
  };
}
