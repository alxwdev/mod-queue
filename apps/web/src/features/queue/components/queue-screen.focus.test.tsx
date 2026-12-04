import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { delay, graphql, HttpResponse } from 'msw';
import { AppShell } from '@/components/layout/app-shell';
import type {
  QueueQuery,
  QueueQueryVariables,
  UndoModerationMutation,
  UndoModerationMutationVariables,
} from '@/gql/graphql';
import { buildQueuePage, buildUndoPayload } from '@/test/fixtures/queue';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { mockViewport } from '@/test/viewport';
import { QueueScreen } from './queue-screen';

// Jest runs no App Router; the mock reads the address at each render (see use-url-state.test.tsx).
// AppShell also reads the path.
jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
  usePathname: () => window.location.pathname,
}));

const api = graphql.link('/api/graphql');

const TABLET_PX = 800;
// More than the frames that a focus move waits for its target.
const SETTLE_MS = 100;

const serverError = {
  errors: [{ message: 'Unexpected error.', extensions: { code: 'INTERNAL_SERVER_ERROR' } }],
};

let viewport: ReturnType<typeof mockViewport> | undefined;

/** Serves a queue of `size` items, and of `spamSize` items with the Spam filter. */
function serveQueue(size: number, { spamSize = size }: { spamSize?: number } = {}) {
  server.use(
    api.query<QueueQuery, QueueQueryVariables>('Queue', ({ variables }) => {
      const totalCount = variables.filter.reasons?.includes('SPAM') ? spamSize : size;
      return HttpResponse.json({
        data: {
          queue: buildQueuePage(variables.first, { after: variables.after ?? null, totalCount }),
        },
      });
    }),
  );
}

/** Holds the requests of an operation until `release()`; other requests pass. */
function holdNext(operation: string) {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  // A resolver that returns nothing passes the request on to the handlers below it.
  server.use(
    api.operation(async ({ operationName }) => {
      if (operationName === operation) await held;
    }),
  );
  return { release };
}

/** Renders the queue screen and waits for the size of the queue in the toolbar. */
async function renderScreen({
  route = '/queue',
  width,
  size = '120 reports',
}: { route?: string; width?: number; size?: string } = {}) {
  if (width !== undefined) viewport = mockViewport(width);
  const user = userEvent.setup();
  const view = renderWithProviders(<QueueScreen />, { route });
  // A row also shows its count of reports ("1 report").
  await screen.findByText(size, { selector: 'p' });
  return { user, container: view.container, rerender: () => view.rerender(<QueueScreen />) };
}

/** The row of item n (`content-0000n`). While a sheet is open, Radix hides the list. */
function rowOf(n: number) {
  const id = `queue-row-content-${String(n).padStart(5, '0')}`;
  const row = screen.getAllByRole('option', { hidden: true }).find((option) => option.id === id);
  if (!row) throw new Error(`Row ${n} is not rendered.`);
  return row;
}

async function expectFocusOnRow(n: number) {
  await waitFor(() => expect(rowOf(n)).toHaveFocus());
}

/** Waits until the preview shows the item whose heading is `heading`. */
async function findPreview(heading: string) {
  return screen.findByRole('heading', { level: 2, name: heading, hidden: true });
}

/** The toast whose title is `title`: each toast is a list item. */
async function findToast(title: string) {
  return waitFor(() => {
    const toast = screen
      .queryAllByRole('listitem', { hidden: true })
      .find((item) => within(item).queryByText(title));
    if (!toast) throw new Error(`No toast with the text "${title}".`);
    return toast;
  });
}

/** Selects the rows of the items `numbers` with their checkboxes; the active item stays. */
async function selectRows(user: ReturnType<typeof userEvent.setup>, numbers: number[]) {
  for (const n of numbers) {
    await user.click(within(rowOf(n)).getByTestId('queue-row-checkbox'));
  }
}

async function approveSelection(user: ReturnType<typeof userEvent.setup>) {
  const bulkBar = screen.getByRole('group', { name: 'Bulk actions' });
  await user.click(within(bulkBar).getByRole('button', { name: 'Approve' }));
}

/** The live regions whose text includes `text`: the app's Announcer and the one of Radix Toast. */
function liveRegionsWith(text: string) {
  return [
    ...screen.queryAllByRole('status', { hidden: true }),
    ...screen.queryAllByRole('alert', { hidden: true }),
  ].filter((region) => region.textContent.includes(text));
}

/** Lets the frames pass in which a focus move would happen. */
async function settle() {
  await act(() => delay(SETTLE_MS));
}

describe('QueueScreen focus rules', () => {
  // jsdom does not scroll: scrollTo sets the offset and sends the scroll event after it returns, as
  // a browser does. The virtualizer limits the offset to scrollHeight - clientHeight, and jsdom's
  // scrollHeight is 0: give the content a height.
  beforeEach(() => {
    jest.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(10_000_000);
    jest.spyOn(Element.prototype, 'scrollTo').mockImplementation(function (
      this: Element,
      options?: ScrollToOptions | number,
    ) {
      const top = typeof options === 'object' ? (options.top ?? 0) : 0;
      // A browser sends no scroll event when the offset stays the same.
      if (this.scrollTop === top) return;
      Object.defineProperty(this, 'scrollTop', { configurable: true, value: top });
      queueMicrotask(() => this.dispatchEvent(new Event('scroll')));
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    viewport?.restore();
    viewport = undefined;
    window.history.replaceState(null, '', '/');
  });

  describe('a single action on the active item', () => {
    it('moves the focus to the next item', async () => {
      const { user } = await renderScreen();
      await user.keyboard('j');
      await expectFocusOnRow(2);

      await user.keyboard('a');

      await expectFocusOnRow(3);
      expect(rowOf(3)).toHaveAttribute('tabindex', '0');
      await findToast('Approved');
    });

    it('from the preview, moves the focus to the next row', async () => {
      const { user } = await renderScreen();
      await findPreview('Post 1');

      await user.click(screen.getByRole('button', { name: 'Approve' }));

      await expectFocusOnRow(2);
      await findToast('Approved');
    });

    it('on the last item, moves the focus to the item before it', async () => {
      serveQueue(3);
      const { user } = await renderScreen({ size: '3 reports' });
      await user.keyboard('jj');
      await expectFocusOnRow(3);

      await user.keyboard('a');

      await expectFocusOnRow(2);
      await findToast('Approved');
    });

    it('on the only item, moves the focus to the empty-state heading', async () => {
      serveQueue(1);
      const { user, container } = await renderScreen({ size: '1 report' });
      await user.keyboard('k');
      await expectFocusOnRow(1);

      await user.keyboard('a');

      const heading = await screen.findByRole('heading', { level: 2, name: 'Queue is clear' });
      await waitFor(() => expect(heading).toHaveFocus());
      await findToast('Approved');
      // Radix writes the announcement of the toast on the next frame: let it render before axe runs.
      await waitFor(() => expect(liveRegionsWith('Approved')).toHaveLength(1));
      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe('a bulk action', () => {
    it('moves the focus to the first remaining item after the active item', async () => {
      const { user } = await renderScreen();
      await user.keyboard('j');
      await expectFocusOnRow(2);
      await selectRows(user, [1, 2, 3]);

      await approveSelection(user);

      await expectFocusOnRow(4);
      await findToast('Approved 3 items');
    });

    it('keeps the focus on the active row when the active item was not selected', async () => {
      const { user } = await renderScreen();
      await user.keyboard('j');
      await expectFocusOnRow(2);
      await selectRows(user, [3, 4]);

      await approveSelection(user);

      await expectFocusOnRow(2);
      await findToast('Approved 2 items');
    });
  });

  describe('undo', () => {
    it('z moves the focus to the restored item', async () => {
      const { user } = await renderScreen();
      await user.keyboard('j');
      await expectFocusOnRow(2);
      await user.keyboard('a');
      await expectFocusOnRow(3);
      await findToast('Approved');

      await user.keyboard('z');

      await expectFocusOnRow(2);
      expect(rowOf(2)).toHaveAttribute('tabindex', '0');
      expect(await findPreview('Comment by user_2')).toBeInTheDocument();
    });

    it('z moves the focus to the first restored item in list order', async () => {
      // The API does not give the restored items in list order.
      server.use(
        api.mutation<UndoModerationMutation, UndoModerationMutationVariables>(
          'UndoModeration',
          ({ variables }) => {
            const payload = buildUndoPayload(String(variables.batchId));
            return HttpResponse.json({
              data: { undoModeration: { ...payload, restored: [...payload.restored].reverse() } },
            });
          },
        ),
      );
      const { user } = await renderScreen();
      await user.keyboard('j');
      await expectFocusOnRow(2);
      await selectRows(user, [1, 2, 3]);
      await approveSelection(user);
      await expectFocusOnRow(4);
      await findToast('Approved 3 items');

      await user.keyboard('z');

      await expectFocusOnRow(1);
    });

    it('z moves the focus from the bulk bar to the restored item', async () => {
      const { user } = await renderScreen();
      await user.keyboard('j');
      await expectFocusOnRow(2);
      await user.keyboard('a');
      await expectFocusOnRow(3);
      await findToast('Approved');
      await selectRows(user, [5]);
      const bulkBar = screen.getByRole('group', { name: 'Bulk actions' });
      act(() => within(bulkBar).getByRole('button', { name: 'Clear' }).focus());

      await user.keyboard('z');

      await expectFocusOnRow(2);
    });

    it('z leaves the focus where the moderator moved it before the response', async () => {
      // A resolver that returns nothing passes the request on to the default handler.
      server.use(
        api.mutation('UndoModeration', async () => {
          await delay(300);
        }),
      );
      const { user } = await renderScreen();
      await user.keyboard('j');
      await expectFocusOnRow(2);
      await user.keyboard('a');
      await expectFocusOnRow(3);
      await findToast('Approved');

      await user.keyboard('z');
      await user.keyboard('j');
      await expectFocusOnRow(4);
      await findToast('Undone');
      await settle();

      expect(rowOf(4)).toHaveFocus();
    });

    it('Undo in a toast moves the focus to the restored item', async () => {
      const { user } = await renderScreen();
      await user.keyboard('j');
      await expectFocusOnRow(2);
      await user.keyboard('a');
      await expectFocusOnRow(3);
      const toast = await findToast('Approved');
      // As after F8 and Tab. Radix moves the focus out of a toast that closes, to the list of toasts.
      act(() => within(toast).getByRole('button', { name: 'Undo' }).focus());

      await user.keyboard('{Enter}');

      await expectFocusOnRow(2);
      expect(rowOf(2)).toHaveAttribute('tabindex', '0');
      expect(await findPreview('Comment by user_2')).toBeInTheDocument();
    });
  });

  it('an undo from the empty queue focuses the row before the response', async () => {
    serveQueue(1);
    const { user } = await renderScreen({ size: '1 report' });
    await user.keyboard('k');
    await expectFocusOnRow(1);
    await user.keyboard('a');
    const heading = await screen.findByRole('heading', { level: 2, name: 'Queue is clear' });
    await waitFor(() => expect(heading).toHaveFocus());
    await findToast('Approved');
    const { release } = holdNext('UndoModeration');

    await user.keyboard('z');

    await expectFocusOnRow(1);
    release();
    await findToast('Undone');
    await settle();
    expect(rowOf(1)).toHaveFocus();
  });

  it('a failed action leaves the focus on the item that it went to', async () => {
    server.use(api.mutation('ApproveContent', () => HttpResponse.json(serverError)));
    const { user } = await renderScreen();
    await user.keyboard('j');
    await expectFocusOnRow(2);

    await user.keyboard('a');

    await expectFocusOnRow(3);
    await findToast("Couldn't approve 1 item.");
    // The item is back in the list.
    expect(rowOf(2)).toBeInTheDocument();
    await settle();
    expect(rowOf(3)).toHaveFocus();
  });

  describe('filters', () => {
    it('a filter change keeps the focus on the filter control and is announced once', async () => {
      serveQueue(120, { spamSize: 42 });
      const { user, rerender } = await renderScreen();
      act(() => screen.getByRole('button', { name: 'Reason' }).focus());
      await user.keyboard('{Enter}');
      const spam = screen.getByRole('menuitemcheckbox', { name: 'Spam' });
      expect(spam).toHaveFocus();

      await user.keyboard('{Enter}');
      rerender();

      await waitFor(() => expect(liveRegionsWith('Showing 42 reports')).toHaveLength(1));
      await settle();
      expect(liveRegionsWith('Showing 42 reports')).toHaveLength(1);
      expect(spam).toHaveFocus();
    });

    // An undo puts the item back only into the list on screen, so the cached list without filters
    // still counts one report less until its refetch returns.
    it('announces the count of the server, not of the cached list after an undo', async () => {
      serveQueue(120, { spamSize: 42 });
      const { user, rerender } = await renderScreen();
      await user.click(screen.getByRole('button', { name: 'Reason' }));
      await user.click(screen.getByRole('menuitemcheckbox', { name: 'Spam' }));
      rerender();
      await waitFor(() => expect(liveRegionsWith('Showing 42 reports')).toHaveLength(1));
      await user.keyboard('{Escape}');
      await user.keyboard('a');
      await findToast('Approved');
      await user.keyboard('z');
      await findToast('Undone');
      const { release } = holdNext('Queue');

      await user.click(screen.getByRole('button', { name: 'Clear all' }));
      rerender();

      // The cached list shows at once, but its count is not announced before the answer.
      await screen.findByText('119 reports', { selector: 'p' });
      await settle();
      expect(liveRegionsWith('Showing 119 reports')).toHaveLength(0);

      release();
      await waitFor(() => expect(liveRegionsWith('Showing 120 reports')).toHaveLength(1));
      await settle();
      expect(liveRegionsWith('Showing')).toHaveLength(1);
    });

    it('announces no count when the refresh of a cached list fails, and the count after Retry', async () => {
      serveQueue(120, { spamSize: 42 });
      const { user, rerender } = await renderScreen();
      await user.click(screen.getByRole('button', { name: 'Reason' }));
      await user.click(screen.getByRole('menuitemcheckbox', { name: 'Spam' }));
      rerender();
      await waitFor(() => expect(liveRegionsWith('Showing 42 reports')).toHaveLength(1));
      await user.keyboard('{Escape}');
      server.use(api.query('Queue', () => HttpResponse.json(serverError), { once: true }));

      await user.click(screen.getByRole('button', { name: 'Clear all' }));
      rerender();

      await screen.findByRole('heading', { name: "Couldn't load the queue" });
      await settle();
      expect(liveRegionsWith('Showing 120 reports')).toHaveLength(0);
      expect(liveRegionsWith('Showing 0 reports')).toHaveLength(0);

      await user.click(screen.getByRole('button', { name: 'Retry' }));
      await waitFor(() => expect(liveRegionsWith('Showing 120 reports')).toHaveLength(1));
    });

    it('Clear filters of the empty state moves the focus to the Reason menu', async () => {
      serveQueue(120, { spamSize: 0 });
      const { user, rerender } = await renderScreen({
        route: '/queue?reasons=SPAM',
        size: '0 reports',
      });

      await user.click(screen.getByRole('button', { name: 'Clear filters' }));
      rerender();

      await screen.findByText('120 reports');
      expect(screen.getByRole('button', { name: 'Reason' })).toHaveFocus();
    });
  });

  it('an action and its undo are announced only by their toasts', async () => {
    const { user } = await renderScreen();
    await user.keyboard('a');
    await findToast('Approved');
    await waitFor(() => expect(liveRegionsWith('Approved')).toHaveLength(1));

    await user.keyboard('z');
    await findToast('Undone');
    await waitFor(() => expect(liveRegionsWith('back in the queue')).toHaveLength(1));
    await settle();

    expect(liveRegionsWith('Approved')).toHaveLength(1);
    expect(liveRegionsWith('back in the queue')).toHaveLength(1);
  });

  it('an action and an undo leave the focus in the header', async () => {
    server.use(
      api.query('ModeratorSwitcher', () => {
        const moderator = { __typename: 'Moderator', id: 'm1', username: 'mod_aurora' };
        return HttpResponse.json({ data: { me: moderator, moderators: [moderator] } });
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(
      <AppShell>
        <QueueScreen />
      </AppShell>,
      { route: '/queue' },
    );
    await screen.findByText('120 reports');
    const shortcutsButton = screen.getByRole('button', { name: 'Keyboard shortcuts' });
    act(() => shortcutsButton.focus());

    await user.keyboard('a');
    await findToast('Approved');
    await settle();

    expect(() => rowOf(1)).toThrow();
    expect(shortcutsButton).toHaveFocus();

    await user.keyboard('z');
    await findToast('Undone');
    await settle();

    expect(rowOf(1)).toBeInTheDocument();
    expect(shortcutsButton).toHaveFocus();
  });

  describe('in the item sheet on tablet', () => {
    async function openSheet(user: ReturnType<typeof userEvent.setup>, n: number, heading: string) {
      await user.click(rowOf(n));
      const sheet = await screen.findByRole('dialog', { name: 'Report details' });
      await within(sheet).findByRole('heading', { level: 2, name: heading });
      return sheet;
    }

    it('Approve moves the focus to the heading of the next item', async () => {
      const { user } = await renderScreen({ width: TABLET_PX });
      const sheet = await openSheet(user, 3, 'Post 3');

      await user.click(within(sheet).getByRole('button', { name: 'Approve' }));

      const heading = await within(sheet).findByRole('heading', {
        level: 2,
        name: 'Comment by user_4',
      });
      await waitFor(() => expect(heading).toHaveFocus());
      await findToast('Approved');
    });

    it('j moves a focus inside the preview to the heading of the next item', async () => {
      const { user } = await renderScreen({ width: TABLET_PX });
      const sheet = await openSheet(user, 1, 'Post 1');
      act(() => within(sheet).getByRole('region', { name: 'Preview' }).focus());

      await user.keyboard('j');

      const heading = await within(sheet).findByRole('heading', {
        level: 2,
        name: 'Comment by user_2',
      });
      await waitFor(() => expect(heading).toHaveFocus());
    });

    it('z shows the restored item and moves the focus to its heading', async () => {
      const { user } = await renderScreen({ width: TABLET_PX });
      const sheet = await openSheet(user, 3, 'Post 3');
      await user.click(within(sheet).getByRole('button', { name: 'Approve' }));
      const next = await within(sheet).findByRole('heading', {
        level: 2,
        name: 'Comment by user_4',
      });
      await waitFor(() => expect(next).toHaveFocus());
      await findToast('Approved');

      await user.keyboard('z');

      const restored = await within(sheet).findByRole('heading', { level: 2, name: 'Post 3' });
      await waitFor(() => expect(restored).toHaveFocus());
      expect(window.location.search).toBe('?item=content-00003');
    });

    it('Approve on the only item closes the sheet and moves the focus to the empty-state heading', async () => {
      serveQueue(1);
      const { user, rerender } = await renderScreen({ width: TABLET_PX, size: '1 report' });
      const sheet = await openSheet(user, 1, 'Post 1');

      await user.click(within(sheet).getByRole('button', { name: 'Approve' }));
      // The close goes back in the history; then the new address renders.
      await waitFor(() => expect(window.location.search).toBe(''));
      rerender();

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      const heading = screen.getByRole('heading', { level: 2, name: 'Queue is clear' });
      await waitFor(() => expect(heading).toHaveFocus());
      await findToast('Approved');
    });
  });
});
