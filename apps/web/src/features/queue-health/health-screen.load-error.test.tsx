import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { reportClientError } from '@/lib/monitoring/report-client-error';
import { renderWithProviders } from '@/test/render';
import { HealthScreen } from './health-screen';

// A file of its own: next/dynamic keeps the result of a load for the whole file.
jest.mock('./reports-per-hour-chart', () => {
  throw new Error('Failed to load chunk');
});
jest.mock('./median-time-chart', () => ({ MedianTimeChart: () => <div>Median time chart</div> }));
jest.mock('./top-reasons-chart', () => ({ TopReasonsChart: () => <div>Top reasons chart</div> }));
jest.mock('../../lib/monitoring/report-client-error');

it('replaces only a chart whose code does not load, and reports the error', async () => {
  renderWithProviders(<HealthScreen />, { route: '/health' });

  const figure = await screen.findByRole('figure', { name: 'Reports per hour, last 48 hours' });
  expect(
    await within(figure).findByText(
      "Couldn't load the chart. Open the data table, or reload the page.",
    ),
  ).toBeInTheDocument();
  expect(screen.getByText('10,512')).toBeInTheDocument();
  expect(await screen.findByText('Median time chart')).toBeInTheDocument();
  expect(await screen.findByText('Top reasons chart')).toBeInTheDocument();

  const table = within(figure).getByRole('table', { hidden: true });
  await userEvent.setup().click(within(figure).getByText('Show data table'));
  expect(table).toBeVisible();
  expect(within(table).getAllByRole('row')).toHaveLength(49);

  expect(reportClientError).toHaveBeenCalledTimes(1);
  expect(reportClientError).toHaveBeenCalledWith(
    expect.objectContaining({ message: 'Failed to load chunk' }),
    { operationName: undefined },
  );
});
