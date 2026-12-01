import { graphql, HttpResponse, type RequestHandler } from 'msw';
import type {
  ApproveContentMutation,
  ApproveContentMutationVariables,
  BanAuthorMutation,
  BanAuthorMutationVariables,
  ContentPreviewQuery,
  ContentPreviewQueryVariables,
  QueueMetaQuery,
  QueueMetaQueryVariables,
  QueueQuery,
  QueueQueryVariables,
  RemovalReasonsQuery,
  RemovalReasonsQueryVariables,
  RemoveContentMutation,
  RemoveContentMutationVariables,
  UndoModerationMutation,
  UndoModerationMutationVariables,
} from '@/gql/graphql';
import {
  buildContentPreview,
  buildModerationPayload,
  buildQueuePage,
  buildUndoPayload,
  fixtureItemNumber,
} from '@/test/fixtures/queue';
import { REMOVAL_REASONS } from '@/test/fixtures/removal-reasons';

// Three pages of 50, so that the default queue has a next page and an end.
const DEFAULT_QUEUE_SIZE = 120;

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
  api.query<RemovalReasonsQuery, RemovalReasonsQueryVariables>('RemovalReasons', () =>
    HttpResponse.json({ data: { removalReasons: REMOVAL_REASONS } }),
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
