import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { delay, graphql, HttpResponse } from 'msw';
import type {
  QueueMetaQuery,
  QueueMetaQueryVariables,
  QueueQuery,
  QueueQueryVariables,
} from '@/gql/graphql';
import { buildQueuePage } from '@/test/fixtures/queue';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { QueueScreen } from './queue-screen';

// Jest runs no App Router; the mock reads the address at each render, so a test calls rerender()
// after a URL change (see use-url-state.test.tsx).
jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const api = graphql.link('/api/graphql');

/** Serves a queue of 120 items, or of 42 with the Spam filter, and records each request. */
function recordQueueRequests() {
  const requests: QueueQueryVariables[] = [];
  server.use(
    api.query<QueueQuery, QueueQueryVariables>('Queue', ({ variables }) => {
      requests.push(variables);
      const totalCount = variables.filter.reasons?.includes('SPAM') ? 42 : 120;
      return HttpResponse.json({
        data: {
          queue: buildQueuePage(variables.first, { after: variables.after ?? null, totalCount }),
        },
      });
    }),
  );
  return requests;
}

async function renderScreen(route = '/queue') {
  const user = userEvent.setup();
  const view = renderWithProviders(<QueueScreen />, { route });
  await screen.findByRole('listbox', { name: 'Report queue' });
  return { user, container: view.container, rerender: () => view.rerender(<QueueScreen />) };
}

/**
 * The filters and the sort in the URL. The active item (`item`) is left out: on desktop the URL
 * follows the active row (task 8.1).
 */
function filterSearch() {
  const params = new URLSearchParams(window.location.search);
  params.delete('item');
  const search = params.toString().replaceAll('%2C', ',');
  return search === '' ? '' : `?${search}`;
}

function rowsOf() {
  return within(screen.getByRole('listbox', { name: 'Report queue' })).getAllByRole('option');
}

function chipList() {
  return within(screen.getByRole('list', { name: 'Active filters' }));
}

describe('QueueToolbar', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('shows the size of the queue and no chips without filters', async () => {
    recordQueueRequests();
    await renderScreen();

    expect(screen.getByText('120 reports')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Active filters' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear all' })).not.toBeInTheDocument();
  });

  it('filters by the reasons picked in the Reason menu, which stays open', async () => {
    const requests = recordQueueRequests();
    const { user, rerender } = await renderScreen();
    const historyLength = window.history.length;

    await user.click(screen.getByRole('button', { name: 'Reason' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Spam' }));
    rerender();

    expect(filterSearch()).toBe('?reasons=SPAM');
    // Each change is a history entry, so Back takes it back.
    expect(window.history.length).toBe(historyLength + 1);
    expect(screen.getByRole('menuitemcheckbox', { name: 'Spam' })).toBeChecked();
    await waitFor(() => expect(requests.at(-1)).toMatchObject({ filter: { reasons: ['SPAM'] } }));

    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Off-topic' }));
    rerender();

    expect(filterSearch()).toBe('?reasons=OFF_TOPIC,SPAM');
    await waitFor(() =>
      expect(requests.at(-1)).toMatchObject({ filter: { reasons: ['OFF_TOPIC', 'SPAM'] } }),
    );
  });

  it.each([
    {
      menu: 'Type',
      role: 'menuitemcheckbox',
      item: 'Post',
      search: '?types=POST',
      variables: { filter: { types: ['POST'] } },
    },
    {
      menu: 'Community',
      role: 'menuitemcheckbox',
      item: 'Budget Travel',
      search: '?communities=budget-travel',
      variables: { filter: { communitySlugs: ['budget-travel'] } },
    },
    {
      menu: 'Age',
      role: 'menuitemradio',
      item: 'Last hour',
      search: '?age=LAST_HOUR',
      variables: { filter: { age: 'LAST_HOUR' } },
    },
    {
      menu: 'Sort: Oldest first',
      role: 'menuitemradio',
      item: 'Newest first',
      search: '?sort=NEWEST',
      variables: { sort: 'NEWEST' },
    },
  ])('sets $search from the $menu menu', async ({ menu, role, item, search, variables }) => {
    const requests = recordQueueRequests();
    const { user, rerender } = await renderScreen();

    await user.click(screen.getByRole('button', { name: menu }));
    // The communities arrive with their own query.
    await user.click(await screen.findByRole(role, { name: item }));
    rerender();

    expect(filterSearch()).toBe(search);
    await waitFor(() => expect(requests.at(-1)).toMatchObject(variables));
  });

  it('removes the age filter with Any age', async () => {
    recordQueueRequests();
    const { user, rerender } = await renderScreen('/queue?age=LAST_HOUR');

    await user.click(screen.getByRole('button', { name: 'Age' }));
    expect(screen.getByRole('menuitemradio', { name: 'Last hour' })).toBeChecked();
    await user.click(screen.getByRole('menuitemradio', { name: 'Any age' }));
    rerender();

    expect(filterSearch()).toBe('');
    // The count comes back with the new results.
    expect(await screen.findByText('120 reports')).toBeInTheDocument();
  });

  it('tells when the communities cannot load', async () => {
    recordQueueRequests();
    server.use(
      api.query<QueueMetaQuery, QueueMetaQueryVariables>('QueueMeta', () =>
        HttpResponse.json({
          errors: [{ message: 'Unexpected error.', extensions: { code: 'INTERNAL_SERVER_ERROR' } }],
        }),
      ),
    );
    const { user } = await renderScreen();

    await user.click(screen.getByRole('button', { name: 'Community' }));

    expect(
      await screen.findByText("Couldn't load the communities. Reload the page."),
    ).toBeInTheDocument();
  });

  it('shows a chip for each filter, and a chip removes its filter', async () => {
    const requests = recordQueueRequests();
    const { user, rerender } = await renderScreen(
      '/queue?reasons=SPAM&types=POST&communities=budget-travel&age=LAST_HOUR',
    );

    expect(
      await chipList().findByRole('button', { name: 'Remove filter: Budget Travel' }),
    ).toBeInTheDocument();
    expect(chipList().getByRole('button', { name: 'Remove filter: Spam' })).toBeInTheDocument();
    expect(
      chipList().getByRole('button', { name: 'Remove filter: Last hour' }),
    ).toBeInTheDocument();

    await user.click(chipList().getByRole('button', { name: 'Remove filter: Post' }));
    rerender();

    expect(filterSearch()).toBe('?reasons=SPAM&communities=budget-travel&age=LAST_HOUR');
    expect(
      chipList().queryByRole('button', { name: 'Remove filter: Post' }),
    ).not.toBeInTheDocument();
    // The focus moves to the next chip, so the keyboard keeps its place.
    expect(chipList().getByRole('button', { name: 'Remove filter: Budget Travel' })).toHaveFocus();
    await waitFor(() => expect(requests.at(-1)).toMatchObject({ filter: { types: [] } }));
  });

  it('shows the slug of a community that the communities query does not know', async () => {
    recordQueueRequests();
    await renderScreen('/queue?communities=old-slug');

    expect(chipList().getByRole('button', { name: 'Remove filter: old-slug' })).toBeInTheDocument();
  });

  it('moves the focus to the previous chip when the last chip is removed', async () => {
    recordQueueRequests();
    const { user, rerender } = await renderScreen('/queue?reasons=SPAM&types=POST');

    await user.click(chipList().getByRole('button', { name: 'Remove filter: Post' }));
    rerender();
    await screen.findByText('42 reports');

    expect(chipList().getByRole('button', { name: 'Remove filter: Spam' })).toHaveFocus();
  });

  it('moves the focus to the Reason menu when the only chip is removed', async () => {
    recordQueueRequests();
    const { user, rerender } = await renderScreen('/queue?types=POST');

    await user.click(chipList().getByRole('button', { name: 'Remove filter: Post' }));
    rerender();
    await screen.findByText('120 reports');

    expect(filterSearch()).toBe('');
    expect(screen.getByRole('button', { name: 'Reason' })).toHaveFocus();
  });

  it('removes every filter with Clear all, keeps the sort and moves the focus', async () => {
    recordQueueRequests();
    const { user, rerender } = await renderScreen(
      '/queue?reasons=SPAM&types=POST&communities=budget-travel&age=LAST_HOUR&sort=NEWEST',
    );

    await user.click(screen.getByRole('button', { name: 'Clear all' }));
    rerender();
    await screen.findByText('120 reports');

    // The sort is not a filter.
    expect(filterSearch()).toBe('?sort=NEWEST');
    expect(screen.queryByRole('list', { name: 'Active filters' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reason' })).toHaveFocus();
  });

  it('announces the results of a filter change, makes the first item active and keeps the focus', async () => {
    recordQueueRequests();
    const { user, rerender } = await renderScreen();
    await user.click(within(rowsOf()[2]!).getByText('Post 3'));
    // No announcement for the first load.
    await act(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    expect(screen.queryByText(/^Showing/)).not.toBeInTheDocument();

    screen.getByRole('button', { name: 'Reason' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('menuitemcheckbox', { name: 'Spam' })).toHaveFocus();
    await user.keyboard('{Enter}');
    rerender();

    // The announcer has several status regions: find the message, then check its role.
    expect(await screen.findByText('Showing 42 reports')).toHaveAttribute('role', 'status');
    expect(screen.getByText('42 reports')).toBeInTheDocument();
    const rows = rowsOf();
    expect(rows[0]).toHaveClass('bg-row-active');
    expect(rows[0]).toHaveAttribute('tabindex', '0');
    // Item 3 is in the new results too, but it is no longer the active item.
    expect(rows[2]).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('menuitemcheckbox', { name: 'Spam' })).toHaveFocus();
  });

  // The item of the view before stays in its own history entry for Back.
  it('leaves the active item out of the URL of a filter change', async () => {
    recordQueueRequests();
    const { user } = await renderScreen();
    await user.click(rowsOf()[2]!);
    await waitFor(() => expect(window.location.search).toBe('?item=content-00003'));

    await user.click(screen.getByRole('button', { name: 'Reason' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Spam' }));

    expect(window.location.search).toBe('?reasons=SPAM');
  });

  // Next.js renders a new URL a moment after pushState. The delayed URL update of the item before
  // can come in between: it must not add that item to the URL of the new view.
  it('keeps the item before out of a filter change made before its URL update', async () => {
    recordQueueRequests();
    const { rerender } = await renderScreen();
    jest.useFakeTimers();
    try {
      const user = userEvent.setup({ delay: null });
      await user.click(rowsOf()[2]!);
      await user.click(screen.getByRole('button', { name: 'Reason' }));
      await user.click(screen.getByRole('menuitemcheckbox', { name: 'Spam' }));
      act(() => jest.advanceTimersByTime(300));

      expect(window.location.search).toBe('?reasons=SPAM');
    } finally {
      jest.useRealTimers();
    }
    rerender();
    await screen.findByText('42 reports');
    expect(rowsOf()[0]).toHaveClass('bg-row-active');
  });

  // Back and Forward change the URL without a click; the view follows it, as it follows a link.
  it('Back makes the item of the earlier URL active again', async () => {
    recordQueueRequests();
    const { user, rerender } = await renderScreen();
    await user.click(rowsOf()[5]!);
    await waitFor(() => expect(window.location.search).toBe('?item=content-00006'));
    await user.click(screen.getByRole('button', { name: 'Reason' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Spam' }));
    rerender();
    await screen.findByText('42 reports');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(window.location.search).toBe('?reasons=SPAM&item=content-00001'));

    // What Back does: the browser restores the URL of the entry before, and Next.js renders it.
    window.history.replaceState(null, '', '/queue?item=content-00006');
    rerender();

    await screen.findByText('120 reports');
    expect(rowsOf()[5]).toHaveClass('bg-row-active');
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
    expect(window.location.search).toBe('?item=content-00006');
  });

  it('keeps the item of the URL while the results of Back load', async () => {
    recordQueueRequests();
    const { rerender } = await renderScreen('/queue?reasons=SPAM');
    await waitFor(() => expect(window.location.search).toBe('?reasons=SPAM&item=content-00001'));
    // The unfiltered queue is not in the cache yet: it takes longer than the URL update of 150 ms.
    server.use(
      api.query<QueueQuery, QueueQueryVariables>('Queue', async ({ variables }) => {
        if (variables.filter.reasons === undefined) await delay(400);
      }),
    );

    window.history.replaceState(null, '', '/queue?item=content-00006');
    rerender();

    await screen.findByText('120 reports', {}, { timeout: 2000 });
    expect(rowsOf()[5]).toHaveClass('bg-row-active');
  });

  it('announces nothing when the results of a filter change fail to load', async () => {
    recordQueueRequests();
    const { user, rerender } = await renderScreen();
    server.use(
      api.query<QueueQuery, QueueQueryVariables>('Queue', () =>
        HttpResponse.json({
          errors: [{ message: 'Unexpected error.', extensions: { code: 'INTERNAL_SERVER_ERROR' } }],
        }),
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Reason' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Spam' }));
    rerender();

    expect(
      await screen.findByRole('heading', { level: 2, name: "Couldn't load the queue" }),
    ).toBeInTheDocument();
    await act(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    expect(screen.queryByText(/^Showing/)).not.toBeInTheDocument();
  });

  describe('with a list that scrolls', () => {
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

    afterEach(() => jest.restoreAllMocks());

    it('scrolls the list to the top when the results of a filter change are in the cache', async () => {
      recordQueueRequests();
      const { user, rerender } = await renderScreen();
      await user.click(screen.getByRole('button', { name: 'Reason' }));
      await user.click(screen.getByRole('menuitemcheckbox', { name: 'Spam' }));
      rerender();
      await screen.findByText('42 reports');
      // The scroll container of the listbox (see QueueList) has no role, name or text that a
      // Testing Library query could find.
      const listbox = screen.getByRole('listbox', { name: 'Report queue' });
      // eslint-disable-next-line testing-library/no-node-access
      const scroller = listbox.parentElement!.parentElement!;
      await act(async () => {
        scroller.scrollTo({ top: 1000 });
        // The scroll event comes after scrollTo returns.
        await Promise.resolve();
      });
      expect(scroller.scrollTop).toBe(1000);

      // The unfiltered queue is in the cache: the list stays and only its items change.
      await user.click(screen.getByRole('menuitemcheckbox', { name: 'Spam' }));
      rerender();

      await screen.findByText('120 reports');
      await waitFor(() => expect(scroller.scrollTop).toBe(0));
    });
  });

  describe('Filters sheet (below md)', () => {
    it('applies the choices on Apply', async () => {
      const requests = recordQueueRequests();
      const { user, rerender } = await renderScreen();

      await user.click(screen.getByRole('button', { name: 'Filters' }));
      const sheet = within(screen.getByRole('dialog', { name: 'Filters' }));
      await user.click(sheet.getByRole('checkbox', { name: 'Spam' }));
      await user.click(await sheet.findByRole('checkbox', { name: 'Budget Travel' }));
      await user.click(sheet.getByRole('radio', { name: 'Newest first' }));
      // Nothing changes before Apply.
      expect(filterSearch()).toBe('');

      await user.click(sheet.getByRole('button', { name: 'Apply' }));
      rerender();

      expect(filterSearch()).toBe('?reasons=SPAM&communities=budget-travel&sort=NEWEST');
      expect(screen.queryByRole('dialog', { name: 'Filters' })).not.toBeInTheDocument();
      await waitFor(() => expect(screen.getByRole('button', { name: 'Filters' })).toHaveFocus());
      await waitFor(() =>
        expect(requests.at(-1)).toMatchObject({
          filter: { reasons: ['SPAM'], communitySlugs: ['budget-travel'] },
          sort: 'NEWEST',
        }),
      );
    });

    it('opens with the current filters and drops the choices that were not applied', async () => {
      recordQueueRequests();
      const { user } = await renderScreen('/queue?types=POST&age=LAST_HOUR');

      await user.click(screen.getByRole('button', { name: 'Filters' }));
      let sheet = within(screen.getByRole('dialog', { name: 'Filters' }));
      expect(sheet.getByRole('checkbox', { name: 'Post' })).toBeChecked();
      expect(sheet.getByRole('radio', { name: 'Last hour' })).toBeChecked();
      await user.click(sheet.getByRole('checkbox', { name: 'Spam' }));
      await user.keyboard('{Escape}');

      expect(filterSearch()).toBe('?types=POST&age=LAST_HOUR');
      await user.click(screen.getByRole('button', { name: 'Filters' }));
      sheet = within(screen.getByRole('dialog', { name: 'Filters' }));
      expect(sheet.getByRole('checkbox', { name: 'Spam' })).not.toBeChecked();
    });
  });

  it('has no axe violations with chips and with the Reason menu open', async () => {
    recordQueueRequests();
    const { user, container } = await renderScreen('/queue?reasons=SPAM&communities=budget-travel');
    await chipList().findByRole('button', { name: 'Remove filter: Budget Travel' });

    expect(await axe(container)).toHaveNoViolations();

    await user.click(screen.getByRole('button', { name: 'Reason' }));

    expect(await axe(document.body)).toHaveNoViolations();
  });

  it('has no axe violations with the Filters sheet open', async () => {
    recordQueueRequests();
    const { user } = await renderScreen();

    await user.click(screen.getByRole('button', { name: 'Filters' }));
    await screen.findByRole('checkbox', { name: 'Budget Travel' });

    expect(await axe(document.body)).toHaveNoViolations();
  });
});
