import { graphql, HttpResponse, type RequestHandler } from 'msw';
import type {
  QueueMetaQuery,
  QueueMetaQueryVariables,
  QueueQuery,
  QueueQueryVariables,
} from '@/gql/graphql';
import { buildQueuePage } from '@/test/fixtures/queue';

// Three pages of 50, so that the default queue has a next page and an end.
const DEFAULT_QUEUE_SIZE = 120;

const api = graphql.link('/api/graphql');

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
];
