import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { CircleHelp } from 'lucide-react';
import { delay, graphql } from 'msw';
import { IconButton } from '@/components/ui/icon-button';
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
// Longer than the 150 ms after which the URL follows the active item.
const MIRROR_WAIT_MS = 300;

let viewport: ReturnType<typeof mockViewport> | undefined;

/** Renders the queue screen and waits for the first page of the default queue (120 items). */
async function renderScreen({ route = '/queue', width }: { route?: string; width?: number } = {}) {
  if (width !== undefined) viewport = mockViewport(width);
  const user = userEvent.setup();
  const view = renderWithProviders(<QueueScreen />, { route });
  await screen.findByText('120 reports');
  return { user, container: view.container, rerender: () => view.rerender(<QueueScreen />) };
}

/** Records the name and the variables of each GraphQL request; the default handlers answer it. */
function recordOperations() {
  const operations: { operationName: string; variables: Record<string, unknown> }[] = [];
  // A resolver that returns nothing passes the request on.
  server.use(
    api.operation(({ operationName, variables }) => {
      operations.push({ operationName, variables });
    }),
  );
  return {
    variablesOf: (operationName: string) =>
      operations
        .filter((operation) => operation.operationName === operationName)
        .map((operation) => operation.variables),
  };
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

describe('QueueScreen keyboard', () => {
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

  it('j moves the focus one row down per press', async () => {
    const { user } = await renderScreen();

    // The first item is active when the queue loads.
    await user.keyboard('jjj');

    await expectFocusOnRow(4);
    expect(rowOf(4)).toHaveAttribute('tabindex', '0');
    expect(await findPreview('Comment by user_4')).toBeInTheDocument();
  });

  it('k on the first row keeps it and brings the focus into the list', async () => {
    const { user } = await renderScreen();

    await user.keyboard('k');

    await expectFocusOnRow(1);
  });

  it('moves with the arrow keys, Home and End, and End loads the next page', async () => {
    const recorded = recordOperations();
    const { user } = await renderScreen();
    await user.click(rowOf(1));

    await user.keyboard('{ArrowDown}{ArrowDown}');
    await expectFocusOnRow(3);

    await user.keyboard('{ArrowUp}');
    await expectFocusOnRow(2);

    await user.keyboard('{End}');
    // The last loaded item.
    await expectFocusOnRow(50);
    await waitFor(() =>
      expect(recorded.variablesOf('Queue')).toContainEqual(
        expect.objectContaining({ after: 'cursor-50' }),
      ),
    );
    await screen.findByText('Post 51');

    await user.keyboard('{Home}');
    await expectFocusOnRow(1);
  });

  it('j near the end of the loaded items loads the next page', async () => {
    const recorded = recordOperations();
    const { user } = await renderScreen({ route: '/queue?item=content-00040' });
    // Only the first page.
    expect(recorded.variablesOf('Queue')).toHaveLength(1);

    await user.keyboard('j');

    await expectFocusOnRow(41);
    await waitFor(() =>
      expect(recorded.variablesOf('Queue')).toContainEqual(
        expect.objectContaining({ after: 'cursor-50' }),
      ),
    );
  });

  it('Enter moves the focus to the preview heading, and Esc returns it to the row', async () => {
    const { user } = await renderScreen();
    await user.keyboard('j');
    await expectFocusOnRow(2);
    const heading = await findPreview('Comment by user_2');

    await user.keyboard('{Enter}');
    await waitFor(() => expect(heading).toHaveFocus());

    await user.keyboard('{Escape}');
    await expectFocusOnRow(2);
  });

  it('Enter on a row that is not active opens its preview and moves the focus there', async () => {
    // The details of item 1 never arrive; the other items have the default handler.
    server.use(
      api.query('ContentPreview', ({ variables }) =>
        variables.id === 'content-00001' ? delay('infinite') : undefined,
      ),
    );
    // A link to an item that is not loaded keeps it active; the first row is the tab stop.
    const { user } = await renderScreen({ route: '/queue?item=content-09999' });
    await findPreview('Post 9999');
    act(() => rowOf(1).focus());

    await user.keyboard('{Enter}');

    // The preview of item 1 mounts after the Enter: the focus goes to its region.
    await waitFor(() => expect(screen.getByRole('region', { name: 'Preview' })).toHaveFocus());
    expect(screen.getByText('Loading the report')).toBeInTheDocument();
  });

  // The first row is the tab stop while the linked item has no row. The keys act on the active
  // item, so it must be the focused row, the one that a screen reader has read.
  it('a row that gets the focus becomes active, also when a link named an item without a row', async () => {
    const recorded = recordOperations();
    const { user } = await renderScreen({ route: '/queue?item=content-09999' });
    await findPreview('Post 9999');

    act(() => rowOf(1).focus());
    await findPreview('Post 1');
    await user.keyboard('a');

    await waitFor(() =>
      expect(recorded.variablesOf('ApproveContent')).toEqual([
        { input: { contentIds: ['content-00001'] } },
      ]),
    );
  });

  it('Esc that closes a tooltip keeps the focus in the preview', async () => {
    const user = userEvent.setup();
    // A header button: the pointer opens its tooltip while the focus is in the preview.
    renderWithProviders(
      <>
        <IconButton label="Help">
          <CircleHelp />
        </IconButton>
        <QueueScreen />
      </>,
      { route: '/queue' },
    );
    await findPreview('Post 1');
    const remove = screen.getByRole('button', { name: 'Remove…' });
    act(() => remove.focus());
    await user.hover(screen.getByRole('button', { name: 'Help' }));
    await screen.findByRole('tooltip');

    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument());
    expect(remove).toHaveFocus();

    await user.keyboard('{Escape}');
    await expectFocusOnRow(1);
  });

  it('Enter moves the focus to the preview region while the details load', async () => {
    server.use(api.query('ContentPreview', () => delay('infinite')));
    const { user } = await renderScreen();
    await user.click(rowOf(1));

    await user.keyboard('{Enter}');

    await waitFor(() => expect(screen.getByRole('region', { name: 'Preview' })).toHaveFocus());
  });

  it('Space selects and deselects the focused row', async () => {
    const { user } = await renderScreen();
    await user.click(rowOf(2));

    await user.keyboard(' ');

    expect(rowOf(2)).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('1 selected')).toBeInTheDocument();

    await user.keyboard(' ');

    expect(rowOf(2)).toHaveAttribute('aria-selected', 'false');
  });

  it('x selects and deselects the active item', async () => {
    const { user } = await renderScreen();

    await user.keyboard('x');

    expect(rowOf(1)).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('x');

    expect(rowOf(1)).toHaveAttribute('aria-selected', 'false');
  });

  it('a approves the active item, and z undoes the approval', async () => {
    const recorded = recordOperations();
    const { user } = await renderScreen();
    await user.keyboard('j');
    await expectFocusOnRow(2);

    await user.keyboard('a');

    expect(recorded.variablesOf('ApproveContent')).toEqual([
      { input: { contentIds: ['content-00002'] } },
    ]);
    expect(() => rowOf(2)).toThrow();
    // The undo stack gets the batch with the response.
    await findToast('Approved');

    await user.keyboard('z');

    await waitFor(() => expect(recorded.variablesOf('UndoModeration')).toHaveLength(1));
    await findToast('Undone');
    expect(rowOf(2)).toBeInTheDocument();
  });

  // After the toast closes, the moderator who turned the single keys off still has an undo.
  it('Ctrl + Z undoes the approval while single-key shortcuts are off', async () => {
    window.localStorage.setItem('modqueue:settings', JSON.stringify({ shortcutsEnabled: false }));
    const recorded = recordOperations();
    const { user } = await renderScreen();
    await findPreview('Post 1');
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    await findToast('Approved');

    await user.keyboard('{Control>}z{/Control}');

    await waitFor(() => expect(recorded.variablesOf('UndoModeration')).toHaveLength(1));
    await findToast('Undone');
    expect(rowOf(1)).toBeInTheDocument();
  });

  it('z with nothing to undo says so (B7)', async () => {
    const recorded = recordOperations();
    const { user } = await renderScreen();

    await user.keyboard('z');

    expect(await screen.findByText('Nothing to undo.')).toHaveAttribute('role', 'status');
    expect(recorded.variablesOf('UndoModeration')).toEqual([]);
  });

  it('with single-key shortcuts off, ignores j and x, and the listbox keys still work', async () => {
    window.localStorage.setItem('modqueue:settings', JSON.stringify({ shortcutsEnabled: false }));
    const { user } = await renderScreen();

    await user.keyboard('jx');

    expect(rowOf(1)).toHaveAttribute('tabindex', '0');
    expect(rowOf(1)).toHaveAttribute('aria-selected', 'false');

    await user.click(rowOf(1));
    await user.keyboard('{ArrowDown}');
    await expectFocusOnRow(2);
    await user.keyboard(' ');

    expect(rowOf(2)).toHaveAttribute('aria-selected', 'true');
  });

  it('?item= follows the active row on desktop, without new history entries', async () => {
    const { user } = await renderScreen();
    const historyLength = window.history.length;
    await waitFor(() => expect(window.location.search).toBe('?item=content-00001'));

    await user.keyboard('jj');

    // Not at once: holding j would write the URL for each row.
    expect(window.location.search).toBe('?item=content-00001');
    await waitFor(() => expect(window.location.search).toBe('?item=content-00003'));
    expect(window.history.length).toBe(historyLength);
  });

  it('has no axe violations with the focus on the preview heading', async () => {
    const { user, container } = await renderScreen();
    const heading = await findPreview('Post 1');
    await user.click(rowOf(1));
    await user.keyboard('{Enter}');
    await waitFor(() => expect(heading).toHaveFocus());

    expect(await axe(container)).toHaveNoViolations();
  });

  describe('on tablet', () => {
    it('Enter opens the item sheet, and the URL does not follow the active row', async () => {
      const { user } = await renderScreen({ width: TABLET_PX });
      await user.keyboard('j');
      await expectFocusOnRow(2);
      // Below desktop the URL holds only the open item.
      await act(() => delay(MIRROR_WAIT_MS));
      expect(window.location.search).toBe('');

      await user.keyboard('{Enter}');

      const sheet = await screen.findByRole('dialog', { name: 'Report details' });
      expect(window.location.search).toBe('?item=content-00002');
      expect(
        await within(sheet).findByRole('heading', { level: 2, name: 'Comment by user_2' }),
      ).toBeInTheDocument();
    });

    it('j and k in the open sheet show the next and the previous item', async () => {
      const { user, rerender } = await renderScreen({ width: TABLET_PX });
      await user.keyboard('k');
      await expectFocusOnRow(1);
      await user.keyboard('{Enter}');
      const sheet = await screen.findByRole('dialog', { name: 'Report details' });
      await within(sheet).findByRole('heading', { level: 2, name: 'Post 1' });
      const historyLength = window.history.length;

      await user.keyboard('j');

      expect(
        await within(sheet).findByRole('heading', { level: 2, name: 'Comment by user_2' }),
      ).toBeInTheDocument();
      expect(window.location.search).toBe('?item=content-00002');
      expect(window.history.length).toBe(historyLength);
      expect(within(sheet).getByRole('heading', { name: 'Comment by user_2' })).toHaveFocus();

      await user.keyboard('k');

      expect(
        await within(sheet).findByRole('heading', { level: 2, name: 'Post 1' }),
      ).toBeInTheDocument();

      await user.keyboard('j');
      await within(sheet).findByRole('heading', { level: 2, name: 'Comment by user_2' });
      await user.keyboard('{Escape}');
      // The close goes back in the history; then the new address renders.
      await waitFor(() => expect(window.location.search).toBe(''));
      rerender();

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      await expectFocusOnRow(2);
    });
  });

  describe('on phone, which has no selection', () => {
    it('x and Space select nothing', async () => {
      const { user } = await renderScreen({ width: PHONE_PX });
      await user.keyboard('j');
      await expectFocusOnRow(2);

      await user.keyboard('x');

      expect(rowOf(2)).toHaveAttribute('aria-selected', 'false');

      await user.keyboard(' ');

      expect(rowOf(2)).toHaveAttribute('aria-selected', 'false');
    });
  });
});
