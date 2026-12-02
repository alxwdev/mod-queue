import {
  type ContentType,
  CONTENT_TYPE_LABELS,
  REPORT_REASON_LABELS,
  REPORT_REASONS,
  type ReportReason,
} from '@modqueue/shared';
import { FileText, MessageSquare, Square, SquareCheckBig } from 'lucide-react';
import { memo } from 'react';
import { Badge } from '@/components/ui/badge';
import { VisuallyHidden } from '@/components/ui/visually-hidden';
import { cn } from '@/lib/cn';
import { formatCount, formatNumber } from '@/lib/format/number';

/**
 * The reason with the most reports (on a tie, the first in `REPORT_REASONS`) and the number of the
 * other reasons.
 */
export function topReasonOf(reasonCounts: readonly { reason: ReportReason; count: number }[]) {
  const [top] = reasonCounts.toSorted(
    (a, b) =>
      b.count - a.count || REPORT_REASONS.indexOf(a.reason) - REPORT_REASONS.indexOf(b.reason),
  );
  return { topReason: top?.reason ?? null, otherReasonCount: Math.max(reasonCounts.length - 1, 0) };
}

type QueueRowProps = {
  id: string;
  type: ContentType;
  title: string | null;
  body: string;
  communityName: string;
  authorUsername: string;
  topReason: ReportReason | null;
  otherReasonCount: number;
  reportCount: number;
  firstReportedAt: string;
  /** The age of the first report, such as "3 h". */
  age: string;
  /** 1-based position in the whole queue. */
  position: number;
  queueSize: number;
  /** The offset from the top of the list, in px: the list positions the row. */
  start: number;
  /** The least height, in px; text spacing of a user style sheet can make the row higher. */
  minHeight: number;
  /** Lets the list measure the row. */
  measureRef: (element: HTMLDivElement | null) => void;
  isActive: boolean;
  isSelected: boolean;
  /** The one row of the list that Tab reaches (roving tabindex). */
  isTabStop: boolean;
  onActivate: (id: string) => void;
  onToggleSelect: (id: string) => void;
};

/**
 * One item of the queue listbox. The props are primitives, so `memo` skips the rows that did not
 * change while the list scrolls.
 */
export const QueueRow = memo(function QueueRow({
  id,
  type,
  title,
  body,
  communityName,
  authorUsername,
  topReason,
  otherReasonCount,
  reportCount,
  firstReportedAt,
  age,
  position,
  queueSize,
  start,
  minHeight,
  measureRef,
  isActive,
  isSelected,
  isTabStop,
  onActivate,
  onToggleSelect,
}: QueueRowProps) {
  const TypeIcon = type === 'POST' ? FileText : MessageSquare;

  return (
    // The listbox handles the keys of its options (task 8.1).
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events
    <div
      ref={measureRef}
      id={`queue-row-${id}`}
      // The list reads the index of a row that it measures from here (TanStack Virtual).
      data-index={position - 1}
      role="option"
      aria-selected={isSelected}
      aria-posinset={position}
      aria-setsize={queueSize}
      tabIndex={isTabStop ? 0 : -1}
      onClick={() => onActivate(id)}
      style={{ minHeight, transform: `translateY(${start}px)` }}
      className={cn(
        // A transparent left border when not active, so the content does not move.
        'absolute top-0 left-0 flex w-full cursor-default border-b border-l-3 border-line border-l-transparent bg-surface -outline-offset-2 select-none',
        // Forced colors paint a transparent border: Canvas hides it, Highlight marks the active row.
        isActive
          ? 'border-l-accent bg-row-active forced-colors:border-l-[color:Highlight]'
          : 'forced-colors:border-l-[color:Canvas]',
        // After the active classes: a selected active row has the selected background.
        isSelected && 'bg-row-selected',
      )}
    >
      {/*
       * Decorative: aria-selected gives the state to screen readers, and the keyboard toggles it
       * with Space and x (tasks 8.1 and 8.3). Its mousedown keeps the focus where it is, so a click
       * here selects the row without making it active. Hidden on phone, which has no bulk
       * selection (backlog N4).
       */}
      <div
        aria-hidden="true"
        data-testid="queue-row-checkbox"
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => {
          event.stopPropagation();
          onToggleSelect(id);
        }}
        className="hidden w-10 shrink-0 items-center justify-center md:flex"
      >
        {isSelected ? (
          <SquareCheckBig className="size-4 text-accent" />
        ) : (
          <Square className="size-4 text-fg-subtle" />
        )}
      </div>

      {/*
       * The DOM order is the order in which screen readers read the option: the text first. The
       * grid places the parts. Phone: meta and age / text / reasons and author. From md: meta,
       * author and age / text and the reasons column. The rows of the grid have the design heights at
       * least: spaced or larger text makes them, and the row, higher (WCAG 1.4.12).
       */}
      <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,auto)_minmax(0,1fr)_auto] grid-rows-[minmax(1rem,auto)_minmax(2.5rem,auto)_minmax(1.25rem,auto)] items-center gap-x-2 self-center px-3 md:grid-rows-[minmax(1rem,auto)_minmax(2.5rem,auto)] md:pr-4 md:pl-0">
        <p
          className={cn(
            'col-span-3 row-start-2 line-clamp-2 self-start text-sm break-words md:col-span-2',
            type === 'POST' && 'font-medium',
          )}
        >
          {type === 'POST' && title !== null ? title : body}
        </p>
        <p className="col-span-2 col-start-1 row-start-1 flex min-w-0 items-center gap-1 text-xs text-fg-muted md:col-span-1">
          <TypeIcon className="size-4 shrink-0" />
          <span className="shrink-0">{CONTENT_TYPE_LABELS[type]}</span>
          <span aria-hidden="true">·</span>
          <span className="truncate">{communityName}</span>
        </p>
        {/* -ml-1: the column gap less 4 px, the gap between the parts of the meta line. */}
        <p className="col-span-2 col-start-2 row-start-3 -ml-1 truncate text-xs text-fg-muted md:col-span-1 md:row-start-1">
          <span aria-hidden="true">· </span>
          {authorUsername}
        </p>
        <div className="col-start-1 row-start-3 flex items-center gap-1 text-xs whitespace-nowrap text-fg-subtle md:col-start-3 md:row-start-2 md:flex-col md:items-end md:self-start">
          {topReason !== null && (
            <span className="flex items-center gap-1">
              <Badge>{REPORT_REASON_LABELS[topReason]}</Badge>
              {otherReasonCount > 0 && (
                <span>
                  +{formatNumber(otherReasonCount)}
                  <VisuallyHidden>
                    {' '}
                    more {otherReasonCount === 1 ? 'reason' : 'reasons'}
                  </VisuallyHidden>
                </span>
              )}
            </span>
          )}
          <span className="tabular-nums">
            <span aria-hidden="true" className="md:hidden">
              ·{' '}
            </span>
            {formatCount(reportCount, 'report')}
          </span>
        </div>
        <time
          dateTime={firstReportedAt}
          className="col-start-3 row-start-1 justify-self-end text-xs whitespace-nowrap text-fg-subtle tabular-nums"
        >
          {age}
        </time>
      </div>
    </div>
  );
});
