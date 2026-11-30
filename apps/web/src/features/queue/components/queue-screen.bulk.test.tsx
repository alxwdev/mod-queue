import { act, screen, waitFor, within } from '@testing-library/react';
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
// The pause before the count is announced.
const ANNOUNCE_DELAY_MS = 500;
// The Announcer writes the text on the next frame.
const FRAME_MS = 20;
// Longer than the pause and the frame.
const ANNOUNCE_WAIT_MS = 700;

let viewport: ReturnType<typeof mockViewport> | undefined;

/** Serves one page that holds the whole queue of `size` items. */
function serveWholeQueue(size: number) {
  server.use(
    api.query<QueueQuery, QueueQueryVariables>('Queue', () =>
      HttpResponse.json({ data: { queue: buildQueuePage(size, { totalCount: size }) } }),
    ),
  );
}

/** Records the variables of each ApproveContent mutation; the default handler answers it. */
function recordApprovals() {
  const approvals: Record<string, unknown>[] = [];
  // A resolver that returns nothing passes the request on.
  server.use(
    api.operation(({ operationName, variables }) => {
      if (operationName === 'ApproveContent') approvals.push(variables);
    }),
  );
  return approvals;
}

function idOf(n: number) {
  return `content-${String(n).padStart(5, '0')}`;
}

/** The variables of an approval of the items `numbers`. */
function approvalOf(...numbers: number[]) {
  return { input: { contentIds: numbers.map(idOf) } };
}

/** Renders the queue screen and waits for the size of the queue in the toolbar. */
async function renderScreen({
  width,
  size = '120 reports',
}: { width?: number; size?: string } = {}) {
  if (width !== undefined) viewport = mockViewport(width);
  const user = userEvent.setup();
  const view = renderWithProviders(<QueueScreen />, { route: '/queue' });
  await screen.findByText(size, { selector: 'p' });
  return { user, container: view.container };
}

/** The row of item n (`content-0000n`). While a sheet is open, Radix hides the list. */
function rowOf(n: number) {
  const id = `queue-row-${idOf(n)}`;
  const row = screen.getAllByRole('option', { hidden: true }).find((option) => option.id === id);
  if (!row) throw new Error(`Row ${n} is not rendered.`);
  return row;
}

async function expectFocusOnRow(n: number) {
  await waitFor(() => expect(rowOf(n)).toHaveFocus());
}

/** Checks which of the rendered rows are selected. */
function expectSelected(...numbers: number[]) {
  const selected = screen
    .getAllByRole('option', { hidden: true })
    .filter((row) => row.getAttribute('aria-selected') === 'true')
    .map((row) => row.id);
  expect(selected).toEqual(numbers.map((n) => `queue-row-${idOf(n)}`));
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

/** Clicks the checkboxes of the rows of the items `numbers`; the focus and the active item stay. */
async function toggleRows(user: ReturnType<typeof userEvent.setup>, ...numbers: number[]) {
  for (const n of numbers) {
    await user.click(within(rowOf(n)).getByTestId('queue-row-checkbox'));
  }
}

function bulkBar() {
  return screen.queryByRole('group', { name: 'Bulk actions' });
}

function bulkButton(name: string) {
  return within(screen.getByRole('group', { name: 'Bulk actions' })).getByRole('button', { name });
}

function selectAllCheckbox() {
  return screen.getByRole('checkbox', { name: 'Select all loaded (max 200)' });
}

/** The texts in the polite live regions: the app's Announcer and the one of Radix Toast. */
function politeTexts() {
  return screen
    .queryAllByRole('status', { hidden: true })
    .map((region) => region.textContent)
    .filter((text) => text !== '');
}

describe('QueueScreen bulk selection', () => {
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
    jest.useRealTimers();
    jest.restoreAllMocks();
    viewport?.restore();
    viewport = undefined;
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  describe('a', () => {
    it('approves the 3 items selected with x, in list order', async () => {
      const approvals = recordApprovals();
      const { user } = await renderScreen();
      await user.keyboard('jjxkxkx');
      expectSelected(1, 2, 3);

      await user.keyboard('a');

      expect(approvals).toEqual([approvalOf(1, 2, 3)]);
      expect(bulkBar()).not.toBeInTheDocument();
      await findToast('Approved 3 items');
      // The first remaining item after the active one.
      await expectFocusOnRow(4);
    });

    it('approves the selection, not the active item', async () => {
      const approvals = recordApprovals();
      const { user } = await renderScreen();
      await user.keyboard('xjxj');

      await user.keyboard('a');

      expect(approvals).toEqual([approvalOf(1, 2)]);
      await findToast('Approved 2 items');
      await expectFocusOnRow(3);
    });

    it('approves the active item again when the selection is gone', async () => {
      const approvals = recordApprovals();
      const { user } = await renderScreen();
      await user.keyboard('xjxj');

      await user.keyboard('a');
      await findToast('Approved 2 items');
      await user.keyboard('a');

      expect(approvals).toEqual([approvalOf(1, 2), approvalOf(3)]);
      await findToast('Approved');
    });

    it('approves the selection also from the open item sheet, which keeps its item', async () => {
      const approvals = recordApprovals();
      const { user } = await renderScreen({ width: TABLET_PX });
      await toggleRows(user, 2, 3);
      await user.click(rowOf(1));
      const sheet = await screen.findByRole('dialog', { name: 'Report details' });
      await within(sheet).findByRole('heading', { level: 2, name: 'Post 1' });
      const approve = within(sheet).getByRole('button', { name: 'Approve' });
      expect(approve).not.toHaveAttribute('aria-keyshortcuts');

      await user.keyboard('a');

      expect(approvals).toEqual([approvalOf(2, 3)]);
      await findToast('Approved 2 items');
      expect(within(sheet).getByRole('heading', { level: 2, name: 'Post 1' })).toBeInTheDocument();
      expect(approve).toHaveAttribute('aria-keyshortcuts', 'A');
    });

    it('approves the active item on phone, which hides a selection made before a resize', async () => {
      const approvals = recordApprovals();
      const { user } = await renderScreen({ width: TABLET_PX });
      await toggleRows(user, 2, 3);
      act(() => viewport?.resize(PHONE_PX));

      await user.keyboard('a');

      expect(approvals).toEqual([approvalOf(1)]);
      await findToast('Approved');
    });
  });

  it('names the shortcuts on the preview buttons only while no item is selected', async () => {
    const { user } = await renderScreen();
    await findPreview('Post 1');
    const approve = screen.getByRole('button', { name: 'Approve' });
    expect(approve).toHaveAttribute('aria-keyshortcuts', 'A');

    await user.keyboard('x');

    // `a` now acts on the selection.
    expect(approve).not.toHaveAttribute('aria-keyshortcuts');
    expect(bulkButton('Approve')).toHaveAttribute('aria-keyshortcuts', 'A');

    await user.keyboard('x');

    expect(approve).toHaveAttribute('aria-keyshortcuts', 'A');
  });

  describe('Esc', () => {
    it('clears the selection and keeps the focus on the row', async () => {
      const { user } = await renderScreen();
      await user.keyboard('xjxj');
      await expectFocusOnRow(3);
      expectSelected(1, 2);

      await user.keyboard('{Escape}');

      expectSelected();
      expect(bulkBar()).not.toBeInTheDocument();
      expect(rowOf(3)).toHaveFocus();
    });

    it('clears a selection made with the mouse while the focus is on body', async () => {
      const { user } = await renderScreen();
      await toggleRows(user, 1, 2);
      expect(document.body).toHaveFocus();

      await user.keyboard('{Escape}');

      expectSelected();
    });

    it('clears the selection from the select-all checkbox', async () => {
      const { user } = await renderScreen();
      await user.click(selectAllCheckbox());
      expect(rowOf(1)).toHaveAttribute('aria-selected', 'true');

      await user.keyboard('{Escape}');

      expectSelected();
      expect(selectAllCheckbox()).toHaveFocus();
    });

    it('clears the selection from the bulk bar and moves the focus to the select-all checkbox', async () => {
      const { user } = await renderScreen();
      await toggleRows(user, 1, 2);
      act(() => bulkButton('Approve').focus());

      await user.keyboard('{Escape}');

      expectSelected();
      expect(selectAllCheckbox()).toHaveFocus();
    });

    it('clears the selection while single-key shortcuts are off', async () => {
      window.localStorage.setItem('modqueue:settings', JSON.stringify({ shortcutsEnabled: false }));
      const { user } = await renderScreen();
      await user.click(rowOf(2));
      await user.keyboard(' ');
      expectSelected(2);

      await user.keyboard('{Escape}');

      expectSelected();
      expect(rowOf(2)).toHaveFocus();
    });

    it('leaves the preview first and clears the selection with the second press', async () => {
      const { user } = await renderScreen();
      const heading = await findPreview('Post 1');
      await user.click(rowOf(1));
      await user.keyboard('x{Enter}');
      await waitFor(() => expect(heading).toHaveFocus());

      await user.keyboard('{Escape}');
      await expectFocusOnRow(1);
      expectSelected(1);

      await user.keyboard('{Escape}');
      expectSelected();
    });

    it('closes the item sheet and keeps the selection', async () => {
      const { user } = await renderScreen({ width: TABLET_PX });
      await toggleRows(user, 1, 2);
      await user.click(rowOf(1));
      await screen.findByRole('dialog', { name: 'Report details' });

      await user.keyboard('{Escape}');

      await waitFor(() => expect(window.location.search).toBe(''));
      expectSelected(1, 2);
    });

    it('closes a toast that has the focus and keeps the selection', async () => {
      const { user } = await renderScreen();
      await user.keyboard('a');
      const toast = await findToast('Approved');
      await toggleRows(user, 2, 3);
      act(() => toast.focus());

      await user.keyboard('{Escape}');

      await waitFor(() => expect(toast).not.toBeInTheDocument());
      expectSelected(2, 3);
    });

    it('keeps the selection while the focus is in the filters', async () => {
      const { user } = await renderScreen();
      await user.keyboard('x');
      // jsdom applies no CSS: from md the bulk bar hides the filters.
      act(() => screen.getByRole('button', { name: 'Reason' }).focus());

      await user.keyboard('{Escape}');

      expectSelected(1);
    });
  });

  it('x that deselects the last item from the bulk bar moves the focus to the select-all checkbox', async () => {
    const { user } = await renderScreen();
    await user.keyboard('x');
    act(() => bulkButton('Approve').focus());

    await user.keyboard('x');

    expect(bulkBar()).not.toBeInTheDocument();
    expect(selectAllCheckbox()).toHaveFocus();
  });

  it('x that leaves other items selected keeps the focus in the bulk bar', async () => {
    const { user } = await renderScreen();
    await user.keyboard('x');
    await toggleRows(user, 2);
    act(() => bulkButton('Approve').focus());

    await user.keyboard('x');

    expectSelected(2);
    expect(bulkButton('Approve')).toHaveFocus();
  });

  describe('the limit of 200 items', () => {
    it('is named in the bulk bar while it is reached', async () => {
      serveWholeQueue(250);
      const { user } = await renderScreen({ size: '250 reports' });

      await user.click(selectAllCheckbox());

      expect(bulkBar()).toHaveTextContent('200 selected (max per action)');

      await toggleRows(user, 1);

      expect(bulkBar()).toHaveTextContent('199 selected');
      expect(bulkBar()).not.toHaveTextContent('max per action');
    });

    it('stops x at one more item', async () => {
      const approvals = recordApprovals();
      serveWholeQueue(250);
      const { user } = await renderScreen({ size: '250 reports' });
      await user.click(selectAllCheckbox());
      act(() => rowOf(1).focus());
      await user.keyboard('{End}');
      await expectFocusOnRow(250);

      await user.keyboard('x');

      expect(rowOf(250)).toHaveAttribute('aria-selected', 'false');
      expect(bulkBar()).toHaveTextContent('200 selected (max per action)');

      await user.keyboard('a');

      const first200 = Array.from({ length: 200 }, (_, index) => index + 1);
      expect(approvals).toEqual([approvalOf(...first200)]);
      await findToast('Approved 200 items');
    });

    it('has no axe violations when it is named', async () => {
      serveWholeQueue(250);
      const { user, container } = await renderScreen({ size: '250 reports' });
      await user.click(selectAllCheckbox());

      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe('the announcement of the count', () => {
    /** Renders a queue of `size` items, then stops the clock. */
    async function renderWithStoppedClock(size = 120) {
      serveWholeQueue(size);
      await renderScreen({ size: `${size} reports` });
      await findPreview('Post 1');
      jest.useFakeTimers();
      return { user: userEvent.setup({ delay: null }) };
    }

    function pass(ms: number) {
      act(() => jest.advanceTimersByTime(ms));
    }

    it('comes 500 ms after the last change', async () => {
      const { user } = await renderWithStoppedClock();

      await toggleRows(user, 1);
      pass(ANNOUNCE_DELAY_MS - 100);
      await toggleRows(user, 2);
      pass(ANNOUNCE_DELAY_MS - 100);
      await toggleRows(user, 3);
      pass(ANNOUNCE_DELAY_MS - 1);
      expect(politeTexts()).toEqual([]);

      pass(1 + FRAME_MS);

      expect(politeTexts()).toEqual(['3 selected']);
    });

    it('comes after x, Space and the select-all checkbox', async () => {
      const { user } = await renderWithStoppedClock(3);

      await user.keyboard('x');
      pass(ANNOUNCE_DELAY_MS + FRAME_MS);
      expect(politeTexts()).toEqual(['1 selected']);

      act(() => rowOf(1).focus());
      await user.keyboard(' ');
      pass(ANNOUNCE_DELAY_MS + FRAME_MS);
      expect(politeTexts()).toEqual(['0 selected']);

      await user.click(selectAllCheckbox());
      pass(ANNOUNCE_DELAY_MS + FRAME_MS);
      expect(politeTexts()).toEqual(['3 selected']);
    });

    it('comes after Esc and Clear', async () => {
      const { user } = await renderWithStoppedClock();
      await toggleRows(user, 1, 2);
      pass(ANNOUNCE_DELAY_MS + FRAME_MS);
      expect(politeTexts()).toEqual(['2 selected']);

      await user.keyboard('{Escape}');
      pass(ANNOUNCE_DELAY_MS + FRAME_MS);
      expect(politeTexts()).toEqual(['0 selected']);

      await toggleRows(user, 1);
      pass(ANNOUNCE_DELAY_MS + FRAME_MS);
      expect(politeTexts()).toEqual(['1 selected']);

      await user.click(bulkButton('Clear'));
      pass(ANNOUNCE_DELAY_MS + FRAME_MS);
      expect(politeTexts()).toEqual(['0 selected']);
    });

    it('does not come after Esc when nothing is selected', async () => {
      const { user } = await renderWithStoppedClock();

      await user.keyboard('{Escape}');
      pass(ANNOUNCE_DELAY_MS + FRAME_MS);

      expect(politeTexts()).toEqual([]);
    });

    it('names the limit', async () => {
      const { user } = await renderWithStoppedClock(250);

      await user.click(selectAllCheckbox());
      pass(ANNOUNCE_DELAY_MS + FRAME_MS);

      expect(politeTexts()).toEqual(['200 selected (max per action)']);
    });

    it('comes again when x cannot select one more item', async () => {
      serveWholeQueue(250);
      const { user } = await renderScreen({ size: '250 reports' });
      await user.click(selectAllCheckbox());
      act(() => rowOf(1).focus());
      await user.keyboard('{End}');
      await findPreview('Comment by user_250');
      await waitFor(() => expect(politeTexts()).toEqual(['200 selected (max per action)']));
      jest.useFakeTimers();

      await userEvent.setup({ delay: null }).keyboard('x');
      // The Announcer clears the text and writes it again on the next frame.
      pass(ANNOUNCE_DELAY_MS);
      expect(politeTexts()).toEqual([]);
      pass(FRAME_MS);

      expect(politeTexts()).toEqual(['200 selected (max per action)']);
    });
  });

  it('does not announce the count after a bulk action, whose toast says it', async () => {
    const { user } = await renderScreen();
    await user.keyboard('xjx');

    // The pending announcement of x stops too.
    await user.keyboard('a');

    await findToast('Approved 2 items');
    await act(() => delay(ANNOUNCE_WAIT_MS));
    expect(politeTexts().filter((text) => text.includes('selected'))).toEqual([]);
  });

  it('has no axe violations while items are selected', async () => {
    const { user, container } = await renderScreen();
    await user.keyboard('xjx');
    await expectFocusOnRow(2);

    expect(await axe(container)).toHaveNoViolations();
  });
});
