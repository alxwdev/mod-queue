import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { delay, graphql, HttpResponse } from 'msw';
import type { QueueQuery, QueueQueryVariables } from '@/gql/graphql';
import { buildQueuePage } from '@/test/fixtures/queue';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { mockViewport } from '@/test/viewport';
import { QueueScreen } from './queue-screen';

// Jest runs no App Router; the mock reads the address at each render (see use-url-state.test.tsx).
jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const api = graphql.link('/api/graphql');

const TABLET_PX = 800;
const PHONE_PX = 375;
// More than the frames that a focus move waits for its target.
const SETTLE_MS = 100;
// How long the screen waits for an idle browser where there is no requestIdleCallback.
const IDLE_FALLBACK_MS = 200;

const SPAM_TEMPLATE = 'Hi {{username}}, your content in {{community}} was removed: {{reason}}.';

type User = ReturnType<typeof userEvent.setup>;

let viewport: ReturnType<typeof mockViewport> | undefined;

/** Serves a queue of `size` items. */
function serveQueue(size: number) {
  server.use(
    api.query<QueueQuery, QueueQueryVariables>('Queue', ({ variables }) =>
      HttpResponse.json({
        data: {
          queue: buildQueuePage(variables.first, {
            after: variables.after ?? null,
            totalCount: size,
          }),
        },
      }),
    ),
  );
}

/** Records the variables of each moderation mutation; the default handlers answer it. */
function recordMutations() {
  const removals: unknown[] = [];
  const bans: unknown[] = [];
  const approvals: unknown[] = [];
  // A resolver that returns nothing passes the request on.
  server.use(
    api.operation(({ operationName, variables }) => {
      if (operationName === 'RemoveContent') removals.push(variables.input);
      if (operationName === 'BanAuthor') bans.push(variables.input);
      if (operationName === 'ApproveContent') approvals.push(variables.input);
    }),
  );
  return { removals, bans, approvals };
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
  return { user, rerender: () => view.rerender(<QueueScreen />), unmount: view.unmount };
}

function idOf(n: number) {
  return `content-${String(n).padStart(5, '0')}`;
}

/** The row of item n (`content-0000n`). While a dialog is open, Radix hides the list. */
function rowOf(n: number) {
  const id = `queue-row-${idOf(n)}`;
  const row = screen.getAllByRole('option', { hidden: true }).find((option) => option.id === id);
  if (!row) throw new Error(`Row ${n} is not rendered.`);
  return row;
}

async function expectFocusOnRow(n: number) {
  await waitFor(() => expect(rowOf(n)).toHaveFocus());
}

/** Waits until the preview shows the item whose heading is `heading`, so its actions are enabled. */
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

async function findDialog(name: string) {
  return screen.findByRole('dialog', { name });
}

/** Waits for the dialog `name` and its reasons, and chooses the first reason. */
async function chooseSpam(user: User, name: string) {
  const dialog = await findDialog(name);
  await user.click(await within(dialog).findByRole('radio', { name: 'Spam' }));
  return dialog;
}

async function expectNoDialog() {
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
}

/** Selects the rows of the items `numbers` with their checkboxes; the active item stays. */
async function selectRows(user: User, numbers: number[]) {
  for (const n of numbers) {
    await user.click(within(rowOf(n)).getByTestId('queue-row-checkbox'));
  }
}

function bulkBar() {
  return screen.getByRole('group', { name: 'Bulk actions' });
}

/** Lets the frames pass in which a focus move would happen. */
async function settle() {
  await act(() => delay(SETTLE_MS));
}

describe('QueueScreen remove and ban', () => {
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
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  // The first test of the file: Jest keeps the code of the dialog once a test has loaded it.
  describe('in advance', () => {
    /** Runs what waits for an idle browser. */
    async function idle(requestIdle: jest.SpiedFunction<typeof window.requestIdleCallback>) {
      const [callback] = requestIdle.mock.lastCall!;
      callback({ didTimeout: false, timeRemaining: () => 50 });
      // The code, the reasons and the closed dialog.
      await settle();
    }

    it('loads the code and the reasons when the browser is idle, so the dialog opens at once', async () => {
      const operations: string[] = [];
      server.use(
        api.operation(({ operationName }) => {
          operations.push(operationName);
        }),
      );
      const requestIdle = jest.spyOn(window, 'requestIdleCallback');
      await renderScreen();
      await settle();
      expect(operations).not.toContain('RemovalReasons');

      await idle(requestIdle);
      expect(operations).toContain('RemovalReasons');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      // In the same task: nothing is left to wait for, also not a Suspense boundary.
      fireEvent.keyDown(document.body, { key: 'r' });
      expect(screen.getByRole('dialog', { name: 'Remove 1 item' })).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: 'Spam' })).toBeInTheDocument();
    });

    it('loads the reasons again each time the dialog opens, and not while it is closed', async () => {
      let requestCount = 0;
      server.use(
        api.query('RemovalReasons', () => {
          requestCount += 1;
        }),
      );
      const requestIdle = jest.spyOn(window, 'requestIdleCallback');
      const { user } = await renderScreen();
      await idle(requestIdle);
      expect(requestCount).toBe(1);

      await user.keyboard('r');
      await waitFor(() => expect(requestCount).toBe(2));
      await user.keyboard('{Escape}');
      await expectNoDialog();
      await expectFocusOnRow(1);
      await settle();
      expect(requestCount).toBe(2);

      await user.keyboard('b');
      await findDialog('Ban user_1');
      await waitFor(() => expect(requestCount).toBe(3));
    });

    it('keeps the form when the reasons do not load again', async () => {
      let requestCount = 0;
      server.use(
        api.query('RemovalReasons', () => {
          requestCount += 1;
          if (requestCount === 1) return;
          return HttpResponse.json({ errors: [{ message: 'Unexpected error.' }] });
        }),
      );
      const requestIdle = jest.spyOn(window, 'requestIdleCallback');
      const { user } = await renderScreen();
      await idle(requestIdle);

      await user.keyboard('r');
      const dialog = await chooseSpam(user, 'Remove 1 item');
      await waitFor(() => expect(requestCount).toBe(2));
      await settle();

      expect(within(dialog).getByRole('radio', { name: 'Spam' })).toBeChecked();
    });

    it('keeps the dialog that opened before the browser was idle', async () => {
      const requestIdle = jest.spyOn(window, 'requestIdleCallback');
      const { user } = await renderScreen();
      await user.keyboard('r');
      await findDialog('Remove 1 item');

      await idle(requestIdle);

      expect(screen.getByRole('dialog', { name: 'Remove 1 item' })).toBeInTheDocument();
    });

    it('also in a browser without requestIdleCallback', async () => {
      const property = Object.getOwnPropertyDescriptor(window, 'requestIdleCallback')!;
      Reflect.deleteProperty(window, 'requestIdleCallback');
      try {
        await renderScreen();
        await act(() => delay(IDLE_FALLBACK_MS + SETTLE_MS));
      } finally {
        Object.defineProperty(window, 'requestIdleCallback', property);
      }

      fireEvent.keyDown(document.body, { key: 'r' });
      expect(screen.getByRole('radio', { name: 'Spam' })).toBeInTheDocument();
    });

    it('not after the screen is gone', async () => {
      const requestIdle = jest.spyOn(window, 'requestIdleCallback').mockReturnValue(42);
      const cancelIdle = jest.spyOn(window, 'cancelIdleCallback');
      const { unmount } = await renderScreen();
      expect(requestIdle).toHaveBeenCalled();

      unmount();

      expect(cancelIdle).toHaveBeenCalledWith(42);
    });
  });

  describe('opens', () => {
    it.each([
      ['r', 'Remove 1 item'],
      ['b', 'Ban user_2'],
    ])('with %s for the active item', async (key, name) => {
      const { user } = await renderScreen();
      await user.keyboard('j');
      await expectFocusOnRow(2);

      await user.keyboard(key);

      expect(await findDialog(name)).toBeInTheDocument();
    });

    it.each([
      ['r', 'Remove 3 items'],
      ['b', 'Ban 3 authors'],
    ])('with %s for a selection of 3', async (key, name) => {
      const { user } = await renderScreen();
      await selectRows(user, [2, 3, 5]);

      await user.keyboard(key);

      const dialog = await findDialog(name);
      expect(within(dialog).getByRole('button', { name })).toBeInTheDocument();
    });

    it.each([
      ['Remove…', 'Remove 1 item'],
      ['Ban…', 'Ban user_1'],
    ])(
      'with %s of the preview for its item, also while others are selected',
      async (button, name) => {
        const { user } = await renderScreen();
        await findPreview('Post 1');
        await selectRows(user, [2, 3]);

        const preview = screen
          .getAllByRole('button', { name: button })
          .find((each) => !bulkBar().contains(each));
        await user.click(preview!);

        expect(await findDialog(name)).toBeInTheDocument();
      },
    );

    it.each([
      ['Remove…', 'Remove 2 items'],
      ['Ban…', 'Ban 2 authors'],
    ])('with %s of the bulk bar for the selection', async (button, name) => {
      const { user } = await renderScreen();
      await selectRows(user, [2, 3]);

      await user.click(within(bulkBar()).getByRole('button', { name: button }));

      expect(await findDialog(name)).toBeInTheDocument();
    });

    it('not with r while the single-key shortcuts are off; the button still opens it', async () => {
      window.localStorage.setItem('modqueue:settings', JSON.stringify({ shortcutsEnabled: false }));
      const { user } = await renderScreen();
      await findPreview('Post 1');

      await user.keyboard('r');
      await settle();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Remove…' }));
      expect(await findDialog('Remove 1 item')).toBeInTheDocument();
    });

    it('not for an item that has not loaded', async () => {
      server.use(api.query('ContentPreview', () => delay('infinite')));
      const { user } = await renderScreen({ route: '/queue?item=content-09999' });

      await user.keyboard('r');
      await settle();

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('and keeps its targets: the queue keys do nothing in it', async () => {
      const mutations = recordMutations();
      const { user } = await renderScreen();
      await user.keyboard('r');
      const dialog = await findDialog('Remove 1 item');
      const spam = await within(dialog).findByRole('radio', { name: 'Spam' });
      await waitFor(() => expect(spam).toHaveFocus());

      await user.keyboard('jxabz');
      await settle();

      expect(rowOf(1)).toHaveAttribute('tabindex', '0');
      expect(screen.getAllByRole('dialog')).toHaveLength(1);
      expect(mutations.approvals).toEqual([]);
    });
  });

  describe('submit', () => {
    it('removes the item, with the message, and moves the focus to the next item', async () => {
      const { removals } = recordMutations();
      const { user } = await renderScreen();
      await user.keyboard('j');
      await expectFocusOnRow(2);
      await user.keyboard('r');
      await chooseSpam(user, 'Remove 1 item');

      await user.keyboard('{Control>}{Enter}{/Control}');

      await expectNoDialog();
      await expectFocusOnRow(3);
      expect(() => rowOf(2)).toThrow();
      expect(await findToast('Removed')).toHaveTextContent('Press Z to undo.');
      expect(removals).toEqual([
        {
          contentIds: [idOf(2)],
          removalReasonId: 'reason-spam',
          messageToUser: SPAM_TEMPLATE,
        },
      ]);

      await user.keyboard('z');

      await expectFocusOnRow(2);
    });

    it('bans the author for the chosen days without a message', async () => {
      const { bans } = recordMutations();
      const { user } = await renderScreen();
      await user.keyboard('b');
      const dialog = await chooseSpam(user, 'Ban user_1');
      await user.click(within(dialog).getByRole('radio', { name: '7 days' }));
      await user.click(within(dialog).getByRole('switch', { name: 'Send a message to the user' }));

      await user.click(within(dialog).getByRole('button', { name: 'Ban user_1' }));

      await expectNoDialog();
      await expectFocusOnRow(2);
      await findToast('Banned user_1');
      expect(bans).toEqual([
        {
          contentIds: [idOf(1)],
          removalReasonId: 'reason-spam',
          messageToUser: null,
          durationDays: 7,
        },
      ]);
    });

    it('bans the author permanently', async () => {
      const { bans } = recordMutations();
      const { user } = await renderScreen();
      await user.keyboard('b');
      const dialog = await chooseSpam(user, 'Ban user_1');
      await user.click(within(dialog).getByRole('radio', { name: 'Permanent' }));
      await user.click(
        within(dialog).getByRole('checkbox', { name: 'I understand this ban is permanent' }),
      );

      await user.keyboard('{Control>}{Enter}{/Control}');

      await findToast('Banned user_1');
      expect(bans).toEqual([
        {
          contentIds: [idOf(1)],
          removalReasonId: 'reason-spam',
          messageToUser: SPAM_TEMPLATE,
          durationDays: null,
        },
      ]);
    });

    it('removes the selection and moves the focus to the first remaining item', async () => {
      const { removals } = recordMutations();
      const { user } = await renderScreen();
      await user.keyboard('j');
      await expectFocusOnRow(2);
      await selectRows(user, [3, 1, 2]);
      await user.keyboard('r');
      await chooseSpam(user, 'Remove 3 items');

      await user.keyboard('{Control>}{Enter}{/Control}');

      await expectFocusOnRow(4);
      await findToast('Removed 3 items');
      // In list order.
      expect(removals).toMatchObject([{ contentIds: [idOf(1), idOf(2), idOf(3)] }]);
      expect(screen.queryByRole('group', { name: 'Bulk actions' })).not.toBeInTheDocument();
    });

    it('on the only item, moves the focus to the empty-state heading', async () => {
      serveQueue(1);
      const { user } = await renderScreen({ size: '1 report' });
      await user.keyboard('r');
      await chooseSpam(user, 'Remove 1 item');

      await user.keyboard('{Control>}{Enter}{/Control}');

      const heading = await screen.findByRole('heading', { level: 2, name: 'Queue is clear' });
      await waitFor(() => expect(heading).toHaveFocus());
      await findToast('Removed');
    });

    it('opens with an empty form the next time', async () => {
      const { user } = await renderScreen();
      await user.keyboard('r');
      await chooseSpam(user, 'Remove 1 item');
      await user.keyboard('{Control>}{Enter}{/Control}');
      await expectFocusOnRow(2);
      await findToast('Removed');

      await user.keyboard('b');

      const dialog = await findDialog('Ban user_2');
      expect(await within(dialog).findByRole('radio', { name: 'Spam' })).not.toBeChecked();
      expect(within(dialog).getByRole('textbox', { name: 'Message' })).toHaveValue('');
    });

    it('that the server rejects brings the item back, and the focus stays on the next item', async () => {
      server.use(
        api.mutation('RemoveContent', () =>
          HttpResponse.json({
            errors: [{ message: 'Unexpected.', extensions: { code: 'INTERNAL_SERVER_ERROR' } }],
          }),
        ),
      );
      const { user } = await renderScreen();
      await user.keyboard('r');
      await chooseSpam(user, 'Remove 1 item');

      await user.keyboard('{Control>}{Enter}{/Control}');

      await findToast("Couldn't remove 1 item.");
      expect(rowOf(1)).toBeInTheDocument();
      await expectFocusOnRow(2);
    });
  });

  describe('cancel', () => {
    it('with Esc returns the focus to the row that was active and sends nothing', async () => {
      const { removals } = recordMutations();
      const { user } = await renderScreen();
      await user.keyboard('j');
      await expectFocusOnRow(2);
      await user.keyboard('r');
      await chooseSpam(user, 'Remove 1 item');

      await user.keyboard('{Escape}');

      await expectNoDialog();
      await expectFocusOnRow(2);
      await settle();
      expect(removals).toEqual([]);
    });

    it('returns the focus to the row also when a preview button opened the dialog', async () => {
      const { user } = await renderScreen();
      await findPreview('Post 1');
      await user.click(screen.getByRole('button', { name: 'Ban…' }));
      const dialog = await findDialog('Ban user_1');

      await user.click(within(dialog).getByRole('button', { name: 'Close' }));

      await expectNoDialog();
      await expectFocusOnRow(1);
    });

    it('keeps the selection, and returns the focus from the bulk bar to the active row', async () => {
      const { user } = await renderScreen();
      await selectRows(user, [2, 3]);
      await user.click(within(bulkBar()).getByRole('button', { name: 'Remove…' }));
      await findDialog('Remove 2 items');

      await user.keyboard('{Escape}');

      await expectNoDialog();
      await expectFocusOnRow(1);
      expect(bulkBar()).toHaveTextContent('2 selected');
    });

    it('returns the focus to the button when the active item has no row (a link to it)', async () => {
      const { user } = await renderScreen({ route: '/queue?item=content-09999' });
      await findPreview('Post 9999');
      await user.click(screen.getByRole('button', { name: 'Remove…' }));
      await findDialog('Remove 1 item');

      await user.keyboard('{Escape}');

      await expectNoDialog();
      await waitFor(() => expect(screen.getByRole('button', { name: 'Remove…' })).toHaveFocus());
    });
  });

  describe('in the item sheet on tablet', () => {
    async function openSheet(user: User, n: number, heading: string) {
      await user.click(rowOf(n));
      const sheet = await findDialog('Report details');
      await within(sheet).findByRole('heading', { level: 2, name: heading });
      return sheet;
    }

    it('r opens the dialog over the sheet, and submit goes to the heading of the next item', async () => {
      const { removals } = recordMutations();
      const { user } = await renderScreen({ width: TABLET_PX });
      const sheet = await openSheet(user, 3, 'Post 3');
      await user.keyboard('r');
      await chooseSpam(user, 'Remove 1 item');

      await user.keyboard('{Control>}{Enter}{/Control}');

      const heading = await within(sheet).findByRole('heading', {
        level: 2,
        name: 'Comment by user_4',
      });
      await waitFor(() => expect(heading).toHaveFocus());
      await settle();
      expect(heading).toHaveFocus();
      expect(screen.getByRole('dialog', { name: 'Report details' })).toBeInTheDocument();
      expect(window.location.search).toBe('?item=content-00004');
      expect(removals).toMatchObject([{ contentIds: [idOf(3)] }]);
      await findToast('Removed');
    });

    it('Esc closes only the dialog and returns the focus to the button in the sheet', async () => {
      const { user } = await renderScreen({ width: TABLET_PX });
      const sheet = await openSheet(user, 3, 'Post 3');
      const remove = within(sheet).getByRole('button', { name: 'Remove…' });
      await user.click(remove);
      await findDialog('Remove 1 item');

      await user.keyboard('{Escape}');

      await waitFor(() =>
        expect(screen.queryByRole('dialog', { name: 'Remove 1 item' })).not.toBeInTheDocument(),
      );
      await waitFor(() => expect(remove).toHaveFocus());
      expect(screen.getByRole('dialog', { name: 'Report details' })).toBeInTheDocument();
      expect(window.location.search).toBe('?item=content-00003');
    });

    it('on the only item, closes the sheet too and goes to the empty-state heading', async () => {
      serveQueue(1);
      const { user, rerender } = await renderScreen({ width: TABLET_PX, size: '1 report' });
      const sheet = await openSheet(user, 1, 'Post 1');
      await user.click(within(sheet).getByRole('button', { name: 'Remove…' }));
      await chooseSpam(user, 'Remove 1 item');

      await user.keyboard('{Control>}{Enter}{/Control}');
      // The close goes back in the history; then the new address renders.
      await waitFor(() => expect(window.location.search).toBe(''));
      rerender();

      await expectNoDialog();
      const heading = screen.getByRole('heading', { level: 2, name: 'Queue is clear' });
      await waitFor(() => expect(heading).toHaveFocus());
      await findToast('Removed');
    });

    it('the dialog acts on the selection, and the sheet keeps its item', async () => {
      const { removals } = recordMutations();
      const { user } = await renderScreen({ width: TABLET_PX });
      await selectRows(user, [1, 2]);
      const sheet = await openSheet(user, 3, 'Post 3');
      await user.keyboard('r');
      await chooseSpam(user, 'Remove 2 items');

      await user.keyboard('{Control>}{Enter}{/Control}');

      await findToast('Removed 2 items');
      expect(removals).toMatchObject([{ contentIds: [idOf(1), idOf(2)] }]);
      const heading = within(sheet).getByRole('heading', { level: 2, name: 'Post 3' });
      await waitFor(() => expect(heading).toHaveFocus());
    });
  });

  it('on phone, Remove… of the sheet opens the dialog for its item', async () => {
    const { user } = await renderScreen({ width: PHONE_PX });
    await user.click(rowOf(2));
    const sheet = await findDialog('Report details');
    await within(sheet).findByRole('heading', { level: 2, name: 'Comment by user_2' });

    await user.click(within(sheet).getByRole('button', { name: 'Remove…' }));

    expect(await findDialog('Remove 1 item')).toBeInTheDocument();
  });

  it('has no axe violations with the dialog open', async () => {
    const { user } = await renderScreen();
    await findPreview('Post 1');
    await user.keyboard('b');
    await chooseSpam(user, 'Ban user_1');

    expect(await axe(document.body)).toHaveNoViolations();
  });
});
