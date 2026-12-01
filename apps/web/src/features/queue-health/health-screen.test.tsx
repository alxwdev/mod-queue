import { useApolloClient } from '@apollo/client/react';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { graphql, HttpResponse } from 'msw';
import type { QueueHealthQuery } from '@/gql/graphql';
import {
  buildMedianTimeToAction,
  buildQueueHealth,
  buildReportsPerHour,
  type QueueHealthData,
} from '@/test/fixtures/queue-health';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { HealthScreen } from './health-screen';

// The charts are SVG that needs a layout; their own tests render them.
jest.mock('./reports-per-hour-chart', () => ({
  ReportsPerHourChart: () => <div data-testid="chart">Reports per hour chart</div>,
}));
jest.mock('./median-time-chart', () => ({
  MedianTimeChart: () => <div data-testid="chart">Median time chart</div>,
}));
jest.mock('./top-reasons-chart', () => ({
  TopReasonsChart: () => <div data-testid="chart">Top reasons chart</div>,
}));

const api = graphql.link('/api/graphql');

const HOURS_TITLE = 'Reports per hour, last 48 hours';
const DAYS_TITLE = 'Median time to action, last 14 days';
const REASONS_TITLE = 'Top report reasons, last 14 days';

const serverError = {
  errors: [{ message: 'Unexpected error.', extensions: { code: 'INTERNAL_SERVER_ERROR' } }],
};

function serveHealth(overrides: Partial<QueueHealthData> = {}) {
  server.use(
    api.query<QueueHealthQuery>('QueueHealth', () =>
      HttpResponse.json({ data: { queueHealth: buildQueueHealth(overrides) } }),
    ),
  );
}

/** Holds the `QueueHealth` requests until `release()`; the handlers before it then answer. */
function hold() {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(api.query<QueueHealthQuery>('QueueHealth', () => held));
  return { release };
}

/** Renders the screen and waits for its numbers and its charts. */
async function renderScreen() {
  renderWithProviders(<HealthScreen />, { route: '/health' });
  await waitFor(() => expect(screen.getAllByTestId('chart')).toHaveLength(3));
}

function figure(title: string) {
  return screen.getByRole('figure', { name: title });
}

/** The text of each data row of the table of a figure, after its header row. */
function tableRows(title: string) {
  const [header, ...rows] = within(figure(title)).getAllByRole('row', { hidden: true });
  return {
    header: within(header!)
      .getAllByRole('columnheader', { hidden: true })
      .map((cell) => cell.textContent),
    rows: rows.map((row) => [
      within(row).getByRole('rowheader', { hidden: true }).textContent,
      within(row).getByRole('cell', { hidden: true }).textContent,
    ]),
  };
}

/** The stat tiles: the value of each term. */
function tiles() {
  const terms = screen.getAllByRole('term').map((term) => term.textContent);
  const values = screen.getAllByRole('definition').map((value) => value.textContent);
  return Object.fromEntries(terms.map((term, index) => [term, values[index]]));
}

function container() {
  return screen.getByTestId('queue-health');
}

describe('HealthScreen: the stat tiles', () => {
  it('shows the four numbers with their names', async () => {
    await renderScreen();

    expect(tiles()).toEqual({
      'Pending in the queue': '10,512',
      'Reports, last 24 hours': '2,345',
      'Handled, last 24 hours': '187',
      'Median time to action, last 24 hours': '42 min',
    });
  });

  it('says "No actions" when there is no median', async () => {
    const { summary } = buildQueueHealth();
    serveHealth({ summary: { ...summary, handledLast24h: 0, medianMinutesLast24h: null } });
    await renderScreen();

    expect(tiles()).toMatchObject({
      'Handled, last 24 hours': '0',
      'Median time to action, last 24 hours': 'No actions',
    });
  });

  it('shows a median of 0 minutes as a number', async () => {
    const { summary } = buildQueueHealth();
    serveHealth({ summary: { ...summary, medianMinutesLast24h: 0 } });
    await renderScreen();

    expect(tiles()).toMatchObject({ 'Median time to action, last 24 hours': '0 min' });
  });
});

describe('HealthScreen: the figures', () => {
  it('shows each chart in a figure with its title', async () => {
    await renderScreen();

    expect(within(figure(HOURS_TITLE)).getByText('Reports per hour chart')).toBeInTheDocument();
    expect(within(figure(DAYS_TITLE)).getByText('Median time chart')).toBeInTheDocument();
    expect(within(figure(REASONS_TITLE)).getByText('Top reasons chart')).toBeInTheDocument();
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual([HOURS_TITLE, DAYS_TITLE, REASONS_TITLE]);
  });

  it('shows the data table of a chart on demand', async () => {
    await renderScreen();
    const reasons = within(figure(REASONS_TITLE));
    const summary = reasons.getByText('Show data table');
    const table = reasons.getByRole('table', { hidden: true });
    expect(table).not.toBeVisible();

    await userEvent.setup().click(summary);

    expect(table).toBeVisible();
    expect(table).toHaveAccessibleName(REASONS_TITLE);
  });

  it('names the figure in the control of its data table', async () => {
    await renderScreen();

    for (const title of [HOURS_TITLE, DAYS_TITLE, REASONS_TITLE]) {
      expect(within(figure(title)).getByText('Show data table')).toHaveTextContent(
        `Show data table: ${title}`,
      );
    }
  });
});

describe('HealthScreen: reports per hour', () => {
  it('names the peak', async () => {
    await renderScreen();

    expect(
      within(figure(HOURS_TITLE)).getByText('Peak: 412 reports on Nov 30 at 14:00.'),
    ).toBeInTheDocument();
  });

  it('names the first of equal peaks, in the singular for one report', async () => {
    serveHealth({ reportsPerHour: buildReportsPerHour([0, 1, 0, 1, 0]) });
    await renderScreen();

    expect(
      within(figure(HOURS_TITLE)).getByText('Peak: 1 report on Nov 30 at 12:00.'),
    ).toBeInTheDocument();
  });

  it('says that there are no reports', async () => {
    serveHealth({ reportsPerHour: buildReportsPerHour([0, 0, 0]) });
    await renderScreen();

    expect(
      within(figure(HOURS_TITLE)).getByText('No reports in the last 48 hours.'),
    ).toBeInTheDocument();
  });

  it('lists every hour in the data table, the current one as not complete', async () => {
    await renderScreen();

    const { header, rows } = tableRows(HOURS_TITLE);
    expect(header).toEqual(['Hour', 'Reports']);
    expect(rows).toHaveLength(48);
    expect(rows[0]).toEqual(['Nov 28, 16:00', '100']);
    expect(rows.slice(-2)).toEqual([
      ['Nov 30, 14:00', '412'],
      ['Nov 30, 15:00 (so far)', '147'],
    ]);
  });
});

describe('HealthScreen: median time to action', () => {
  it('names the slowest day', async () => {
    await renderScreen();

    expect(
      within(figure(DAYS_TITLE)).getByText('Slowest day: 3 h 10 min on Nov 24.'),
    ).toBeInTheDocument();
  });

  it('lists every day in the data table, a day without a median as "No actions"', async () => {
    await renderScreen();

    const { header, rows } = tableRows(DAYS_TITLE);
    expect(header).toEqual(['Day (UTC)', 'Median time']);
    expect(rows).toHaveLength(14);
    expect(rows[0]).toEqual(['Nov 17', '30 min']);
    expect(rows[3]).toEqual(['Nov 20', 'No actions']);
    expect(rows[7]).toEqual(['Nov 24', '3 h 10 min']);
    expect(rows[13]).toEqual(['Nov 30 (so far)', '43 min']);
  });

  it('says that there are no actions', async () => {
    serveHealth({ medianTimeToAction: buildMedianTimeToAction([null, null]) });
    await renderScreen();

    expect(
      within(figure(DAYS_TITLE)).getByText('No actions in the last 14 days.'),
    ).toBeInTheDocument();
  });

  it('names the slowest day also when its median is 0', async () => {
    serveHealth({ medianTimeToAction: buildMedianTimeToAction([null, 0]) });
    await renderScreen();

    expect(
      within(figure(DAYS_TITLE)).getByText('Slowest day: 0 min on Nov 30.'),
    ).toBeInTheDocument();
  });
});

describe('HealthScreen: top reasons', () => {
  it('names the most common reason', async () => {
    await renderScreen();

    expect(
      within(figure(REASONS_TITLE)).getByText('Most common: Spam with 8,262 reports.'),
    ).toBeInTheDocument();
  });

  it('lists the reasons in the data table in their order', async () => {
    await renderScreen();

    expect(tableRows(REASONS_TITLE)).toEqual({
      header: ['Reason', 'Reports'],
      rows: [
        ['Spam', '8,262'],
        ['Off-topic', '5,596'],
        ['Low effort', '4,477'],
        ['Self-promotion', '4,449'],
        ['Misleading', '3,139'],
        ['Rule break', '3,129'],
      ],
    });
  });

  it('says that there are no reports', async () => {
    serveHealth({ topReasons: [] });
    await renderScreen();

    expect(
      within(figure(REASONS_TITLE)).getByText('No reports in the last 14 days.'),
    ).toBeInTheDocument();
  });
});

describe('HealthScreen: loading and error states', () => {
  it('is busy and says so while the numbers load', async () => {
    const { release } = hold();
    renderWithProviders(<HealthScreen />, { route: '/health' });

    expect(screen.getByText('Loading the queue health')).toHaveAttribute('role', 'status');
    expect(container()).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('term')).not.toBeInTheDocument();

    release();
    await waitFor(() => expect(screen.getAllByTestId('chart')).toHaveLength(3));
    expect(container()).toHaveAttribute('aria-busy', 'false');
    expect(screen.queryByText('Loading the queue health')).not.toBeInTheDocument();
  });

  it('shows an error, and loads again on Retry', async () => {
    server.use(
      api.query<QueueHealthQuery>('QueueHealth', () => HttpResponse.json(serverError), {
        once: true,
      }),
    );
    renderWithProviders(<HealthScreen />, { route: '/health' });

    expect(
      await screen.findByRole('heading', { name: "Couldn't load the queue health" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('figure')).not.toBeInTheDocument();

    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('figure', { name: HOURS_TITLE })).toBeInTheDocument();
    expect(tiles()).toMatchObject({ 'Pending in the queue': '10,512' });
    expect(
      screen.queryByRole('heading', { name: "Couldn't load the queue health" }),
    ).not.toBeInTheDocument();
  });

  it('keeps the numbers on screen, busy, while an action or an undo loads them again', async () => {
    // What useModeration of the queue does, also from a toast that is still open on this screen.
    function DropHealthButton() {
      const { cache } = useApolloClient();
      return (
        <button onClick={() => cache.evict({ id: 'ROOT_QUERY', fieldName: 'queueHealth' })}>
          Drop
        </button>
      );
    }
    renderWithProviders(
      <>
        <HealthScreen />
        <DropHealthButton />
      </>,
      { route: '/health' },
    );
    await waitFor(() => expect(screen.getAllByTestId('chart')).toHaveLength(3));
    const { summary } = buildQueueHealth();
    serveHealth({ summary: { ...summary, pendingCount: 10511 } });
    const { release } = hold();

    await userEvent.setup().click(screen.getByRole('button', { name: 'Drop' }));

    await waitFor(() => expect(container()).toHaveAttribute('aria-busy', 'true'));
    expect(tiles()).toMatchObject({ 'Pending in the queue': '10,512' });
    release();
    await waitFor(() => expect(tiles()).toMatchObject({ 'Pending in the queue': '10,511' }));
    expect(container()).toHaveAttribute('aria-busy', 'false');
  });
});

describe('HealthScreen: another moderator', () => {
  it('keeps the numbers on screen while a switch of the moderator loads them again', async () => {
    // What ModeratorSwitcher does: it resets the cache.
    function ResetButton() {
      const client = useApolloClient();
      return <button onClick={() => void client.resetStore()}>Reset</button>;
    }
    renderWithProviders(
      <>
        <HealthScreen />
        <ResetButton />
      </>,
      { route: '/health' },
    );
    await waitFor(() => expect(screen.getAllByTestId('chart')).toHaveLength(3));
    const { release } = hold();

    await userEvent.setup().click(screen.getByRole('button', { name: 'Reset' }));

    await waitFor(() => expect(container()).toHaveAttribute('aria-busy', 'true'));
    expect(tiles()).toMatchObject({ 'Pending in the queue': '10,512' });
    release();
    await waitFor(() => expect(container()).toHaveAttribute('aria-busy', 'false'));
  });
});

describe('HealthScreen: accessibility', () => {
  async function expectNoAxeViolations() {
    expect(await act(async () => axe(document.body))).toHaveNoViolations();
  }

  it('has no axe violations with the data tables open', async () => {
    await renderScreen();
    const user = userEvent.setup();
    for (const summary of screen.getAllByText('Show data table')) await user.click(summary);

    await expectNoAxeViolations();
  });

  it('has no axe violations while it loads', async () => {
    const { release } = hold();
    renderWithProviders(<HealthScreen />, { route: '/health' });

    await expectNoAxeViolations();

    release();
    await waitFor(() => expect(screen.getAllByTestId('chart')).toHaveLength(3));
  });

  it('has no axe violations in the error state', async () => {
    server.use(api.query<QueueHealthQuery>('QueueHealth', () => HttpResponse.json(serverError)));
    renderWithProviders(<HealthScreen />, { route: '/health' });
    await screen.findByRole('heading', { name: "Couldn't load the queue health" });

    await expectNoAxeViolations();
  });
});
