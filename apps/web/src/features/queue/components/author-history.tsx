import { formatBanDuration, MOD_ACTION_TYPE_LABELS } from '@modqueue/shared';
import { useId } from 'react';
import { Badge } from '@/components/ui/badge';
import type { ContentPreviewFieldsFragment } from '@/gql/graphql';
import { formatCount } from '@/lib/format/number';
import { formatTimeAgo } from '@/lib/format/relative-time';

type Author = ContentPreviewFieldsFragment['author'];
type ModAction = Author['history'][number];

// A fixed locale, as in lib/format/number.ts; the time zone is the moderator's.
const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' });

function actionLabel({ type, banDurationDays }: ModAction) {
  if (type !== 'BAN') return MOD_ACTION_TYPE_LABELS[type];
  return banDurationDays === null
    ? 'Banned permanently'
    : `Banned for ${formatBanDuration(banDurationDays)}`;
}

type AuthorHistoryProps = {
  author: Author;
  /** The time (ms) that the ages count from. */
  now: number;
};

/** The author of an item: account age, removal and ban counts, an active ban, the last actions. */
export function AuthorHistory({ author, now }: AuthorHistoryProps) {
  const headingId = useId();
  const { activeBan, history, stats } = author;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 id={headingId} className="text-sm font-semibold">
          Author
        </h3>
        {activeBan && (
          <Badge variant="danger">
            {activeBan.expiresAt === null
              ? 'Banned permanently'
              : `Banned until ${dateFormat.format(Date.parse(activeBan.expiresAt))}`}
          </Badge>
        )}
      </div>
      <p className="text-sm text-fg-muted">
        <span className="font-medium text-fg">{author.username}</span>{' '}
        <span aria-hidden="true">·</span> joined{' '}
        <time dateTime={author.createdAt}>{formatTimeAgo(author.createdAt, now)}</time>{' '}
        <span aria-hidden="true">·</span>{' '}
        <span className="tabular-nums">{formatCount(stats.removals, 'removal')}</span>{' '}
        <span aria-hidden="true">·</span>{' '}
        <span className="tabular-nums">{formatCount(stats.bans, 'ban')}</span>
      </p>
      {history.length === 0 ? (
        <p className="text-sm text-fg-muted">No removals or bans.</p>
      ) : (
        <ol aria-label="Removals and bans" className="flex flex-col divide-y divide-line">
          {history.map((action) => (
            <li key={action.id} className="py-2 text-xs text-fg-muted">
              <span className="font-medium text-fg">{actionLabel(action)}</span>{' '}
              {action.reasonTitle !== null && (
                <>
                  <span aria-hidden="true">·</span> {action.reasonTitle}{' '}
                </>
              )}
              <span aria-hidden="true">·</span> by {action.moderator.username}{' '}
              <span aria-hidden="true">·</span>{' '}
              <time dateTime={action.createdAt} className="tabular-nums">
                {formatTimeAgo(action.createdAt, now)}
              </time>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
