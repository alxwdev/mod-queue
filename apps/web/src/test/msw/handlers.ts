import { graphql, HttpResponse, type RequestHandler } from 'msw';
import type {
  ApproveContentMutation,
  ApproveContentMutationVariables,
  ArchiveRemovalReasonMutation,
  ArchiveRemovalReasonMutationVariables,
  BanAuthorMutation,
  BanAuthorMutationVariables,
  ContentPreviewQuery,
  ContentPreviewQueryVariables,
  CreateRemovalReasonMutation,
  CreateRemovalReasonMutationVariables,
  ModLogMetaQuery,
  ModLogMetaQueryVariables,
  ModLogQuery,
  ModLogQueryVariables,
  QueueHealthQuery,
  QueueHealthQueryVariables,
  QueueMetaQuery,
  QueueMetaQueryVariables,
  QueuePendingCountQuery,
  QueuePendingCountQueryVariables,
  QueueQuery,
  QueueQueryVariables,
  RemovalReasonsQuery,
  RemovalReasonsQueryVariables,
  RemoveContentMutation,
  RemoveContentMutationVariables,
  UndoModerationMutation,
  UndoModerationMutationVariables,
  UpdateRemovalReasonMutation,
  UpdateRemovalReasonMutationVariables,
} from '@/gql/graphql';
import { buildModLogPage } from '@/test/fixtures/mod-log';
import {
  buildContentPreview,
  buildModerationPayload,
  buildQueuePage,
  buildUndoPayload,
  fixtureItemNumber,
} from '@/test/fixtures/queue';
import { buildQueueHealth, buildQueuePendingCount } from '@/test/fixtures/queue-health';
import {
  ARCHIVED_REMOVAL_REASON,
  findRemovalReason,
  REMOVAL_REASONS,
} from '@/test/fixtures/removal-reasons';

// Three pages of 50, so that the default queue has a next page and an end.
const DEFAULT_QUEUE_SIZE = 120;
const DEFAULT_MOD_LOG_SIZE = 120;

const api = graphql.link('/api/graphql');

// The generated `ID` input type also allows numbers; the app sends strings.
function toIds(ids: readonly (string | number)[]) {
  return ids.map(String);
}

/** Default MSW handlers that every test starts with; a test overrides them with `server.use()`. */
export const handlers: RequestHandler[] = [
  // The default queue ignores the filter and the sort.
  api.query<QueueQuery, QueueQueryVariables>('Queue', ({ variables }) =>
    HttpResponse.json({
      data: {
        queue: buildQueuePage(variables.first, {
          after: variables.after ?? null,
          totalCount: DEFAULT_QUEUE_SIZE,
        }),
      },
    }),
  ),
  // The preview of a fixture item (`content-0000n`); another id does not exist.
  api.query<ContentPreviewQuery, ContentPreviewQueryVariables>(
    'ContentPreview',
    ({ variables }) => {
      const n = fixtureItemNumber(String(variables.id));
      return HttpResponse.json({ data: { content: n === null ? null : buildContentPreview(n) } });
    },
  ),
  api.query<QueueMetaQuery, QueueMetaQueryVariables>('QueueMeta', () =>
    HttpResponse.json({
      data: {
        communities: [
          { slug: 'budget-travel', name: 'Budget Travel' },
          { slug: 'home-gardening', name: 'Home Gardening' },
          { slug: 'indie-games', name: 'Indie Games' },
        ].map((community) => ({
          __typename: 'Community' as const,
          id: `community-${community.slug}`,
          ...community,
        })),
      },
    }),
  ),
  // The default mod log ignores the filter.
  api.query<ModLogQuery, ModLogQueryVariables>('ModLog', ({ variables }) =>
    HttpResponse.json({
      data: {
        modLog: buildModLogPage(variables.first, {
          after: variables.after ?? null,
          totalCount: DEFAULT_MOD_LOG_SIZE,
        }),
      },
    }),
  ),
  api.query<ModLogMetaQuery, ModLogMetaQueryVariables>('ModLogMeta', () =>
    HttpResponse.json({
      data: {
        moderators: ['mod_aurora', 'mod_birch', 'mod_cedar'].map((username) => ({
          __typename: 'Moderator' as const,
          id: `moderator-${username.replace('mod_', '')}`,
          username,
        })),
      },
    }),
  ),
  api.query<QueueHealthQuery, QueueHealthQueryVariables>('QueueHealth', () =>
    HttpResponse.json({ data: { queueHealth: buildQueueHealth() } }),
  ),
  api.query<QueuePendingCountQuery, QueuePendingCountQueryVariables>('QueuePendingCount', () =>
    HttpResponse.json({ data: { queueHealth: buildQueuePendingCount() } }),
  ),
  api.query<RemovalReasonsQuery, RemovalReasonsQueryVariables>('RemovalReasons', ({ variables }) =>
    HttpResponse.json({
      data: {
        removalReasons: variables.includeArchived
          ? [...REMOVAL_REASONS, ARCHIVED_REMOVAL_REASON]
          : REMOVAL_REASONS,
      },
    }),
  ),
  // The reason mutations answer with the changed reason; the `RemovalReasons` query does not follow.
  api.mutation<CreateRemovalReasonMutation, CreateRemovalReasonMutationVariables>(
    'CreateRemovalReason',
    ({ variables }) => {
      const reason = {
        __typename: 'RemovalReason',
        id: 'reason-new',
        ...variables.input,
        archivedAt: null,
      };
      return HttpResponse.json({ data: { createRemovalReason: reason } });
    },
  ),
  api.mutation<UpdateRemovalReasonMutation, UpdateRemovalReasonMutationVariables>(
    'UpdateRemovalReason',
    ({ variables }) =>
      HttpResponse.json({
        data: {
          updateRemovalReason: { ...findRemovalReason(String(variables.id)), ...variables.input },
        },
      }),
  ),
  api.mutation<ArchiveRemovalReasonMutation, ArchiveRemovalReasonMutationVariables>(
    'ArchiveRemovalReason',
    ({ variables }) =>
      HttpResponse.json({
        data: {
          archiveRemovalReason: {
            ...findRemovalReason(String(variables.id)),
            archivedAt: '2026-11-30T12:00:00.000Z',
          },
        },
      }),
  ),
  // The moderation mutations apply to every fixture item, and undo brings the items of a batch back.
  api.mutation<ApproveContentMutation, ApproveContentMutationVariables>(
    'ApproveContent',
    ({ variables }) =>
      HttpResponse.json({
        data: {
          approveContent: buildModerationPayload(toIds(variables.input.contentIds), 'APPROVED'),
        },
      }),
  ),
  api.mutation<RemoveContentMutation, RemoveContentMutationVariables>(
    'RemoveContent',
    ({ variables }) =>
      HttpResponse.json({
        data: {
          removeContent: buildModerationPayload(toIds(variables.input.contentIds), 'REMOVED'),
        },
      }),
  ),
  api.mutation<BanAuthorMutation, BanAuthorMutationVariables>('BanAuthor', ({ variables }) =>
    HttpResponse.json({
      data: { banAuthor: buildModerationPayload(toIds(variables.input.contentIds), 'REMOVED') },
    }),
  ),
  api.mutation<UndoModerationMutation, UndoModerationMutationVariables>(
    'UndoModeration',
    ({ variables }) =>
      HttpResponse.json({ data: { undoModeration: buildUndoPayload(String(variables.batchId)) } }),
  ),
];
