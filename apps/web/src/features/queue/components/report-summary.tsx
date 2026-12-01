import { REPORT_REASON_LABELS, type ReportReason } from '@modqueue/shared';
import { useId } from 'react';
import { Badge } from '@/components/ui/badge';
import { formatCount, formatNumber } from '@/lib/format/number';
import { formatTimeAgo } from '@/lib/format/relative-time';

type ReportSummaryProps = {
  reportCount: number;
  /** The number of reports per reason, the largest first. */
  reasonCounts: readonly { reason: ReportReason; count: number }[];
  /** The latest reports, newest first. */
  reports: readonly { id: string; reason: ReportReason; note: string | null; createdAt: string }[];
  /** The time (ms) that the ages count from. */
  now: number;
};

/** The reports of an item: the count per reason and the latest reports with their notes. */
export function ReportSummary({ reportCount, reasonCounts, reports, now }: ReportSummaryProps) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h3 id={headingId} className="text-sm font-semibold">
        {formatCount(reportCount, 'report')}
      </h3>
      <ul aria-label="Reports per reason" className="flex flex-wrap gap-2">
        {reasonCounts.map(({ reason, count }) => (
          <li key={reason}>
            <Badge>
              {/* One item of the flex box, which drops the spaces between its items. */}
              <span>
                {REPORT_REASON_LABELS[reason]}{' '}
                <span className="font-semibold tabular-nums">{formatNumber(count)}</span>
              </span>
            </Badge>
          </li>
        ))}
      </ul>
      <ol aria-label="Latest reports" className="flex flex-col divide-y divide-line">
        {reports.map((report) => (
          <li key={report.id} className="flex flex-col gap-1 py-2 text-sm">
            <p className="text-xs text-fg-muted">
              <span className="font-medium text-fg">{REPORT_REASON_LABELS[report.reason]}</span>{' '}
              <span aria-hidden="true">·</span>{' '}
              <time dateTime={report.createdAt} className="tabular-nums">
                {formatTimeAgo(report.createdAt, now)}
              </time>
            </p>
            {report.note !== null && <p className="break-words">{report.note}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}
