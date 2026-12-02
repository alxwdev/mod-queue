import { CONTENT_TYPE_LABELS, MOD_ACTION_TYPE_LABELS, type ModActionType } from '@modqueue/shared';
import { createColumnHelper } from '@tanstack/react-table';
import type { ComponentProps } from 'react';
import { Badge } from '@/components/ui/badge';
import type { ModLogActionFieldsFragment } from '@/gql/graphql';
import { formatDateTime } from '@/lib/format/date';
import { formatTimeAgo } from '@/lib/format/relative-time';

/** One row of the mod log. */
export type ModLogAction = ModLogActionFieldsFragment;

const BADGE_VARIANTS: Record<ModActionType, ComponentProps<typeof Badge>['variant']> = {
  APPROVE: 'success',
  REMOVE: 'warning',
  BAN: 'danger',
};

const columnHelper = createColumnHelper<ModLogAction>();

/**
 * The columns of the mod log, which the cards show too. A value that an action does not have is
 * `null`. `now` is the time (ms) that the ages count from.
 */
export function buildModLogColumns(now: number) {
  return [
    columnHelper.accessor('createdAt', {
      header: 'When',
      cell: ({ getValue }) => <ActionTime createdAt={getValue()} now={now} />,
    }),
    columnHelper.accessor('moderator.username', { header: 'Moderator' }),
    columnHelper.accessor('type', {
      header: 'Action',
      cell: ({ getValue }) => (
        <Badge variant={BADGE_VARIANTS[getValue()]}>{MOD_ACTION_TYPE_LABELS[getValue()]}</Badge>
      ),
    }),
    columnHelper.accessor('content', {
      header: 'Content',
      cell: ({ getValue }) => <ContentSummary content={getValue()} />,
    }),
    columnHelper.accessor('author.username', { header: 'Author' }),
    columnHelper.accessor('reasonTitle', { header: 'Reason' }),
    columnHelper.accessor('undoneAt', {
      header: 'Status',
      cell: ({ getValue }) => getValue() !== null && <Badge>Undone</Badge>,
    }),
  ];
}

// The exact time is text, not a tooltip: a tooltip needs a trigger that takes the focus, so each
// row would be a tab stop. A line break, not two blocks: NVDA ran two blocks together ("2 h
// agoDec 1") when it read the table region. The second line has the text size of the element, so
// the two lines keep their heights.
function ActionTime({ createdAt, now }: { createdAt: string; now: number }) {
  return (
    <time dateTime={createdAt} className="block text-xs whitespace-nowrap tabular-nums">
      <span className="text-sm">{formatTimeAgo(createdAt, now)}</span>
      <br />
      <span className="text-fg-subtle">{formatDateTime(createdAt)}</span>
    </time>
  );
}

function ContentSummary({ content: { type, title, body } }: Pick<ModLogAction, 'content'>) {
  return (
    // From md, the table would shrink a column whose words can break to a few letters.
    <div className="md:min-w-48">
      <span className="block text-xs text-fg-muted">{CONTENT_TYPE_LABELS[type]}</span>
      {/* Only posts have a title. */}
      <span className="line-clamp-2 wrap-anywhere">{title ?? body}</span>
    </div>
  );
}
