import type { ModLogActionFieldsFragment, ModLogQuery } from '@/gql/graphql';

// The API sends `__typename` on every object, and the Apollo cache needs it to store them, but
// the generated types leave it out: the fixtures add it.

/** The `ModLogActionFields` data of one action as the API sends it, with the type names. */
export type ModLogActionData = Omit<
  ModLogActionFieldsFragment,
  'moderator' | 'content' | 'author'
> & {
  __typename: 'ModAction';
  moderator: ModLogActionFieldsFragment['moderator'] & { __typename: 'Moderator' };
  content: ModLogActionFieldsFragment['content'] & { __typename: 'Content' };
  author: ModLogActionFieldsFragment['author'] & { __typename: 'Author' };
};

/** One page of the `modLog` field as the API sends it, with the type names. */
export type ModLogPageData = ModLogQuery['modLog'] & {
  __typename: 'ModActionConnection';
  edges: { __typename: 'ModActionEdge'; cursor: string; node: ModLogActionData }[];
  pageInfo: { __typename: 'PageInfo'; hasNextPage: boolean; endCursor: string | null };
};

const NEWEST_ACTION_AT = Date.parse('2026-11-30T12:00:00.000Z');
const MINUTE_MS = 60_000;

const TYPES = ['APPROVE', 'REMOVE', 'BAN'] as const;

/**
 * Action n of the log (from 1, the newest) with the given fields changed. The types repeat in the
 * order approve, remove, ban; odd actions are about a post, even ones about a comment.
 */
export function buildModLogAction(
  n = 1,
  overrides: Partial<ModLogActionData> = {},
): ModLogActionData {
  const type = TYPES[(n - 1) % TYPES.length]!;
  const isPost = n % 2 === 1;
  return {
    __typename: 'ModAction',
    id: `action-${n}`,
    type,
    createdAt: new Date(NEWEST_ACTION_AT - n * MINUTE_MS).toISOString(),
    undoneAt: null,
    reasonTitle: type === 'APPROVE' ? null : 'Spam',
    moderator: { __typename: 'Moderator', id: 'moderator-aurora', username: 'mod_aurora' },
    content: {
      __typename: 'Content',
      id: `logged-content-${n}`,
      type: isPost ? 'POST' : 'COMMENT',
      title: isPost ? `Post ${n}` : null,
      body: isPost ? `The body of post ${n}.` : `The text of comment ${n}.`,
    },
    author: { __typename: 'Author', id: `author-${n}`, username: `user_${n}` },
    ...overrides,
  };
}

/** The page of `first` actions after the cursor `after`, as the API gives it, of a log of `totalCount`. */
export function buildModLogPage(
  first: number,
  { after = null, totalCount }: { after?: string | null; totalCount: number },
): ModLogPageData {
  const start = after === null ? 0 : Number(after.replace('log-cursor-', ''));
  const end = Math.min(start + first, totalCount);
  const actions = Array.from({ length: Math.max(end - start, 0) }, (_, index) =>
    buildModLogAction(start + index + 1),
  );
  return toModLogPage(actions, { start, totalCount });
}

/** A page with exactly these actions, the only ones of the log unless `totalCount` says otherwise. */
export function toModLogPage(
  actions: readonly ModLogActionData[],
  { start = 0, totalCount = actions.length }: { start?: number; totalCount?: number } = {},
): ModLogPageData {
  const end = start + actions.length;
  return {
    __typename: 'ModActionConnection',
    edges: actions.map((node, index) => ({
      __typename: 'ModActionEdge',
      cursor: `log-cursor-${start + index + 1}`,
      node,
    })),
    pageInfo: {
      __typename: 'PageInfo',
      hasNextPage: end < totalCount,
      endCursor: actions.length === 0 ? null : `log-cursor-${end}`,
    },
    totalCount,
  };
}
