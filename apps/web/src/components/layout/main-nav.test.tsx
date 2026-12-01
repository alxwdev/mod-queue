import { useApolloClient, useQuery } from '@apollo/client/react';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { delay, graphql, HttpResponse } from 'msw';
import { QueueScreen } from '@/features/queue/components/queue-screen';
import { QUEUE_HEALTH_QUERY } from '@/features/queue-health/queue-health.graphql';
import type { QueuePendingCountQuery } from '@/gql/graphql';
import { formatNumber } from '@/lib/format/number';
import { buildQueuePendingCount } from '@/test/fixtures/queue-health';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { MainNav } from './main-nav';

// Jest runs no App Router; the mock reads the address at each render (see use-url-state.test.tsx).
jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
  usePathname: () => window.location.pathname,
}));

const api = graphql.link('/api/graphql');

const serverError = {
  errors: [{ message: 'Unexpected error.', extensions: { code: 'INTERNAL_SERVER_ERROR' } }],
};

/** Serves the count of pending reports; `set` changes it for the next requests. */
function servePendingCount(initialCount: number) {
  let count = initialCount;
  server.use(
    api.query<QueuePendingCountQuery>('QueuePendingCount', () =>
      HttpResponse.json({ data: { queueHealth: buildQueuePendingCount(count) } }),
    ),
  );
  return {
    set(nextCount: number) {
      count = nextCount;
    },
  };
}

/** Holds the `QueuePendingCount` requests until `release()`; the handlers before it then answer. */
function holdPendingCount() {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(api.query<QueuePendingCountQuery>('QueuePendingCount', () => held));
  return { release };
}

/** Records the name of each operation; the handlers before it then answer. */
function recordOperations() {
  const names: string[] = [];
  // A resolver that returns nothing passes the request on.
  server.use(
    api.operation(({ operationName }) => {
      names.push(operationName);
    }),
  );
  return { countOf: (name: string) => names.filter((operation) => operation === name).length };
}

function renderNav() {
  return renderWithProviders(<MainNav variant="shell" />, { route: '/health' });
}

/** Renders the navigation next to the queue screen and waits for the queue and the badge. */
async function renderNavWithQueue() {
  const user = userEvent.setup();
  renderWithProviders(
    <>
      <MainNav variant="shell" />
      <QueueScreen />
    </>,
    { route: '/queue' },
  );
  await screen.findByText('120 reports');
  await findQueueLink('Queue, 10,512 pending');
  return { user };
}

function nav() {
  return screen.getByRole('navigation', { name: 'Main' });
}

/** The link to the queue; its name has the count when the badge shows one. */
function queueLink() {
  const link = within(nav())
    .getAllByRole('link')
    .find((candidate) => candidate.getAttribute('href') === '/queue');
  if (!link) throw new Error('The navigation has no link to the queue.');
  return link;
}

function findQueueLink(name: string) {
  return within(nav()).findByRole('link', { name });
}

function badgeSlot() {
  return within(queueLink()).getByTestId('pending-count');
}

describe('MainNav: the pending-count badge', () => {
  it.each(['shell', 'sheet'] as const)(
    'shows the count on the Queue link (%s)',
    async (variant) => {
      renderWithProviders(<MainNav variant={variant} />, { route: '/health' });

      expect(await within(queueLink()).findByText('10,512')).toBeVisible();
    },
  );

  it('names the link "Queue, 10,512 pending" and leaves the other names alone', async () => {
    renderNav();

    await findQueueLink('Queue, 10,512 pending');

    for (const name of ['Mod log', 'Queue health', 'Removal reasons']) {
      expect(within(nav()).getByRole('link', { name })).toBeInTheDocument();
    }
  });

  it('shows an empty queue as 0', async () => {
    servePendingCount(0);
    renderNav();

    await findQueueLink('Queue, 0 pending');

    expect(badgeSlot()).toHaveTextContent('0');
  });

  it('shows no badge while the count loads, in a slot of the same width', async () => {
    const { release } = holdPendingCount();
    renderNav();

    expect(queueLink()).toHaveAccessibleName('Queue');
    const slot = badgeSlot();
    expect(slot).toBeEmptyDOMElement();
    const classNameWhileLoading = slot.className;
    // jsdom has no layout: the browser check of the task measures the link.
    expect(slot).toHaveClass('w-17');

    release();
    await findQueueLink('Queue, 10,512 pending');
    expect(badgeSlot()).toBe(slot);
    expect(slot).toHaveAttribute('class', classNameWhileLoading);
  });

  it('shows the new count after an approve', async () => {
    const pending = servePendingCount(10_512);
    const { user } = await renderNavWithQueue();

    pending.set(10_511);
    await user.keyboard('a');

    expect(await findQueueLink('Queue, 10,511 pending')).toBeInTheDocument();
    expect(badgeSlot()).toHaveTextContent('10,511');
  });

  it('shows the new count after an undo', async () => {
    const pending = servePendingCount(10_512);
    const { user } = await renderNavWithQueue();
    pending.set(10_511);
    await user.keyboard('a');
    await findQueueLink('Queue, 10,511 pending');

    pending.set(10_512);
    await user.keyboard('z');

    expect(await findQueueLink('Queue, 10,512 pending')).toBeInTheDocument();
  });

  it('keeps the old count until the new one is there', async () => {
    const { user } = await renderNavWithQueue();
    servePendingCount(10_511);
    const { release } = holdPendingCount();

    await user.keyboard('a');
    // The toast comes with the response that drops the cached count.
    await screen.findByRole('button', { name: 'Undo' });
    expect(queueLink()).toHaveAccessibleName('Queue, 10,512 pending');

    release();
    expect(await findQueueLink('Queue, 10,511 pending')).toBeInTheDocument();
  });

  it('shows no badge when the new count does not load', async () => {
    const { user } = await renderNavWithQueue();
    server.use(api.query('QueuePendingCount', () => HttpResponse.json(serverError)));

    await user.keyboard('a');

    await waitFor(() => expect(queueLink()).toHaveAccessibleName('Queue'));
    expect(badgeSlot()).toBeEmptyDOMElement();
  });

  it('shows the count again after the next action', async () => {
    const { user } = await renderNavWithQueue();
    server.use(api.query('QueuePendingCount', () => HttpResponse.json(serverError)));
    await user.keyboard('a');
    await waitFor(() => expect(queueLink()).toHaveAccessibleName('Queue'));

    servePendingCount(10_510);
    await user.keyboard('a');

    expect(await findQueueLink('Queue, 10,510 pending')).toBeInTheDocument();
  });

  it.each([
    ['an approve', 'a', 10_510],
    ['an undo', 'z', 10_512],
  ])(
    'shows the count after %s that ends while the count of the last action loads',
    async (_name, key, count) => {
      const { user } = await renderNavWithQueue();
      // The server read this count before the second action.
      servePendingCount(10_511);
      const first = holdPendingCount();
      const operations = recordOperations();
      await user.keyboard('a');
      await waitFor(() => expect(operations.countOf('QueuePendingCount')).toBe(1));

      servePendingCount(count);
      await user.keyboard(key);
      expect(await findQueueLink(`Queue, ${formatNumber(count)} pending`)).toBeInTheDocument();

      // The older answer comes last.
      first.release();
      await act(() => delay(100));
      expect(queueLink()).toHaveAccessibleName(`Queue, ${formatNumber(count)} pending`);
    },
  );

  it('keeps the old count while a switch of the moderator loads the new one', async () => {
    function ResetButton() {
      const client = useApolloClient();
      return <button onClick={() => void client.resetStore()}>Reset</button>;
    }
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <MainNav variant="shell" />
        <ResetButton />
      </>,
      { route: '/health' },
    );
    await findQueueLink('Queue, 10,512 pending');
    servePendingCount(10_400);
    const { release } = holdPendingCount();

    await user.click(screen.getByRole('button', { name: 'Reset' }));
    expect(queueLink()).toHaveAccessibleName('Queue, 10,512 pending');

    release();
    expect(await findQueueLink('Queue, 10,400 pending')).toBeInTheDocument();
  });

  it('shares the count with the queue health query: each query is sent once', async () => {
    function HealthProbe() {
      const { data } = useQuery(QUEUE_HEALTH_QUERY);
      const summary = data?.queueHealth.summary;
      return <p>{summary ? `${summary.reportsLast24h} reports` : 'No health'}</p>;
    }
    const operations = recordOperations();
    renderWithProviders(
      <>
        <MainNav variant="shell" />
        <HealthProbe />
      </>,
      { route: '/health' },
    );
    await findQueueLink('Queue, 10,512 pending');
    await screen.findByText('2345 reports');
    // Longer than a request that the two queries would cause in each other.
    await act(() => delay(200));

    expect(screen.getByText('2345 reports')).toBeInTheDocument();
    expect(operations.countOf('QueuePendingCount')).toBe(1);
    expect(operations.countOf('QueueHealth')).toBe(1);
  });

  it('has no axe violations', async () => {
    const { container } = renderNav();
    await findQueueLink('Queue, 10,512 pending');

    expect(await axe(container)).toHaveNoViolations();
  });
});
