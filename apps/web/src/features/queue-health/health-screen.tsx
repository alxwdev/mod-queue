'use client';

import { useQuery } from '@apollo/client/react';
import { REPORT_REASON_LABELS } from '@modqueue/shared';
import dynamic from 'next/dynamic';
import { ErrorState } from '@/components/feedback/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { VisuallyHidden } from '@/components/ui/visually-hidden';
import type { QueueHealthQuery } from '@/gql/graphql';
import { formatDate, formatTime, formatUtcDate } from '@/lib/format/date';
import { formatDuration } from '@/lib/format/duration';
import { formatCount, formatNumber } from '@/lib/format/number';
import { reportClientError } from '@/lib/monitoring/report-client-error';
import { ChartFigure, type ChartPoint } from './chart-figure';
import type { ChartProps } from './chart-parts';
import { QUEUE_HEALTH_QUERY } from './queue-health.graphql';
import { StatTiles } from './stat-tiles';

type QueueHealth = QueueHealthQuery['queueHealth'];

// Recharts is large: each chart is a chunk of its own, so the numbers do not wait for it.
const ReportsPerHourChart = dynamic<ChartProps>(
  () =>
    import('./reports-per-hour-chart').then(
      (module) => module.ReportsPerHourChart,
      handleChartLoadError,
    ),
  { ssr: false, loading: () => <ChartSkeleton /> },
);
const MedianTimeChart = dynamic<ChartProps>(
  () =>
    import('./median-time-chart').then((module) => module.MedianTimeChart, handleChartLoadError),
  { ssr: false, loading: () => <ChartSkeleton /> },
);
const TopReasonsChart = dynamic<ChartProps>(
  () =>
    import('./top-reasons-chart').then((module) => module.TopReasonsChart, handleChartLoadError),
  { ssr: false, loading: () => <ChartSkeleton /> },
);

/** The queue health screen: four numbers and three charts, with their loading and error states. */
export function HealthScreen() {
  const { data, previousData, loading, error, refetch } = useQuery(QUEUE_HEALTH_QUERY);
  // A switch of the moderator resets the cache: the numbers on screen stay until the new ones load.
  const health = (data ?? previousData)?.queueHealth;

  function renderHealth() {
    if (error) {
      return (
        <ErrorState
          title="Couldn't load the queue health"
          description="Check your connection, then retry."
          // The query result gives a refetch error as `error`, and Apollo handles the rejection.
          onRetry={() => void refetch()}
        />
      );
    }
    if (!health) return <HealthSkeleton />;
    return (
      <div className="flex flex-col gap-4">
        <StatTiles summary={health.summary} />
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <ReportsPerHourFigure hours={health.reportsPerHour} />
          <MedianTimeFigure days={health.medianTimeToAction} />
          <TopReasonsFigure reasons={health.topReasons} />
        </div>
      </div>
    );
  }

  return (
    <div data-testid="queue-health" aria-busy={loading}>
      {renderHealth()}
    </div>
  );
}

/** The last hour and the last day are not over: a low last value is not a drop. */
function markLastAsCurrent(points: ChartPoint[]): ChartPoint[] {
  return points.map((point, index) =>
    index === points.length - 1 ? { ...point, label: `${point.label} (so far)` } : point,
  );
}

function ReportsPerHourFigure({ hours }: { hours: QueueHealth['reportsPerHour'] }) {
  const title = 'Reports per hour, last 48 hours';
  const points = markLastAsCurrent(
    hours.map(({ hour, count }) => ({
      key: hour,
      label: `${formatDate(hour)}, ${formatTime(hour)}`,
      value: count,
      valueText: formatNumber(count),
    })),
  );
  const peakCount = Math.max(...hours.map(({ count }) => count));
  const peak = hours.find(({ count }) => count > 0 && count === peakCount);
  const summary = peak
    ? `Peak: ${formatCount(peak.count, 'report')} on ${formatDate(peak.hour)} at ${formatTime(peak.hour)}.`
    : 'No reports in the last 48 hours.';
  return (
    <ChartFigure
      title={title}
      summary={summary}
      labelHeader="Hour"
      valueHeader="Reports"
      points={points}
    >
      <ReportsPerHourChart title={title} points={points} />
    </ChartFigure>
  );
}

function MedianTimeFigure({ days }: { days: QueueHealth['medianTimeToAction'] }) {
  const title = 'Median time to action, last 14 days';
  const points = markLastAsCurrent(
    days.map(({ day, medianMinutes }) => ({
      key: day,
      label: formatUtcDate(day),
      value: medianMinutes,
      valueText: medianMinutes === null ? 'No actions' : formatDuration(medianMinutes),
    })),
  );
  const slowestMinutes = Math.max(...days.map(({ medianMinutes }) => medianMinutes ?? 0));
  const slowest = days.find(({ medianMinutes }) => medianMinutes === slowestMinutes);
  const summary = slowest
    ? `Slowest day: ${formatDuration(slowestMinutes)} on ${formatUtcDate(slowest.day)}.`
    : 'No actions in the last 14 days.';
  return (
    <ChartFigure
      title={title}
      summary={summary}
      labelHeader="Day (UTC)"
      valueHeader="Median time"
      points={points}
    >
      <MedianTimeChart title={title} points={points} />
    </ChartFigure>
  );
}

function TopReasonsFigure({ reasons }: { reasons: QueueHealth['topReasons'] }) {
  const title = 'Top report reasons, last 14 days';
  const points = reasons.map(({ reason, count }) => ({
    key: reason,
    label: REPORT_REASON_LABELS[reason],
    value: count,
    valueText: formatNumber(count),
  }));
  const [top] = reasons;
  const summary = top
    ? `Most common: ${REPORT_REASON_LABELS[top.reason]} with ${formatCount(top.count, 'report')}.`
    : 'No reports in the last 14 days.';
  return (
    <ChartFigure
      title={title}
      summary={summary}
      labelHeader="Reason"
      valueHeader="Reports"
      points={points}
    >
      <TopReasonsChart title={title} points={points} />
    </ChartFigure>
  );
}

// A rejected load would replace the whole screen, numbers and tables too, with the error page.
function handleChartLoadError(error: unknown) {
  reportClientError(error, { operationName: undefined });
  return ChartLoadError;
}

/** Takes the place of a chart whose code did not load; next/dynamic keeps it until a reload. */
function ChartLoadError() {
  return (
    <p className="flex h-full items-center justify-center text-center text-sm">
      Couldn&apos;t load the chart. Open the data table, or reload the page.
    </p>
  );
}

function ChartSkeleton() {
  return <Skeleton className="h-65 w-full" />;
}

/** The sizes of the tiles and the figures, so nothing moves when the numbers arrive. */
function HealthSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <VisuallyHidden role="status">Loading the queue health</VisuallyHidden>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-27 w-full" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {Array.from({ length: 3 }, (_, index) => (
          <Skeleton key={index} className="h-98 w-full" />
        ))}
      </div>
    </div>
  );
}
