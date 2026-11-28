import { act, renderHook, waitFor } from '@testing-library/react';
import { graphql, HttpResponse } from 'msw';
import type { QueueQuery, QueueQueryVariables } from '@/gql/graphql';
import { ApolloProvider } from '@/lib/apollo/apollo-provider';
import { buildQueuePage } from '@/test/fixtures/queue';
import { server } from '@/test/msw/server';
import { useQueue } from './use-queue';

// Jest runs no App Router; the mock reads the address at each render (see use-url-state.test.tsx).
jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const api = graphql.link('/api/graphql');

const serverError = {
  errors: [{ message: 'Unexpected error.', extensions: { code: 'INTERNAL_SERVER_ERROR' } }],
};

/**
 * Serves a queue of `totalCount` items and records the variables of each request. `hold()` keeps
 * the next responses back until the function that it returns runs, so a test can act while a
 * request is in flight.
 */
function useQueueHandler({ totalCount = 120, failNextPage = false } = {}) {
  const requests: QueueQueryVariables[] = [];
  let failNext = failNextPage;
  let held: Promise<void> | null = null;
  server.use(
    api.query<QueueQuery, QueueQueryVariables>('Queue', async ({ variables }) => {
      requests.push(variables);
      await held;
      if (variables.after && failNext) {
        failNext = false;
        return HttpResponse.json(serverError);
      }
      return HttpResponse.json({
        data: {
          queue: buildQueuePage(variables.first, { after: variables.after ?? null, totalCount }),
        },
      });
    }),
  );
  return {
    requests,
    hold() {
      let release = () => {};
      held = new Promise((resolve) => {
        release = () => {
          held = null;
          resolve();
        };
      });
      return release;
    },
  };
}

function renderUseQueue(url = '/queue') {
  window.history.replaceState(null, '', url);
  return renderHook(() => useQueue(), { wrapper: ApolloProvider });
}

// Apollo reports a new network status on a later tick: an async act waits for it.
async function run(callback: () => void) {
  await act(async () => {
    callback();
    await Promise.resolve();
  });
}

function afterCursors(requests: QueueQueryVariables[]) {
  return requests.map((variables) => variables.after ?? null);
}

describe('useQueue', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('loads the first page of the queue', async () => {
    useQueueHandler();
    const { result } = renderUseQueue();

    expect(result.current.isLoading).toBe(true);
    expect(result.current.items).toEqual([]);

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.items).toHaveLength(50);
    expect(result.current.items[0]?.id).toBe('content-00001');
    expect(result.current.items[49]?.id).toBe('content-00050');
    expect(result.current.totalCount).toBe(120);
    expect(result.current.hasNextPage).toBe(true);
    expect(result.current.isFetchingMore).toBe(false);
    expect(result.current.error).toBeUndefined();
  });

  it('keeps the same items array while the data does not change', async () => {
    useQueueHandler();
    const { result, rerender } = renderUseQueue();
    await waitFor(() => expect(result.current.items).toHaveLength(50));
    const { items } = result.current;

    rerender();

    expect(result.current.items).toBe(items);
  });

  it('appends the next pages on loadMore, until the last page', async () => {
    const queue = useQueueHandler({ totalCount: 70 });
    const { result } = renderUseQueue();
    await waitFor(() => expect(result.current.items).toHaveLength(50));

    const release = queue.hold();
    await run(() => result.current.loadMore());

    expect(result.current.isFetchingMore).toBe(true);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.items).toHaveLength(50);

    release();
    await waitFor(() => expect(result.current.isFetchingMore).toBe(false));
    expect(afterCursors(queue.requests)).toEqual([null, 'cursor-50']);
    expect(result.current.items.map((item) => item.id).slice(48, 52)).toEqual([
      'content-00049',
      'content-00050',
      'content-00051',
      'content-00052',
    ]);
    expect(result.current.items).toHaveLength(70);
    expect(result.current.totalCount).toBe(70);
    expect(result.current.hasNextPage).toBe(false);

    await run(() => result.current.loadMore());

    expect(result.current.isFetchingMore).toBe(false);
    expect(queue.requests).toHaveLength(2);
  });

  it('ignores a second loadMore while the next page is loading', async () => {
    const queue = useQueueHandler();
    const { result } = renderUseQueue();
    await waitFor(() => expect(result.current.items).toHaveLength(50));

    const release = queue.hold();
    await run(() => {
      result.current.loadMore();
      result.current.loadMore();
    });
    await run(() => result.current.loadMore());
    release();
    await waitFor(() => expect(result.current.items).toHaveLength(100));

    expect(afterCursors(queue.requests)).toEqual([null, 'cursor-50']);
  });

  it('ignores loadMore while the list is refetched', async () => {
    const queue = useQueueHandler();
    const { result } = renderUseQueue();
    await waitFor(() => expect(result.current.items).toHaveLength(50));

    const release = queue.hold();
    await run(() => result.current.refetch());
    await run(() => result.current.loadMore());

    expect(result.current.isFetchingMore).toBe(false);

    release();
    // loadMore works again when the refetch is done.
    await waitFor(async () => {
      await run(() => result.current.loadMore());
      expect(result.current.isFetchingMore).toBe(true);
    });
    await waitFor(() => expect(result.current.items).toHaveLength(100));
    expect(afterCursors(queue.requests)).toEqual([null, null, 'cursor-50']);
  });

  it('gives the error when the queue does not load, and loads it again on refetch', async () => {
    let fail = true;
    server.use(
      api.query<QueueQuery, QueueQueryVariables>('Queue', ({ variables }) =>
        fail
          ? HttpResponse.json(serverError)
          : HttpResponse.json({ data: { queue: buildQueuePage(variables.first) } }),
      ),
    );
    const { result } = renderUseQueue();

    await waitFor(() => expect(result.current.error).toBeDefined());
    expect(result.current.error?.message).toBe('Unexpected error.');
    expect(result.current.isLoading).toBe(false);
    expect(result.current.items).toEqual([]);

    fail = false;
    await run(() => result.current.refetch());

    await waitFor(() => expect(result.current.items).toHaveLength(50));
    expect(result.current.error).toBeUndefined();
  });

  it('keeps the items and gives loadMoreError when the next page does not load', async () => {
    const queue = useQueueHandler({ failNextPage: true });
    const { result } = renderUseQueue();
    await waitFor(() => expect(result.current.items).toHaveLength(50));

    await run(() => result.current.loadMore());

    await waitFor(() => expect(result.current.loadMoreError).toBeDefined());
    expect(result.current.loadMoreError?.message).toBe('Unexpected error.');
    expect(result.current.isFetchingMore).toBe(false);
    expect(result.current.error).toBeUndefined();
    expect(result.current.items).toHaveLength(50);
    expect(result.current.hasNextPage).toBe(true);

    const release = queue.hold();
    await run(() => result.current.loadMore());

    expect(result.current.loadMoreError).toBeUndefined();
    release();
    await waitFor(() => expect(result.current.items).toHaveLength(100));
    expect(afterCursors(queue.requests)).toEqual([null, 'cursor-50', 'cursor-50']);
  });

  it('clears loadMoreError when the filters change', async () => {
    useQueueHandler({ failNextPage: true });
    const { result, rerender } = renderUseQueue();
    await waitFor(() => expect(result.current.items).toHaveLength(50));
    await run(() => result.current.loadMore());
    await waitFor(() => expect(result.current.loadMoreError).toBeDefined());

    window.history.pushState(null, '', '/queue?reasons=SPAM');
    await run(() => rerender());

    expect(result.current.loadMoreError).toBeUndefined();
  });

  it('sends the filters and the sort of the URL, and loads again when they change', async () => {
    const queue = useQueueHandler();
    const { result, rerender } = renderUseQueue(
      '/queue?reasons=SPAM,OFF_TOPIC&types=POST&communities=budget-travel&age=LAST_HOUR&sort=NEWEST&item=content-00007',
    );
    await waitFor(() => expect(result.current.items).toHaveLength(50));

    expect(queue.requests).toEqual([
      {
        first: 50,
        filter: {
          reasons: ['OFF_TOPIC', 'SPAM'],
          types: ['POST'],
          communitySlugs: ['budget-travel'],
          age: 'LAST_HOUR',
        },
        sort: 'NEWEST',
      },
    ]);

    const release = queue.hold();
    window.history.pushState(null, '', '/queue?sort=MOST_REPORTED');
    await run(() => rerender());

    expect(result.current.isLoading).toBe(true);
    expect(result.current.items).toEqual([]);
    release();
    await waitFor(() => expect(result.current.items).toHaveLength(50));
    expect(queue.requests.at(-1)).toEqual({
      first: 50,
      filter: { reasons: [], types: [], communitySlugs: [] },
      sort: 'MOST_REPORTED',
    });
  });
});
