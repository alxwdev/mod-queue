import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { delay, graphql, HttpResponse, type RequestHandler } from 'msw';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { mockViewport } from '@/test/viewport';
import { QueueScreen } from './queue-screen';

// Jest runs no App Router; the mock reads the address at each render (see use-url-state.test.tsx).
jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const api = graphql.link('/api/graphql');

const MUTATIONS = new Set(['ApproveContent', 'RemoveContent', 'BanAuthor', 'UndoModeration']);

// A mutation waits this long, so the optimistic state shows. A test waits longer for a response.
const RESPONSE_DELAY_MS = 500;
const RESPONSE_TIMEOUT = { timeout: 2000 };

const TABLET_PX = 800;
const PHONE_PX = 375;

const serverError = {
  errors: [{ message: 'Unexpected error.', extensions: { code: 'INTERNAL_SERVER_ERROR' } }],
};

/**
 * Records the variables of each mutation and holds it for 500 ms. The request then goes on to the
 * test's own `handlers`, else to the default handlers.
 */
function serve(...handlers: RequestHandler[]) {
  const mutations: { operationName: string; variables: Record<string, unknown> }[] = [];
  server.use(...handlers);
  // Added last, so it runs first; a resolver that returns nothing passes the request on.
  server.use(
    api.operation(async ({ operationName, variables }) => {
      if (!MUTATIONS.has(operationName)) return;
      mutations.push({ operationName, variables });
      await delay(RESPONSE_DELAY_MS);
    }),
  );
  return {
    variablesOf(operationName: string) {
      return mutations
        .filter((mutation) => mutation.operationName === operationName)
        .map((mutation) => mutation.variables);
    },
  };
}

let viewport: ReturnType<typeof mockViewport> | undefined;

/** Renders the queue screen and waits for the first page of the default queue (120 items). */
async function renderScreen() {
  const user = userEvent.setup();
  renderWithProviders(<QueueScreen />, { route: '/queue' });
  await screen.findByText('120 reports');
  return { user };
}

// While a sheet is open, Radix hides the rest of the page from the accessibility tree.
function rowsOf() {
  const list = screen.getByRole('listbox', { name: 'Report queue', hidden: true });
  return within(list).getAllByRole('option', { hidden: true });
}

/** The content ids of the rendered rows, in list order. */
function rowIds() {
  return rowsOf().map((row) => row.id.replace('queue-row-', ''));
}

/** Waits until the preview shows the item whose heading is `heading`, so its actions are enabled. */
async function findPreview(heading: string) {
  return screen.findByRole('heading', { level: 2, name: heading, hidden: true });
}

/** The toast whose title or description is `title`, if one is open. */
function queryToast(title: string) {
  // Each toast is a list item. While a sheet is open, Radix hides the toasts, and a hidden region
  // has no accessible name, so the region "Notifications (F8)" cannot be found by its name.
  return screen
    .queryAllByRole('listitem', { hidden: true })
    .find((item) => within(item).queryByText(title));
}

/** Waits for the toast whose text includes `title`. */
async function findToast(title: string) {
  return waitFor(() => {
    const toast = queryToast(title);
    if (!toast) throw new Error(`No toast with the text "${title}".`);
    return toast;
  }, RESPONSE_TIMEOUT);
}

/**
 * The Undo button of a toast, when the pointer reaches it: Radix lets the pointer into the toasts in
 * a React transition, which can end after the toast is on screen.
 */
async function findUndo(toast: HTMLElement) {
  const undo = within(toast).getByRole('button', { name: 'Undo' });
  await waitFor(() => expect(undo).not.toHaveStyle({ pointerEvents: 'none' }));
  return undo;
}

describe('QueueScreen actions', () => {
  afterEach(() => {
    viewport?.restore();
    viewport = undefined;
    window.history.replaceState(null, '', '/');
  });

  it('approve takes the item out of the list before the response, then shows "Approved" with Undo', async () => {
    const mock = serve();
    const { user } = await renderScreen();
    await findPreview('Post 1');

    await user.click(screen.getByRole('button', { name: 'Approve' }));

    await waitFor(() => expect(rowIds()[0]).toBe('content-00002'));
    expect(screen.getByText('119 reports')).toBeInTheDocument();
    // The response brings the toast.
    expect(queryToast('Approved')).toBeUndefined();

    const toast = await findToast('Approved');
    expect(toast).toHaveTextContent('Press Z to undo.');
    expect(within(toast).getByRole('button', { name: 'Undo' })).toBeInTheDocument();
    expect(rowIds()[0]).toBe('content-00002');
    expect(mock.variablesOf('ApproveContent')).toEqual([
      { input: { contentIds: ['content-00001'] } },
    ]);
  });

  it('brings the item back and shows an error toast when the server fails', async () => {
    serve(api.mutation('ApproveContent', () => HttpResponse.json(serverError)));
    const { user } = await renderScreen();
    await findPreview('Post 1');

    await user.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(rowIds()[0]).toBe('content-00002'));

    const toast = await findToast("Couldn't approve 1 item.");
    expect(toast).toHaveTextContent("It's back in the queue.");
    expect(within(toast).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    await waitFor(() => expect(rowIds().slice(0, 2)).toEqual(['content-00001', 'content-00002']));
    expect(screen.getByText('120 reports')).toBeInTheDocument();
    expect(queryToast('Approved')).toBeUndefined();
  });

  it('Undo in the toast puts the item back at its sorted position', async () => {
    const mock = serve();
    const { user } = await renderScreen();
    await user.click(rowsOf()[1]!);
    await findPreview('Comment by user_2');
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    const approved = await findToast('Approved');
    expect(rowIds().slice(0, 2)).toEqual(['content-00001', 'content-00003']);

    await user.click(await findUndo(approved));

    // Before the response: from the snapshot that the approve took.
    const sorted = ['content-00001', 'content-00002', 'content-00003'];
    await waitFor(() => expect(rowIds().slice(0, 3)).toEqual(sorted));
    expect(queryToast('Undone')).toBeUndefined();

    expect(await findToast('Undone')).toHaveTextContent('1 item is back in the queue.');
    expect(rowIds().slice(0, 3)).toEqual(sorted);
    expect(screen.getByText('120 reports')).toBeInTheDocument();
    expect(mock.variablesOf('UndoModeration')).toEqual([{ batchId: 'batch:content-00002' }]);
  });

  it('approve and undo of an item that is not loaded change the size of the queue', async () => {
    serve();
    const user = userEvent.setup();
    // The first page has items 1–50: item 81 sorts after them, and the next page would bring it.
    renderWithProviders(<QueueScreen />, { route: '/queue?item=content-00081' });
    await screen.findByText('120 reports');
    await findPreview('Post 81');

    await user.click(screen.getByRole('button', { name: 'Approve' }));

    // Before the response.
    expect(await screen.findByText('119 reports')).toBeInTheDocument();
    const approved = await findToast('Approved');
    expect(screen.getByText('119 reports')).toBeInTheDocument();

    await user.click(await findUndo(approved));

    expect(await screen.findByText('120 reports')).toBeInTheDocument();
    await findToast('Undone');
    expect(screen.getByText('120 reports')).toBeInTheDocument();
  });

  it('warns when another moderator has already handled the item', async () => {
    serve(
      api.mutation('ApproveContent', () =>
        HttpResponse.json({
          data: {
            approveContent: {
              __typename: 'ModerationPayload',
              batchId: null,
              results: [
                {
                  __typename: 'ModerationItemResult',
                  contentId: 'content-00001',
                  outcome: 'ALREADY_HANDLED',
                  handledBy: { __typename: 'Moderator', username: 'mod_birch' },
                  content: { __typename: 'Content', id: 'content-00001', status: 'REMOVED' },
                },
              ],
            },
          },
        }),
      ),
    );
    const { user } = await renderScreen();
    await findPreview('Post 1');

    await user.click(screen.getByRole('button', { name: 'Approve' }));

    expect(await findToast('1 item was already handled by mod_birch.')).toBeInTheDocument();
    expect(queryToast('Approved')).toBeUndefined();
    expect(rowIds()[0]).toBe('content-00002');
  });

  it('bulk approve sends the 3 selected ids in list order and says "Approved 3 items"', async () => {
    const mock = serve();
    const { user } = await renderScreen();
    await user.click(rowsOf()[1]!);
    await findPreview('Comment by user_2');
    for (const index of [2, 0, 1]) {
      await user.click(within(rowsOf()[index]!).getByTestId('queue-row-checkbox'));
    }
    const bulkBar = screen.getByRole('group', { name: 'Bulk actions' });
    expect(bulkBar).toHaveTextContent('3 selected');

    await user.click(within(bulkBar).getByRole('button', { name: 'Approve' }));

    await waitFor(() => expect(rowIds()[0]).toBe('content-00004'));
    expect(screen.queryByRole('group', { name: 'Bulk actions' })).not.toBeInTheDocument();
    // The active item 2 was approved: the first remaining item after it becomes active.
    expect(await findPreview('Comment by user_4')).toBeInTheDocument();
    expect(await findToast('Approved 3 items')).toHaveTextContent('Press Z to undo.');
    expect(mock.variablesOf('ApproveContent')).toEqual([
      { input: { contentIds: ['content-00001', 'content-00002', 'content-00003'] } },
    ]);
  });

  it('on tablet, the open sheet shows the next item after approve', async () => {
    viewport = mockViewport(TABLET_PX);
    serve();
    const { user } = await renderScreen();
    await user.click(rowsOf()[2]!);
    const sheet = await screen.findByRole('dialog', { name: 'Report details' });
    await within(sheet).findByRole('heading', { level: 2, name: 'Post 3' });
    const historyLength = window.history.length;

    await user.click(within(sheet).getByRole('button', { name: 'Approve' }));

    expect(
      await within(sheet).findByRole('heading', { level: 2, name: 'Comment by user_4' }),
    ).toBeInTheDocument();
    // Replaced, not pushed: Back must not show the approved item.
    expect(window.location.search).toBe('?item=content-00004');
    expect(window.history.length).toBe(historyLength);
    expect(await findToast('Approved')).toBeInTheDocument();
  });

  // A modal sheet hides the rest of the page from screen readers and from Tab, so the toasts move
  // into it while it is open.
  it('on phone, shows the toast of an action inside the item view, where Undo can be reached', async () => {
    viewport = mockViewport(PHONE_PX);
    serve();
    const { user } = await renderScreen();
    await user.click(rowsOf()[0]!);
    const sheet = await screen.findByRole('dialog', { name: 'Report details' });
    await within(sheet).findByRole('heading', { level: 2, name: 'Post 1' });

    await user.click(within(sheet).getByRole('button', { name: 'Approve' }));

    expect(
      await within(sheet).findByRole('button', { name: 'Undo' }, RESPONSE_TIMEOUT),
    ).toBeInTheDocument();
  });

  it('has no axe violations with a toast open', async () => {
    serve();
    const { user } = await renderScreen();
    await findPreview('Post 1');
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    await findToast('Approved');
    await findPreview('Comment by user_2');
    // Radix writes the announcement of the toast on the next frame: let it render before axe runs.
    await waitFor(() =>
      expect(
        screen.getAllByRole('status').some((status) => status.textContent.includes('Approved')),
      ).toBe(true),
    );

    // The toast viewport is inside the render container; the whole document also covers portals.
    expect(await axe(document.body)).toHaveNoViolations();
  });
});
