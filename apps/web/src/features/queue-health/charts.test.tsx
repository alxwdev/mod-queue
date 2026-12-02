import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { HOUR_COUNT, DAY_COUNT, fixtureDay, fixtureHour } from '@/test/fixtures/queue-health';
import { renderWithProviders } from '@/test/render';
import type { ChartPoint } from './chart-figure';
import { MedianTimeChart } from './median-time-chart';
import { ReportsPerHourChart } from './reports-per-hour-chart';
import { TopReasonsChart } from './top-reasons-chart';

// jsdom has no layout, and jest.setup.ts gives every element 800 × 600 px. That is the size of the
// chart here too, but Recharts also measures its labels, and one of 800 px leaves no space.
beforeEach(() => {
  jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: Element,
  ) {
    return this instanceof HTMLDivElement ? new DOMRect(0, 0, 800, 600) : new DOMRect(0, 0, 30, 16);
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

const HOURS: ChartPoint[] = Array.from({ length: HOUR_COUNT }, (_, n) => ({
  key: fixtureHour(n),
  label: `Hour ${n}`,
  value: 100 + n,
  valueText: String(100 + n),
}));

const DAYS: ChartPoint[] = Array.from({ length: DAY_COUNT }, (_, n) => ({
  key: fixtureDay(n),
  label: `Day ${n}`,
  value: n === 3 ? null : 30 + n,
  valueText: n === 3 ? 'No actions' : `${30 + n} min`,
}));

const REASONS: ChartPoint[] = [
  { key: 'SPAM', label: 'Spam', value: 8262, valueText: '8,262' },
  { key: 'OFF_TOPIC', label: 'Off-topic', value: 5596, valueText: '5,596' },
];

function chart(name: RegExp) {
  return screen.getByRole('application', { name });
}

describe('ReportsPerHourChart', () => {
  it('labels midnight with the day, noon with the time, and the last hour as "Now"', () => {
    renderWithProviders(<ReportsPerHourChart title="Reports per hour" points={HOURS} />);

    const labels = within(chart(/^Reports per hour/));
    for (const label of ['Nov 29', 'Nov 30', 'Now']) {
      expect(labels.getByText(label)).toBeInTheDocument();
    }
    expect(labels.getAllByText('12:00')).toHaveLength(2);
    expect(labels.queryByText('15:00')).not.toBeInTheDocument();
  });

  it('shows the value of a point to the keyboard', async () => {
    renderWithProviders(<ReportsPerHourChart title="Reports per hour" points={HOURS} />);
    const user = userEvent.setup();

    await user.tab();
    expect(chart(/^Reports per hour/)).toHaveFocus();
    await user.keyboard('{ArrowRight}');

    expect(await screen.findByText('Hour 1')).toBeInTheDocument();
    expect(screen.getByText('101')).toBeInTheDocument();
  });

  // NVDA read the status twice when its two lines changed one after the other, the first time with
  // the name of the point before (11.5).
  it('says the value and the name of a point in one change of its status', async () => {
    renderWithProviders(<ReportsPerHourChart title="Reports per hour" points={HOURS} />);
    const user = userEvent.setup();
    await user.tab();
    await user.keyboard('{ArrowRight}');
    const status = await screen.findByText('101, Hour 1');
    expect(status).toHaveAttribute('role', 'status');
    const changes: MutationRecord[] = [];
    const observer = new MutationObserver((records) => changes.push(...records));
    observer.observe(status, { subtree: true, childList: true, characterData: true });

    await user.keyboard('{ArrowRight}');

    await waitFor(() => expect(status).toHaveTextContent('102, Hour 2'));
    observer.disconnect();
    expect(changes).toHaveLength(1);
  });
});

describe('MedianTimeChart', () => {
  it('labels the days, the last one as "Today"', () => {
    renderWithProviders(<MedianTimeChart title="Median time" points={DAYS} />);

    const labels = within(chart(/^Median time/));
    expect(labels.getByText('Nov 17')).toBeInTheDocument();
    expect(labels.getByText('Today')).toBeInTheDocument();
    expect(labels.queryByText('Nov 30')).not.toBeInTheDocument();
  });

  it('says "No actions" for a day without a median', async () => {
    renderWithProviders(<MedianTimeChart title="Median time" points={DAYS} />);
    const user = userEvent.setup();

    await user.tab();
    expect(chart(/^Median time/)).toHaveFocus();
    await user.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}');

    expect(await screen.findByText('Day 3')).toBeInTheDocument();
    expect(screen.getByText('No actions')).toBeInTheDocument();
  });
});

describe('TopReasonsChart', () => {
  it('names each reason and shows its value', () => {
    renderWithProviders(<TopReasonsChart title="Top reasons" points={REASONS} />);

    const labels = within(screen.getByRole('img', { name: 'Top reasons' }));
    for (const text of ['Spam', '8,262', 'Off-topic', '5,596']) {
      expect(labels.getByText(text)).toBeInTheDocument();
    }
  });

  it('is no tab stop: it shows every value without a tooltip', async () => {
    renderWithProviders(
      <>
        <TopReasonsChart title="Top reasons" points={REASONS} />
        <button>Next</button>
      </>,
    );

    await userEvent.setup().tab();

    expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus();
  });
});

describe('the charts', () => {
  it('have no axe violations', async () => {
    const { container } = renderWithProviders(
      <>
        <ReportsPerHourChart title="Reports per hour" points={HOURS} />
        <MedianTimeChart title="Median time" points={DAYS} />
        <TopReasonsChart title="Top reasons" points={REASONS} />
      </>,
    );

    expect(await axe(container)).toHaveNoViolations();
  });
});
