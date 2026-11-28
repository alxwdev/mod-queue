import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { graphql, HttpResponse } from 'msw';
import type { QueueQuery, QueueQueryVariables } from '@/gql/graphql';
import { buildQueuePage } from '@/test/fixtures/queue';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import QueuePage from './page';

// Jest runs no App Router; the mock reads the address at each render (see use-url-state.test.tsx).
jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const api = graphql.link('/api/graphql');

const serverError = {
  errors: [{ message: 'Unexpected error.', extensions: { code: 'INTERNAL_SERVER_ERROR' } }],
};

// Serves `pages` in order; each one is a function of the request variables or an error body.
function serveQueue(...pages: (((variables: QueueQueryVariables) => QueueQuery) | 'error')[]) {
  let next = 0;
  server.use(
    api.query<QueueQuery, QueueQueryVariables>('Queue', ({ variables }) => {
      const page = pages[Math.min(next, pages.length - 1)]!;
      next += 1;
      return HttpResponse.json(page === 'error' ? serverError : { data: page(variables) });
    }),
  );
}

const emptyQueue = () => ({ queue: buildQueuePage(0, { totalCount: 0 }) });

async function findRows() {
  return within(await screen.findByRole('listbox', { name: 'Report queue' })).getAllByRole(
    'option',
  );
}

describe('QueuePage', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('shows the heading and the skeleton, then the queue', async () => {
    renderWithProviders(<QueuePage />, { route: '/queue' });

    expect(screen.getByRole('heading', { level: 1, name: 'Queue' })).toBeInTheDocument();
    // The announcer of the providers has status regions too.
    expect(screen.getByText('Loading the queue')).toHaveAttribute('role', 'status');

    const rows = await findRows();
    expect(rows[0]).toHaveTextContent('Post 1');
    // The default handler serves a queue of 120 items.
    expect(rows[0]).toHaveAttribute('aria-setsize', '120');
    expect(screen.queryByText('Loading the queue')).not.toBeInTheDocument();
  });

  it('makes a clicked row the active row and the tab stop', async () => {
    const user = userEvent.setup();
    renderWithProviders(<QueuePage />, { route: '/queue' });
    const rows = await findRows();

    await user.click(within(rows[2]!).getByText('Post 3'));

    expect(rows[2]).toHaveAttribute('tabindex', '0');
    expect(rows[2]).toHaveFocus();
    expect(rows[0]).toHaveAttribute('tabindex', '-1');
  });

  it('selects and deselects a row with its checkbox area', async () => {
    const user = userEvent.setup();
    renderWithProviders(<QueuePage />, { route: '/queue' });
    const rows = await findRows();

    await user.click(within(rows[1]!).getByTestId('queue-row-checkbox'));

    expect(rows[1]).toHaveAttribute('aria-selected', 'true');
    expect(rows[0]).toHaveAttribute('aria-selected', 'false');

    await user.click(within(rows[1]!).getByTestId('queue-row-checkbox'));

    expect(rows[1]).toHaveAttribute('aria-selected', 'false');
  });

  it('shows the empty state without a Clear filters button when no filter is on', async () => {
    serveQueue(emptyQueue);
    renderWithProviders(<QueuePage />, { route: '/queue' });

    const heading = await screen.findByRole('heading', { level: 2, name: 'Queue is clear' });
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(screen.getByText('No reports are waiting for review.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument();
  });

  it.each(['reasons=SPAM', 'types=POST', 'communities=budget-travel', 'age=LAST_HOUR'])(
    'offers Clear filters in the empty state with the filter %s',
    async (filter) => {
      serveQueue(emptyQueue);
      renderWithProviders(<QueuePage />, { route: `/queue?${filter}` });

      expect(await screen.findByText('No reports match the filters.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Clear filters' })).toBeInTheDocument();
    },
  );

  it('clears the filters from the empty state', async () => {
    const user = userEvent.setup();
    serveQueue(emptyQueue);
    renderWithProviders(<QueuePage />, { route: '/queue?reasons=SPAM&age=LAST_HOUR&sort=NEWEST' });

    expect(await screen.findByText('No reports match the filters.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));

    // The sort is not a filter: it stays.
    expect(window.location.search).toBe('?sort=NEWEST');
  });

  it('shows the error state, and Retry loads the queue', async () => {
    const user = userEvent.setup();
    serveQueue('error', ({ first }) => ({ queue: buildQueuePage(first, { totalCount: 120 }) }));
    renderWithProviders(<QueuePage />, { route: '/queue' });

    expect(
      await screen.findByRole('heading', { level: 2, name: "Couldn't load the queue" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect((await findRows())[0]).toHaveTextContent('Post 1');
  });

  it('shows Retry in the loader row when the next page fails, and Retry loads it', async () => {
    const user = userEvent.setup();
    // Pages of 10, so that the end of the first page renders and loads the next one.
    const pageOf10 = ({ after }: QueueQueryVariables) => ({
      queue: buildQueuePage(10, { after: after ?? null, totalCount: 120 }),
    });
    serveQueue(pageOf10, 'error', pageOf10);
    renderWithProviders(<QueuePage />, { route: '/queue' });

    // The announcer of the providers has an alert region too.
    expect(await screen.findByText("Couldn't load more reports.")).toHaveAttribute('role', 'alert');
    expect(await findRows()).toHaveLength(10);

    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Post 11')).toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    const { container } = renderWithProviders(<QueuePage />, { route: '/queue' });
    await findRows();

    expect(await axe(container)).toHaveNoViolations();
  });
});
