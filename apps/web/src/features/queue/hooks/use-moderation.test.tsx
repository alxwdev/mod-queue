import { type ApolloClient, gql, type TypedDocumentNode } from '@apollo/client';
import { useApolloClient, useQuery } from '@apollo/client/react';
import type { BanFormValues, RemoveFormValues } from '@modqueue/shared';
import { act, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, graphql, HttpResponse, type RequestHandler } from 'msw';
import { Providers } from '@/app/providers';
import { MOD_LOG_QUERY } from '@/features/mod-log/mod-log.graphql';
import { QUEUE_ITEM_FIELDS, QUEUE_QUERY } from '@/features/queue/graphql/queue.graphql';
import {
  QUEUE_SEARCH_PARAMS_DEFAULTS,
  toQueueVariables,
} from '@/features/queue/lib/queue-search-params';
import { QUEUE_PENDING_COUNT_QUERY } from '@/features/queue-health/queue-health.graphql';
import { buildModLogPage } from '@/test/fixtures/mod-log';
import { buildQueuePage } from '@/test/fixtures/queue';
import { buildQueuePendingCount } from '@/test/fixtures/queue-health';
import { server } from '@/test/msw/server';
import { mockViewport } from '@/test/viewport';
import { useModeration } from './use-moderation';

const api = graphql.link('/api/graphql');

const PHONE_PX = 375;

let viewport: ReturnType<typeof mockViewport> | undefined;

const variables = toQueueVariables(QUEUE_SEARCH_PARAMS_DEFAULTS);

type QueueHealthData = {
  queueHealth: {
    __typename: 'QueueHealth';
    summary: { __typename: 'QueueSummary'; pendingCount: number };
  };
};

const QUEUE_HEALTH_QUERY: TypedDocumentNode<QueueHealthData> = gql`
  query TestQueueHealth {
    queueHealth {
      summary {
        pendingCount
      }
    }
  }
`;

const REMOVE: RemoveFormValues = {
  action: 'remove',
  removalReasonId: 'reason-spam',
  notifyUser: true,
  messageToUser: 'Please read the rules.',
};

const BAN: BanFormValues = { ...REMOVE, action: 'ban', duration: '7' };

const MUTATIONS = new Set(['ApproveContent', 'RemoveContent', 'BanAuthor', 'UndoModeration']);

const serverError = {
  errors: [{ message: 'Unexpected error.', extensions: { code: 'INTERNAL_SERVER_ERROR' } }],
};

/**
 * Records the variables of each operation and holds each mutation for 300 ms, so that the
 * optimistic state shows. The request then goes on to the test's own `handlers`, else to the
 * default handlers.
 */
function serve(...handlers: RequestHandler[]) {
  const operations: { operationName: string; variables: Record<string, unknown> }[] = [];
  server.use(...handlers);
  // Added last, so it runs first; a resolver that returns nothing passes the request on.
  server.use(
    api.operation(async ({ operationName, variables: operationVariables }) => {
      operations.push({ operationName, variables: operationVariables });
      if (MUTATIONS.has(operationName)) await delay(300);
    }),
  );
  return {
    variablesOf(operationName: string) {
      return operations
        .filter((operation) => operation.operationName === operationName)
        .map((operation) => operation.variables);
    },
  };
}

type ResultOverrides = { handledBy?: string | null; status?: string };

/** One `ModerationItemResult` as the API sends it. */
function itemResult(
  contentId: string,
  outcome: 'APPLIED' | 'ALREADY_HANDLED' | 'NOT_FOUND',
  { handledBy = null, status = 'APPROVED' }: ResultOverrides = {},
) {
  return {
    __typename: 'ModerationItemResult',
    contentId,
    outcome,
    handledBy: handledBy === null ? null : { __typename: 'Moderator', username: handledBy },
    content: outcome === 'NOT_FOUND' ? null : { __typename: 'Content', id: contentId, status },
  };
}

function approveResponse(batchId: string | null, results: ReturnType<typeof itemResult>[]) {
  return api.mutation('ApproveContent', () =>
    HttpResponse.json({
      data: { approveContent: { __typename: 'ModerationPayload', batchId, results } },
    }),
  );
}

function renderModeration() {
  return renderHook(
    ({ queueVariables }) => {
      const { data } = useQuery(QUEUE_QUERY, { variables: queueVariables });
      return {
        moderation: useModeration({ queueVariables }),
        client: useApolloClient(),
        ids: data?.queue.edges.map((edge) => edge.node.id) ?? [],
        totalCount: data?.queue.totalCount,
      };
    },
    { wrapper: Providers, initialProps: { queueVariables: variables } },
  );
}

/** The status of an item as the screen sees it: with the optimistic layers. */
function statusOf(client: ApolloClient, id: string) {
  return client.cache.readFragment({
    fragment: QUEUE_ITEM_FIELDS,
    from: { __typename: 'Content', id },
    optimistic: true,
  })?.status;
}

/** Renders the hook next to the first queue page of the default handler (50 of 120 items). */
async function renderLoaded() {
  const view = renderModeration();
  await waitFor(() => expect(view.result.current.ids).toHaveLength(50));
  return view;
}

// Not a promise: an async function that returned the call's promise would wait for it to end.
type Started<T> = { done: Promise<T> };

// Apollo reports its updates on later ticks: start a call in an async act, so that the optimistic
// state renders (see use-queue.test.tsx).
async function start<T>(call: () => Promise<T>): Promise<Started<T>> {
  const started: Partial<Started<T>> = {};
  await act(async () => {
    started.done = call();
    await Promise.resolve();
  });
  if (!started.done) throw new Error('The call did not start.');
  return { done: started.done };
}

/** Waits for a started call to end and returns its result. */
async function finish<T>({ done }: Started<T>): Promise<T> {
  // A real promise: the thenable of `act` returns nothing from `then`, so `expect().resolves`
  // would not wait for it.
  return act(() => done);
}

async function run<T>(call: () => Promise<T>) {
  return finish(await start(call));
}

/** The toast whose text includes `title`. */
function toastWith(title: string) {
  const region = screen.getByRole('region', { name: 'Notifications (F8)' });
  const toast = within(region)
    .queryAllByRole('listitem')
    .find((item) => within(item).queryByText(title));
  if (!toast) throw new Error(`No toast with the text "${title}".`);
  return toast;
}

describe('useModeration', () => {
  afterEach(() => {
    window.localStorage.clear();
    viewport?.restore();
    viewport = undefined;
  });

  it('takes an approved item out of the queue before the response', async () => {
    const mock = serve();
    const { result } = await renderLoaded();

    const approved = await start(() => result.current.moderation.approve(['content-00002']));

    expect(result.current.ids).toHaveLength(49);
    expect(result.current.ids).not.toContain('content-00002');
    expect(result.current.totalCount).toBe(119);
    expect(statusOf(result.current.client, 'content-00002')).toBe('APPROVED');
    // No response yet: it brings the success toast.
    expect(screen.queryByText('Approved')).not.toBeInTheDocument();

    await expect(finish(approved)).resolves.toMatchObject({
      ok: true,
      batchId: 'batch:content-00002',
    });
    expect(result.current.ids).not.toContain('content-00002');
    expect(result.current.totalCount).toBe(119);
    expect(mock.variablesOf('ApproveContent')).toEqual([
      { input: { contentIds: ['content-00002'] } },
    ]);
  });

  it('adds the batch to the undo stack and shows a success toast with Undo', async () => {
    serve();
    const { result } = await renderLoaded();
    expect(result.current.moderation.canUndo).toBe(false);

    await run(() => result.current.moderation.approve(['content-00002']));

    expect(result.current.moderation.canUndo).toBe(true);
    const toast = toastWith('Approved');
    expect(toast).toHaveTextContent('Press Z to undo.');
    expect(within(toast).getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  });

  // Ctrl + Z is not a single key: it works after the toast has closed.
  it('names Ctrl + Z while single-key shortcuts are off', async () => {
    window.localStorage.setItem('modqueue:settings', JSON.stringify({ shortcutsEnabled: false }));
    serve();
    const { result } = await renderLoaded();

    await run(() => result.current.moderation.approve(['content-00002']));

    expect(toastWith('Approved')).toHaveTextContent('Press Ctrl+Z to undo.');
  });

  it('tells how to undo without the keyboard on a phone, which has no Z key (B8)', async () => {
    viewport = mockViewport(PHONE_PX);
    serve();
    const { result } = await renderLoaded();

    await run(() => result.current.moderation.approve(['content-00002']));

    expect(toastWith('Approved')).toHaveTextContent('Select Undo to revert.');
  });

  it('removes items with the reason and the message, and says how many', async () => {
    const mock = serve();
    const { result } = await renderLoaded();

    const removed = await start(() =>
      result.current.moderation.remove(['content-00001', 'content-00002'], REMOVE),
    );

    expect(result.current.ids.slice(0, 2)).toEqual(['content-00003', 'content-00004']);
    expect(statusOf(result.current.client, 'content-00001')).toBe('REMOVED');

    await finish(removed);
    expect(mock.variablesOf('RemoveContent')).toEqual([
      {
        input: {
          contentIds: ['content-00001', 'content-00002'],
          removalReasonId: 'reason-spam',
          messageToUser: 'Please read the rules.',
        },
      },
    ]);
    expect(toastWith('Removed 2 items')).toHaveTextContent('Press Z to undo.');
  });

  it('sends no message when the user is not notified', async () => {
    const mock = serve();
    const { result } = await renderLoaded();

    await run(() =>
      result.current.moderation.remove(['content-00001'], { ...REMOVE, notifyUser: false }),
    );

    expect(mock.variablesOf('RemoveContent')).toEqual([
      {
        input: {
          contentIds: ['content-00001'],
          removalReasonId: 'reason-spam',
          messageToUser: null,
        },
      },
    ]);
  });

  it.each([
    [['content-00003'], 'Banned user_3'],
    [['content-00003', 'content-00005'], 'Banned 2 authors'],
  ])('bans the authors of %j and says "%s"', async (ids, title) => {
    const mock = serve();
    const { result } = await renderLoaded();

    const banned = await start(() =>
      result.current.moderation.ban(ids, {
        ...BAN,
        duration: 'permanent',
        confirmPermanent: true,
      }),
    );
    expect(statusOf(result.current.client, 'content-00003')).toBe('REMOVED');
    await finish(banned);

    expect(result.current.ids).not.toContain('content-00003');
    expect(mock.variablesOf('BanAuthor')).toEqual([
      {
        input: {
          contentIds: ids,
          removalReasonId: 'reason-spam',
          messageToUser: 'Please read the rules.',
          durationDays: null,
        },
      },
    ]);
    expect(toastWith(title)).toBeInTheDocument();
  });

  it('brings the item back after a server error and shows an error toast whose Retry sends the same variables', async () => {
    const user = userEvent.setup();
    const mock = serve(
      api.mutation('ApproveContent', () => HttpResponse.json(serverError), { once: true }),
    );
    const { result } = await renderLoaded();

    const approved = await start(() => result.current.moderation.approve(['content-00002']));
    expect(result.current.ids).not.toContain('content-00002');

    await expect(finish(approved)).resolves.toMatchObject({ ok: false });
    expect(result.current.ids[1]).toBe('content-00002');
    expect(result.current.totalCount).toBe(120);
    expect(result.current.moderation.canUndo).toBe(false);
    const toast = toastWith("Couldn't approve 1 item.");
    expect(toast).toHaveTextContent("It's back in the queue.");

    const retry = within(toast).getByRole('button', { name: 'Retry' });
    // Radix lets the pointer into the toasts in a React transition, which can end after the first
    // toast is on screen.
    await waitFor(() => expect(retry).not.toHaveStyle({ pointerEvents: 'none' }));
    await user.click(retry);

    expect(await screen.findByText('Approved')).toBeInTheDocument();
    expect(result.current.ids).not.toContain('content-00002');
    expect(mock.variablesOf('ApproveContent')).toEqual([
      { input: { contentIds: ['content-00002'] } },
      { input: { contentIds: ['content-00002'] } },
    ]);
  });

  it('says how many items failed and names the authors of a failed ban', async () => {
    serve(
      api.mutation('ApproveContent', () => HttpResponse.json(serverError)),
      api.mutation('BanAuthor', () => HttpResponse.json(serverError)),
    );
    const { result } = await renderLoaded();

    await run(() => result.current.moderation.approve(['content-00001', 'content-00002']));
    await run(() => result.current.moderation.ban(['content-00003'], BAN));

    expect(toastWith("Couldn't approve 2 items.")).toHaveTextContent("They're back in the queue.");
    expect(toastWith("Couldn't ban the author of 1 item.")).toHaveTextContent(
      "It's back in the queue.",
    );

    await run(() => result.current.moderation.ban(['content-00004', 'content-00005'], BAN));

    expect(toastWith("Couldn't ban the authors of 2 items.")).toBeInTheDocument();
  });

  // Another moderator archived the reason after the dialog had loaded the list.
  it('says why the API refused the reason, offers no Retry and loads the reasons again', async () => {
    const reasonRefused = {
      errors: [
        {
          message: 'Some fields are not valid. Correct them and try again.',
          extensions: {
            code: 'BAD_USER_INPUT',
            fieldErrors: {
              removalReasonId: ['This removal reason is no longer available. Choose another one.'],
            },
          },
        },
      ],
    };
    const mock = serve(api.mutation('RemoveContent', () => HttpResponse.json(reasonRefused)));
    const { result } = await renderLoaded();

    await run(() => result.current.moderation.remove(['content-00001'], REMOVE));

    expect(result.current.ids[0]).toBe('content-00001');
    const toast = toastWith("Couldn't remove 1 item.");
    expect(toast).toHaveTextContent(
      'This removal reason is no longer available. Choose another one.',
    );
    expect(within(toast).queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    await waitFor(() => expect(mock.variablesOf('RemovalReasons')).toHaveLength(1));
  });

  it('warns about ALREADY_HANDLED items and keeps only the applied ones for undo', async () => {
    serve(
      approveResponse('batch:content-00001', [
        itemResult('content-00001', 'APPLIED'),
        itemResult('content-00002', 'ALREADY_HANDLED', {
          handledBy: 'mod_birch',
          status: 'REMOVED',
        }),
        itemResult('content-00003', 'ALREADY_HANDLED', {
          handledBy: 'mod_birch',
          status: 'REMOVED',
        }),
      ]),
    );
    const { result } = await renderLoaded();

    await run(() =>
      result.current.moderation.approve(['content-00001', 'content-00002', 'content-00003']),
    );

    expect(result.current.ids.slice(0, 2)).toEqual(['content-00004', 'content-00005']);
    expect(toastWith('Approved')).toHaveTextContent('Press Z to undo.');
    expect(toastWith('2 items were already handled by mod_birch.')).toBeInTheDocument();

    await start(() => result.current.moderation.undoLast());

    expect(result.current.ids.slice(0, 2)).toEqual(['content-00001', 'content-00004']);
  });

  it.each([
    [['mod_birch'], '1 item was already handled by mod_birch.'],
    [
      ['mod_birch', 'mod_ember', 'mod_birch'],
      '3 items were already handled by mod_birch and mod_ember.',
    ],
    [['mod_birch', null], '2 items were already handled.'],
  ])(
    'warns "%2$s" and adds no batch when nothing applied (handled by %1$j)',
    async (handledBy, message) => {
      const ids = handledBy.map((_, index) => `content-0000${index + 1}`);
      serve(
        approveResponse(
          null,
          ids.map((id, index) =>
            itemResult(id, 'ALREADY_HANDLED', { handledBy: handledBy[index] ?? null }),
          ),
        ),
      );
      const { result } = await renderLoaded();

      await run(() => result.current.moderation.approve(ids));

      expect(toastWith(message)).toBeInTheDocument();
      expect(screen.queryByText('Approved')).not.toBeInTheDocument();
      expect(result.current.moderation.canUndo).toBe(false);
      expect(result.current.ids).not.toContain('content-00001');
    },
  );

  it('says nothing about NOT_FOUND items and leaves them in the list', async () => {
    serve(
      approveResponse('batch:content-00001', [
        itemResult('content-00001', 'APPLIED'),
        itemResult('content-00002', 'NOT_FOUND'),
      ]),
    );
    const { result } = await renderLoaded();

    const outcome = await run(() =>
      result.current.moderation.approve(['content-00001', 'content-00002']),
    );

    expect(outcome).toMatchObject({
      ok: true,
      results: [
        { contentId: 'content-00001', outcome: 'APPLIED' },
        { contentId: 'content-00002', outcome: 'NOT_FOUND' },
      ],
    });
    expect(result.current.ids.slice(0, 2)).toEqual(['content-00002', 'content-00003']);
    expect(toastWith('Approved')).toBeInTheDocument();
    expect(screen.queryByText(/already handled/)).not.toBeInTheDocument();
  });

  it('drops the cached queue health with the response, not before it', async () => {
    serve();
    const { result } = await renderLoaded();
    const { cache } = result.current.client;
    cache.writeQuery({
      query: QUEUE_HEALTH_QUERY,
      data: {
        queueHealth: {
          __typename: 'QueueHealth',
          summary: { __typename: 'QueueSummary', pendingCount: 120 },
        },
      },
    });

    const approved = await start(() => result.current.moderation.approve(['content-00002']));
    expect(cache.readQuery({ query: QUEUE_HEALTH_QUERY, optimistic: true })).not.toBeNull();

    await finish(approved);
    expect(cache.readQuery({ query: QUEUE_HEALTH_QUERY })).toBeNull();
  });

  it.each<[string, (moderation: ReturnType<typeof useModeration>) => Promise<unknown>]>([
    ['approve', (moderation) => moderation.approve(['content-00002'])],
    ['remove', (moderation) => moderation.remove(['content-00002'], REMOVE)],
    ['ban', (moderation) => moderation.ban(['content-00002'], BAN)],
  ])(
    '%s loads the pending count again while an older request for it is in flight',
    async (_name, command) => {
      let requests = 0;
      serve(
        api.query('QueuePendingCount', () => {
          requests += 1;
          // The first request gets no answer.
          if (requests === 1) return new Promise<never>(() => {});
          return HttpResponse.json({ data: { queueHealth: buildQueuePendingCount(119) } });
        }),
      );
      const { result } = renderHook(
        () => ({
          moderation: useModeration({ queueVariables: variables }),
          // As the badge of the navigation does it.
          count: useQuery(QUEUE_PENDING_COUNT_QUERY, { context: { queryDeduplication: false } })
            .data,
        }),
        { wrapper: Providers },
      );
      await waitFor(() => expect(requests).toBe(1));

      await run(() => command(result.current.moderation));

      await waitFor(() => expect(result.current.count?.queueHealth.summary.pendingCount).toBe(119));
      expect(requests).toBe(2);
    },
  );

  it('undo drops the cached queue health and mod log with the response, not before it', async () => {
    serve();
    const { result } = await renderLoaded();
    const { cache } = result.current.client;
    const modLog = { query: MOD_LOG_QUERY, variables: { first: 50, filter: {} } };
    await run(() => result.current.moderation.approve(['content-00002']));
    cache.writeQuery({
      query: QUEUE_HEALTH_QUERY,
      data: {
        queueHealth: {
          __typename: 'QueueHealth',
          summary: { __typename: 'QueueSummary', pendingCount: 119 },
        },
      },
    });
    cache.writeQuery({ ...modLog, data: { modLog: buildModLogPage(50, { totalCount: 50 }) } });

    const undone = await start(() => result.current.moderation.undoLast());
    expect(cache.readQuery({ query: QUEUE_HEALTH_QUERY, optimistic: true })).not.toBeNull();
    expect(cache.readQuery({ ...modLog, optimistic: true })).not.toBeNull();

    await finish(undone);
    expect(cache.readQuery({ query: QUEUE_HEALTH_QUERY })).toBeNull();
    expect(cache.readQuery(modLog)).toBeNull();
    // The restored item is in the list of the cache, so it stays.
    expect(result.current.ids).toContain('content-00002');
    expect(statusOf(result.current.client, 'content-00002')).toBe('PENDING');
  });

  it('undo puts the item back at its sorted position', async () => {
    const mock = serve();
    const { result } = await renderLoaded();
    await run(() => result.current.moderation.approve(['content-00002']));

    const undone = await start(() => result.current.moderation.undoLast());

    // Before the response: from the snapshot.
    expect(result.current.ids.slice(0, 3)).toEqual([
      'content-00001',
      'content-00002',
      'content-00003',
    ]);
    expect(result.current.totalCount).toBe(120);
    expect(statusOf(result.current.client, 'content-00002')).toBe('PENDING');

    await expect(finish(undone)).resolves.toEqual({ ok: true, restoredIds: ['content-00002'] });
    expect(result.current.ids.slice(0, 3)).toEqual([
      'content-00001',
      'content-00002',
      'content-00003',
    ]);
    expect(result.current.ids).toHaveLength(50);
    expect(result.current.totalCount).toBe(120);
    expect(result.current.moderation.canUndo).toBe(false);
    expect(mock.variablesOf('UndoModeration')).toEqual([{ batchId: 'batch:content-00002' }]);
    expect(toastWith('Undone')).toHaveTextContent('1 item is back in the queue.');
  });

  it('undo of a bulk batch whose items were never previewed restores all of them after cache.gc()', async () => {
    serve();
    const { result } = await renderLoaded();
    const ids = ['content-00003', 'content-00004', 'content-00005'];
    await run(() => result.current.moderation.approve(ids));
    expect(toastWith('Approved 3 items')).toBeInTheDocument();

    act(() => {
      result.current.client.cache.gc();
    });
    // No list and no preview holds the items any more, so the cache has dropped them.
    const cached = JSON.stringify(result.current.client.cache.extract());
    expect(cached).toContain('Content:content-00006');
    for (const id of ids) expect(cached).not.toContain(`Content:${id}`);

    const undone = await start(() => result.current.moderation.undoLast());

    expect(result.current.ids.slice(0, 6)).toEqual([
      'content-00001',
      'content-00002',
      ...ids,
      'content-00006',
    ]);

    await expect(finish(undone)).resolves.toEqual({ ok: true, restoredIds: ids });
    expect(result.current.ids.slice(0, 6)).toEqual([
      'content-00001',
      'content-00002',
      ...ids,
      'content-00006',
    ]);
    expect(result.current.totalCount).toBe(120);
    expect(toastWith('Undone')).toHaveTextContent('3 items are back in the queue.');
  });

  it.each([
    ['UNDO_EXPIRED', 'The 10-minute undo window has passed.'],
    ['FORBIDDEN', 'Only the moderator who made it can undo it.'],
    ['NOT_FOUND', 'It was already undone.'],
  ])('%s: shows an error toast without Retry and drops the batch', async (code, description) => {
    serve(
      api.mutation('UndoModeration', () =>
        HttpResponse.json({ errors: [{ message: 'Refused.', extensions: { code } }] }),
      ),
    );
    const { result } = await renderLoaded();
    await run(() => result.current.moderation.approve(['content-00002']));

    const undone = await start(() => result.current.moderation.undoLast());
    expect(result.current.ids).toContain('content-00002');

    await expect(finish(undone)).resolves.toMatchObject({ ok: false });
    expect(result.current.ids).not.toContain('content-00002');
    expect(result.current.moderation.canUndo).toBe(false);
    const toast = toastWith('Couldn\'t undo "Approved".');
    expect(toast).toHaveTextContent(description);
    expect(within(toast).queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    await expect(run(() => result.current.moderation.undoLast())).resolves.toBeNull();
  });

  it('offers Retry when undo fails for another reason, and Retry undoes the same batch', async () => {
    const user = userEvent.setup();
    const mock = serve(api.mutation('UndoModeration', () => HttpResponse.error(), { once: true }));
    const { result } = await renderLoaded();
    await run(() => result.current.moderation.approve(['content-00002']));

    await expect(run(() => result.current.moderation.undoLast())).resolves.toMatchObject({
      ok: false,
    });

    expect(result.current.ids).not.toContain('content-00002');
    expect(result.current.moderation.canUndo).toBe(false);
    const toast = toastWith('Couldn\'t undo "Approved".');
    expect(toast).toHaveTextContent('Check your connection, then retry.');

    await user.click(within(toast).getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Undone')).toBeInTheDocument();
    expect(result.current.ids[1]).toBe('content-00002');
    expect(mock.variablesOf('UndoModeration')).toEqual([
      { batchId: 'batch:content-00002' },
      { batchId: 'batch:content-00002' },
    ]);
  });

  it("undoes the toast's own batch from its Undo button, and nothing once that batch is undone", async () => {
    const user = userEvent.setup();
    const mock = serve();
    const { result } = await renderLoaded();
    await run(() => result.current.moderation.approve(['content-00002']));
    await run(() => result.current.moderation.remove(['content-00004'], REMOVE));

    // The older batch, although the newer one is on top of the stack.
    await user.click(within(toastWith('Approved')).getByRole('button', { name: 'Undo' }));

    expect(await screen.findByText('Undone')).toBeInTheDocument();
    expect(result.current.ids[1]).toBe('content-00002');
    expect(result.current.ids).not.toContain('content-00004');
    expect(mock.variablesOf('UndoModeration')).toEqual([{ batchId: 'batch:content-00002' }]);

    await run(() => result.current.moderation.undoLast());
    expect(result.current.ids[3]).toBe('content-00004');
    expect(result.current.moderation.canUndo).toBe(false);

    const mutate = jest.spyOn(result.current.client, 'mutate');
    await user.click(within(toastWith('Removed')).getByRole('button', { name: 'Undo' }));
    expect(mutate).not.toHaveBeenCalled();
    expect(mock.variablesOf('UndoModeration')).toEqual([
      { batchId: 'batch:content-00002' },
      { batchId: 'batch:content-00004' },
    ]);
  });

  it('undo puts the item into the list on screen when the filters changed after the action', async () => {
    const newest = { ...variables, sort: 'NEWEST' as const };
    serve(
      // The newest-first list without item 2, as the API gives it after the approve.
      api.query('Queue', ({ variables: queryVariables }) => {
        if (queryVariables.sort !== 'NEWEST') return undefined;
        const page = buildQueuePage(50, { totalCount: 120 });
        const edges = page.edges.filter((edge) => edge.node.id !== 'content-00002').reverse();
        return HttpResponse.json({ data: { queue: { ...page, edges, totalCount: 119 } } });
      }),
    );
    const { result, rerender } = await renderLoaded();
    await run(() => result.current.moderation.approve(['content-00002']));

    rerender({ queueVariables: newest });
    await waitFor(() => expect(result.current.ids).toHaveLength(49));
    expect(result.current.ids).not.toContain('content-00002');

    await run(() => result.current.moderation.undoLast());

    expect(result.current.ids).toHaveLength(50);
    expect(result.current.ids.slice(-2)).toEqual(['content-00002', 'content-00001']);
    expect(result.current.totalCount).toBe(120);
  });

  // `z` right after `a`: the batch of the approve joins the undo stack only with the response.
  it('undo before the response of the last action undoes that action, not the one before it', async () => {
    const mock = serve();
    const { result } = await renderLoaded();
    await run(() => result.current.moderation.approve(['content-00001']));
    const approving = await start(() => result.current.moderation.approve(['content-00002']));

    const undone = await start(() => result.current.moderation.undoLast());
    await finish(approving);

    await expect(finish(undone)).resolves.toEqual({ ok: true, restoredIds: ['content-00002'] });
    expect(mock.variablesOf('UndoModeration')).toEqual([{ batchId: 'batch:content-00002' }]);
    expect(result.current.ids).toContain('content-00002');
    expect(result.current.ids).not.toContain('content-00001');
    expect(result.current.moderation.canUndo).toBe(true);
  });

  it('undo before the response of the only action undoes it when the response comes', async () => {
    serve();
    const { result } = await renderLoaded();
    const approving = await start(() => result.current.moderation.approve(['content-00002']));

    const undone = await start(() => result.current.moderation.undoLast());
    await finish(approving);

    await expect(finish(undone)).resolves.toEqual({ ok: true, restoredIds: ['content-00002'] });
    expect(statusOf(result.current.client, 'content-00002')).toBe('PENDING');
  });

  it('clears the undo stack when the moderator changes', async () => {
    serve();
    const { result } = await renderLoaded();
    await run(() => result.current.moderation.approve(['content-00002']));
    expect(result.current.moderation.canUndo).toBe(true);

    // The moderator switcher resets the store.
    await act(async () => {
      await result.current.client.resetStore();
    });

    expect(result.current.moderation.canUndo).toBe(false);
    await expect(run(() => result.current.moderation.undoLast())).resolves.toBeNull();
  });
});
