import type {
  ContentPreviewFieldsFragment,
  ContentStatus,
  ModerationPayloadFieldsFragment,
  QueueItemFieldsFragment,
  QueueQuery,
  UndoModerationMutation,
} from '@/gql/graphql';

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

type PreviewAuthor = ContentPreviewFieldsFragment['author'];
type PreviewAction = PreviewAuthor['history'][number];

/** The `ContentPreviewFields` data of one item as the API sends it, with the type names. */
export type ContentPreviewData = Omit<QueueItemData, 'author'> &
  Pick<ContentPreviewFieldsFragment, 'parentTitle' | 'createdAt'> & {
    handledBy: { __typename: 'Moderator'; id: string; username: string } | null;
    reports: (ContentPreviewFieldsFragment['reports'][number] & { __typename: 'Report' })[];
    author: Omit<PreviewAuthor, 'stats' | 'activeBan' | 'history'> & {
      __typename: 'Author';
      stats: PreviewAuthor['stats'] & { __typename: 'AuthorStats' };
      activeBan: (NonNullable<PreviewAuthor['activeBan']> & { __typename: 'Ban' }) | null;
      history: (Omit<PreviewAction, 'moderator'> & {
        __typename: 'ModAction';
        moderator: PreviewAction['moderator'] & { __typename: 'Moderator' };
      })[];
    };
  };

const FIRST_REPORTED_AT = Date.parse('2026-11-01T00:00:00.000Z');
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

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

/** The number n of the fixture item id `content-0000n`, or null for another id. */
export function fixtureItemNumber(id: string) {
  const n = /^content-(\d{5})$/.exec(id)?.[1];
  return n === undefined ? null : Number(n);
}

/**
 * The preview of fixture item n with the given fields changed: posted an hour before its first
 * report, one report without a note, an author without removals, bans or history. A comment
 * replies to the post before it.
 */
export function buildContentPreview(
  n = 1,
  overrides: Partial<ContentPreviewData> = {},
): ContentPreviewData {
  const item = numberedItem(n);
  return {
    ...item,
    parentTitle: item.type === 'COMMENT' ? `Post ${n - 1}` : null,
    createdAt: new Date(Date.parse(item.firstReportedAt) - HOUR_MS).toISOString(),
    handledBy: null,
    reports: [
      {
        __typename: 'Report',
        id: `report-${n}-1`,
        reason: 'SPAM',
        note: null,
        createdAt: item.firstReportedAt,
      },
    ],
    author: {
      ...item.author,
      createdAt: '2025-11-01T00:00:00.000Z',
      stats: { __typename: 'AuthorStats', removals: 0, bans: 0 },
      activeBan: null,
      history: [],
    },
    ...overrides,
  };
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

const BATCH_PREFIX = 'batch:';

/**
 * The `ModerationPayloadFields` data of a command on the given ids, as the API sends it: a fixture
 * item is APPLIED and gets `status`, another id is NOT_FOUND. The MSW handlers keep no state, so
 * the batch id names the applied ids for `buildUndoPayload`; it is null when nothing applied.
 */
export function buildModerationPayload(
  contentIds: readonly string[],
  status: ContentStatus,
): ModerationPayloadFieldsFragment {
  const results = contentIds.map((contentId) =>
    fixtureItemNumber(contentId) === null
      ? {
          __typename: 'ModerationItemResult',
          contentId,
          outcome: 'NOT_FOUND' as const,
          handledBy: null,
          content: null,
        }
      : {
          __typename: 'ModerationItemResult',
          contentId,
          outcome: 'APPLIED' as const,
          handledBy: null,
          content: { __typename: 'Content', id: contentId, status },
        },
  );
  const appliedIds = results
    .filter((result) => result.outcome === 'APPLIED')
    .map((result) => result.contentId);
  const payload = {
    __typename: 'ModerationPayload',
    batchId: appliedIds.length > 0 ? `${BATCH_PREFIX}${appliedIds.join(',')}` : null,
    results,
  };
  return payload;
}

/** The `UndoModeration` data of a batch of `buildModerationPayload`: its items, pending again. */
export function buildUndoPayload(batchId: string): UndoModerationMutation['undoModeration'] {
  if (!batchId.startsWith(BATCH_PREFIX)) throw new Error(`Not a fixture batch: ${batchId}`);
  const numbers = batchId.slice(BATCH_PREFIX.length).split(',').map(fixtureItemNumber);
  const payload = {
    __typename: 'UndoPayload',
    batchId,
    restored: numbers.flatMap((n) => (n === null ? [] : [numberedItem(n)])),
  };
  return payload;
}
