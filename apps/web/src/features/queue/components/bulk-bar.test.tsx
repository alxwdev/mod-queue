import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { graphql, HttpResponse } from 'msw';
import type { QueueQuery, QueueQueryVariables } from '@/gql/graphql';
import { buildQueuePage } from '@/test/fixtures/queue';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { QueueScreen } from './queue-screen';

// Jest runs no App Router; the mock reads the address at each render (see use-url-state.test.tsx).
jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const api = graphql.link('/api/graphql');

/** Serves one page that holds the whole queue of `size` items. */
function serveWholeQueue(size: number) {
  server.use(
    api.query<QueueQuery, QueueQueryVariables>('Queue', () =>
      HttpResponse.json({ data: { queue: buildQueuePage(size, { totalCount: size }) } }),
    ),
  );
}

/** Renders the queue screen and waits for the size of the queue, which shows with the first page. */
async function renderScreen(size = '120 reports') {
  const user = userEvent.setup();
  const view = renderWithProviders(<QueueScreen />, { route: '/queue' });
  await screen.findByText(size);
  return { user, container: view.container };
}

function rowsOf() {
  return within(screen.getByRole('listbox', { name: 'Report queue' })).getAllByRole('option');
}

function selectAllCheckbox() {
  return screen.getByRole('checkbox', { name: 'Select all loaded (max 200)' });
}

function bulkBar() {
  return screen.queryByRole('group', { name: 'Bulk actions' });
}

async function toggleRows(user: ReturnType<typeof userEvent.setup>, ...numbers: number[]) {
  for (const n of numbers) {
    await user.click(within(rowsOf()[n - 1]!).getByTestId('queue-row-checkbox'));
  }
}

describe('BulkBar', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('shows how many items are selected, only while some are', async () => {
    const { user } = await renderScreen();
    expect(bulkBar()).not.toBeInTheDocument();

    await toggleRows(user, 1);

    expect(bulkBar()).toHaveTextContent('1 selected');

    await toggleRows(user, 3);

    expect(bulkBar()).toHaveTextContent('2 selected');
    expect(within(bulkBar()!).getByRole('button', { name: 'Approve' })).toBeInTheDocument();

    await toggleRows(user, 1, 3);

    expect(bulkBar()).not.toBeInTheDocument();
  });

  it('shows a partial selection on the select-all checkbox', async () => {
    const { user } = await renderScreen();
    expect(selectAllCheckbox()).not.toBeChecked();
    expect(selectAllCheckbox()).not.toBePartiallyChecked();

    await toggleRows(user, 2);

    expect(selectAllCheckbox()).toBePartiallyChecked();
  });

  it('selects at most 200 loaded items, and a second click clears them', async () => {
    serveWholeQueue(250);
    const { user } = await renderScreen('250 reports');

    await user.click(selectAllCheckbox());

    expect(bulkBar()).toHaveTextContent('200 selected');
    expect(selectAllCheckbox()).toBeChecked();
    expect(rowsOf()[0]).toHaveAttribute('aria-selected', 'true');

    await user.click(selectAllCheckbox());

    expect(bulkBar()).not.toBeInTheDocument();
    expect(selectAllCheckbox()).not.toBeChecked();
    expect(rowsOf()[0]).toHaveAttribute('aria-selected', 'false');
  });

  it('selects all of a smaller queue', async () => {
    serveWholeQueue(3);
    const { user } = await renderScreen('3 reports');

    await user.click(selectAllCheckbox());

    expect(bulkBar()).toHaveTextContent('3 selected');
    expect(selectAllCheckbox()).toBeChecked();
  });

  it('clears the selection with Clear and leaves the focus on the select-all checkbox', async () => {
    const { user } = await renderScreen();
    await toggleRows(user, 1, 2);

    await user.click(within(bulkBar()!).getByRole('button', { name: 'Clear' }));

    expect(bulkBar()).not.toBeInTheDocument();
    expect(rowsOf()[0]).toHaveAttribute('aria-selected', 'false');
    expect(rowsOf()[1]).toHaveAttribute('aria-selected', 'false');
    expect(selectAllCheckbox()).toHaveFocus();
  });

  it('turns the select-all checkbox off while the queue is empty', async () => {
    serveWholeQueue(0);
    await renderScreen('0 reports');

    expect(screen.getByRole('heading', { level: 2, name: 'Queue is clear' })).toBeInTheDocument();
    expect(selectAllCheckbox()).toBeDisabled();
  });

  it('has no axe violations', async () => {
    const { user, container } = await renderScreen();
    await toggleRows(user, 1, 2);

    expect(await axe(container)).toHaveNoViolations();
  });
});
