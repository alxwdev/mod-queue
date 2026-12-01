import type { QueueHealthQuery } from '@/gql/graphql';
import { formatDuration } from '@/lib/format/duration';
import { formatNumber } from '@/lib/format/number';

type StatTilesProps = {
  summary: QueueHealthQuery['queueHealth']['summary'];
};

/** The four numbers at the top of the queue health screen. */
export function StatTiles({ summary }: StatTilesProps) {
  const { medianMinutesLast24h } = summary;
  const tiles = [
    { label: 'Pending in the queue', value: formatNumber(summary.pendingCount) },
    { label: 'Reports, last 24 hours', value: formatNumber(summary.reportsLast24h) },
    { label: 'Handled, last 24 hours', value: formatNumber(summary.handledLast24h) },
    {
      label: 'Median time to action, last 24 hours',
      value: medianMinutesLast24h === null ? 'No actions' : formatDuration(medianMinutesLast24h),
    },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map(({ label, value }) => (
        <div
          key={label}
          className="flex flex-col justify-between gap-1 rounded-lg border border-line bg-surface p-4"
        >
          <dt className="text-sm text-fg-muted">{label}</dt>
          <dd className="text-xl font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
