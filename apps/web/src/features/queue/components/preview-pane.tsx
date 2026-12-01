import { useQuery } from '@apollo/client/react';
import { CONTENT_TYPE_LABELS } from '@modqueue/shared';
import { FileText, MessageSquare } from 'lucide-react';
import { type ReactNode, type Ref, useImperativeHandle, useRef, useState } from 'react';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { VisuallyHidden } from '@/components/ui/visually-hidden';
import { CONTENT_PREVIEW_QUERY } from '@/features/queue/graphql/queue.graphql';
import type { ContentPreviewFieldsFragment, ContentStatus } from '@/gql/graphql';
import { formatTimeAgo } from '@/lib/format/relative-time';
import { AuthorHistory } from './author-history';
import { ReportSummary } from './report-summary';

const STATUS_LABELS: Record<ContentStatus, string> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REMOVED: 'Removed',
};
const STATUS_VARIANTS = { PENDING: 'neutral', APPROVED: 'success', REMOVED: 'danger' } as const;

export type PreviewPaneHandle = {
  /** Focuses the heading of the item, or the Preview region while the details load. */
  focus: () => void;
};

type PreviewPaneProps = {
  contentId: string;
  /** The action bar (task 7.2). Its controls are off while the item is not pending. */
  actions?: ReactNode;
  ref?: Ref<PreviewPaneHandle>;
};

/**
 * The details of one queue item: header, content, reports and author, then the action bar. Only
 * the details scroll, so the action bar stays at the bottom.
 */
export function PreviewPane({ contentId, actions, ref }: PreviewPaneProps) {
  const { data, error, refetch } = useQuery(CONTENT_PREVIEW_QUERY, {
    variables: { id: contentId },
  });
  // The ages count from the time the pane opened; a parent remounts it for another item.
  const [now] = useState(Date.now);
  const content = data?.content;
  const regionRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useImperativeHandle(
    ref,
    () => ({ focus: () => (headingRef.current ?? regionRef.current)?.focus() }),
    [],
  );

  function renderDetails() {
    if (content) return <ContentDetails content={content} now={now} headingRef={headingRef} />;
    if (error) {
      return (
        <ErrorState
          title="Couldn't load the report"
          description="Check your connection, then retry."
          // The query result gives a refetch error as `error`, and Apollo handles the rejection.
          onRetry={() => void refetch()}
        />
      );
    }
    if (content === null) {
      return (
        <EmptyState
          title="Report not found"
          description="It may no longer exist. Pick another report in the queue."
        />
      );
    }
    return <PreviewSkeleton />;
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <section
        ref={regionRef}
        aria-label="Preview"
        // Focusable, so the keyboard can scroll the text: the details have no controls.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto p-4 -outline-offset-2 md:p-6"
      >
        {renderDetails()}
      </section>
      {actions && (
        <fieldset
          disabled={content?.status !== 'PENDING'}
          className="min-w-0 border-t border-line px-4 py-3"
        >
          {actions}
        </fieldset>
      )}
    </div>
  );
}

function ContentDetails({
  content,
  now,
  headingRef,
}: {
  content: ContentPreviewFieldsFragment;
  now: number;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const { type, status, handledBy, author } = content;
  const TypeIcon = type === 'POST' ? FileText : MessageSquare;
  const statusText =
    status !== 'PENDING' && handledBy
      ? `${STATUS_LABELS[status]} by ${handledBy.username}`
      : STATUS_LABELS[status];

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-1 gap-y-2 text-xs text-fg-muted">
          {/*
           * Inline text: a flex box drops the spaces between its items, and screen readers then join
           * the words. pre-wrap keeps the space before the badge.
           */}
          <span className="min-w-0 break-words whitespace-pre-wrap">
            <TypeIcon className="mr-1 inline size-4 align-text-bottom" />
            <span>{CONTENT_TYPE_LABELS[type]}</span> <span aria-hidden="true">·</span>{' '}
            <span>{content.community.name}</span> <span aria-hidden="true">·</span>{' '}
            <span>{author.username}</span> <span aria-hidden="true">·</span>{' '}
            <time dateTime={content.createdAt}>
              Posted {formatTimeAgo(content.createdAt, now)}
            </time>{' '}
          </span>
          <Badge variant={STATUS_VARIANTS[status]} className="ml-auto">
            {statusText}
          </Badge>
        </div>
        {/* Enter on a queue row moves the focus here (task 8.1). */}
        <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold break-words">
          {type === 'POST' && content.title !== null
            ? content.title
            : `Comment by ${author.username}`}
        </h2>
        {content.parentTitle !== null && (
          <p className="text-sm break-words text-fg-muted">Reply to: {content.parentTitle}</p>
        )}
      </header>
      <p className="max-w-[70ch] text-base break-words whitespace-pre-wrap">{content.body}</p>
      <ReportSummary
        reportCount={content.reportCount}
        reasonCounts={content.reasonCounts}
        reports={content.reports}
        now={now}
      />
      <AuthorHistory author={author} now={now} />
    </div>
  );
}

/** The layout of the details with fixed sizes, so nothing moves much when they arrive. */
function PreviewSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <VisuallyHidden role="status">Loading the report</VisuallyHidden>
      <div className="flex flex-col gap-2">
        <div className="flex h-5 items-center justify-between gap-2">
          <Skeleton className="h-3 w-56 max-w-full" />
          <Skeleton className="h-5 w-16" />
        </div>
        <Skeleton className="h-6 w-3/4" />
      </div>
      <div className="flex max-w-[70ch] flex-col gap-2">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-2/3" />
      </div>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-5 w-48 max-w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-4 w-64 max-w-full" />
      </div>
    </div>
  );
}
