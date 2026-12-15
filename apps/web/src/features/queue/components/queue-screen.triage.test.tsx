import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { delay, graphql, HttpResponse } from 'msw';
import { AppShell } from '@/components/layout/app-shell';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { QueueScreen } from './queue-screen';

// Jest runs no App Router; the mock reads the address at each render (see use-url-state.test.tsx).
// AppShell also reads the path.
jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
  usePathname: () => window.location.pathname,
}));

const api = graphql.link('/api/graphql');

// The whole page goes through axe after each step.
const FLOW_TIMEOUT_MS = 30_000;
// Longer than the frames in which a second announcement would come.
const SETTLE_MS = 100;

function idOf(n: number) {
  return `content-${String(n).padStart(5, '0')}`;
}

/** Records the variables of each moderation mutation; the default handlers answer it. */
function recordMutations() {
  const approvals: Record<string, unknown>[] = [];
  const undos: Record<string, unknown>[] = [];
  // A resolver that returns nothing passes the request on.
  server.use(
    api.operation(({ operationName, variables }) => {
      if (operationName === 'ApproveContent') approvals.push(variables);
      if (operationName === 'UndoModeration') undos.push(variables);
    }),
  );
  return { approvals, undos };
}

/** Renders the queue in the console frame, which owns `?`, and waits for the first item. */
async function renderConsole() {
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
  await screen.findByRole('button', { name: 'Acting as mod_aurora' });
  await screen.findByText('120 reports');
  await findPreview('Post 1');
  return { user };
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

/** Waits until the preview shows the item whose heading is `heading`. */
async function findPreview(heading: string) {
  return screen.findByRole('heading', { level: 2, name: heading });
}

/** The toast whose title is `title`: each toast is a list item. */
async function findToast(title: string) {
  return waitFor(() => {
    const toast = screen.queryAllByRole('listitem').find((item) => within(item).queryByText(title));
    if (!toast) throw new Error(`No toast with the text "${title}".`);
    return toast;
  });
}

function bulkBar() {
  return screen.queryByRole('group', { name: 'Bulk actions' });
}

/** The texts that screen readers hear: the app's Announcer and the announcements of the toasts. */
function liveTexts() {
  return [
    ...screen.queryAllByRole('status', { hidden: true }),
    ...screen.queryAllByRole('alert', { hidden: true }),
  ]
    .map((region) => region.textContent)
    .filter((text) => text !== '');
}

/** Waits until exactly one live region says `text`. */
async function expectAnnouncedOnce(text: string) {
  const said = () => liveTexts().filter((spoken) => spoken.includes(text));
  await waitFor(() => expect(said()).toHaveLength(1));
  await act(() => delay(SETTLE_MS));
  expect(said()).toHaveLength(1);
}

async function expectNoAxeViolations() {
  // The toasts and the dialog are outside the render container. Radix clears the announcement of a
  // toast after a second, which can be while axe runs: act takes that update.
  const results = await act(async () => axe(document.body));
  expect(results).toHaveNoViolations();
}

describe('QueueScreen keyboard flow', () => {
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
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it(
    'triage by keyboard: j j a z x j x a ? Esc',
    async () => {
      const { approvals, undos } = recordMutations();
      const { user } = await renderConsole();
      // A keyboard user starts on the page, not on a control.
      expect(document.body).toHaveFocus();

      // j: the first item is active when the queue loads.
      await user.keyboard('j');
      await expectFocusOnRow(2);
      await user.keyboard('j');
      await expectFocusOnRow(3);
      await findPreview('Post 3');
      // The screen reader reads the focused row: a move is not announced.
      expect(liveTexts()).toEqual([]);
      await expectNoAxeViolations();

      // a: approves the active item.
      await user.keyboard('a');
      await expectFocusOnRow(4);
      expect(() => rowOf(3)).toThrow();
      expect(await findToast('Approved')).toHaveTextContent('Press Z to undo.');
      await expectAnnouncedOnce('Approved Press Z to undo.');
      expect(approvals).toEqual([{ input: { contentIds: [idOf(3)] } }]);
      await expectNoAxeViolations();

      // z: undoes the approval.
      await user.keyboard('z');
      await expectFocusOnRow(3);
      expect(await findToast('Undone')).toHaveTextContent('1 item is back in the queue.');
      await expectAnnouncedOnce('Undone 1 item is back in the queue.');
      expect(undos).toEqual([{ batchId: `batch:${idOf(3)}` }]);
      await expectNoAxeViolations();

      // x: selects the active item.
      await user.keyboard('x');
      expect(rowOf(3)).toHaveAttribute('aria-selected', 'true');
      expect(rowOf(3)).toHaveFocus();
      expect(bulkBar()).toHaveTextContent('1 selected');
      await expectAnnouncedOnce('1 selected');
      await expectNoAxeViolations();

      // j x: selects the next item too.
      await user.keyboard('j');
      await expectFocusOnRow(4);
      await user.keyboard('x');
      expect(rowOf(4)).toHaveAttribute('aria-selected', 'true');
      expect(rowOf(4)).toHaveFocus();
      expect(bulkBar()).toHaveTextContent('2 selected');
      await expectAnnouncedOnce('2 selected');
      await expectNoAxeViolations();

      // a: approves the selection.
      await user.keyboard('a');
      await expectFocusOnRow(5);
      expect(() => rowOf(3)).toThrow();
      expect(() => rowOf(4)).toThrow();
      expect(bulkBar()).not.toBeInTheDocument();
      expect(await findToast('Approved 2 items')).toHaveTextContent('Press Z to undo.');
      await expectAnnouncedOnce('Approved 2 items Press Z to undo.');
      expect(approvals.slice(1)).toEqual([{ input: { contentIds: [idOf(3), idOf(4)] } }]);
      await expectNoAxeViolations();

      // ?: the shortcuts dialog takes the focus.
      await user.keyboard('?');
      const dialog = screen.getByRole('dialog', { name: 'Keyboard shortcuts' });
      await waitFor(() =>
        expect(within(dialog).getByRole('switch', { name: 'Single-key shortcuts' })).toHaveFocus(),
      );
      await expectNoAxeViolations();

      // Esc: back to the row that had the focus.
      await user.keyboard('{Escape}');
      await waitFor(() => expect(dialog).not.toBeInTheDocument());
      await expectFocusOnRow(5);
      expect(rowOf(5)).toHaveAttribute('tabindex', '0');
      await expectNoAxeViolations();

      // The dialog and its Esc sent nothing.
      expect(approvals).toHaveLength(2);
      expect(undos).toHaveLength(1);
    },
    FLOW_TIMEOUT_MS,
  );

  it(
    'with single-key shortcuts off, a does nothing, and arrows, Tab and Enter approve an item',
    async () => {
      window.localStorage.setItem('modqueue:settings', JSON.stringify({ shortcutsEnabled: false }));
      const { approvals } = recordMutations();
      const { user } = await renderConsole();

      // Tab goes through the header, the navigation and the toolbar to the one tab stop of the list.
      for (let presses = 0; !rowOf(1).matches(':focus'); presses += 1) {
        if (presses === 50) throw new Error('Tab does not reach the list.');
        await user.tab();
      }

      await user.keyboard('a');
      expect(rowOf(1)).toHaveFocus();
      await expectNoAxeViolations();

      await user.keyboard('{ArrowDown}');
      await expectFocusOnRow(2);
      const heading = await findPreview('Comment by user_2');
      await user.keyboard('{Enter}');
      await waitFor(() => expect(heading).toHaveFocus());
      await expectNoAxeViolations();

      await user.tab();
      const approve = screen.getByRole('button', { name: 'Approve' });
      expect(approve).toHaveFocus();
      expect(approve).not.toHaveAttribute('aria-keyshortcuts');
      await user.keyboard('{Enter}');

      await expectFocusOnRow(3);
      expect(() => rowOf(2)).toThrow();
      // Z is off too: the toast names Ctrl + Z, which is not a single key.
      expect(await findToast('Approved')).toHaveTextContent('Press Ctrl+Z to undo.');
      await expectAnnouncedOnce('Approved Press Ctrl+Z to undo.');
      // Only this approval: the `a` before sent nothing.
      expect(approvals).toEqual([{ input: { contentIds: [idOf(2)] } }]);
      await expectNoAxeViolations();
    },
    FLOW_TIMEOUT_MS,
  );
});
