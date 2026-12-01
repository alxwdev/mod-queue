'use client';

import type { ApolloCache } from '@apollo/client';
import { useMutation, useQuery } from '@apollo/client/react';
import { Suspense, useRef, useState } from 'react';
import { z } from 'zod';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { VisuallyHidden } from '@/components/ui/visually-hidden';
import type { RemovalReasonFieldsFragment } from '@/gql/graphql';
import { useUrlState } from '@/lib/url/use-url-state';
import { ArchiveReasonDialog } from './archive-reason-dialog';
import { isReasonGone, REASON_GONE_MESSAGE } from './reason-errors';
import { ReasonFormDialog } from './reason-form-dialog';
import { ARCHIVE_REMOVAL_REASON_MUTATION, REMOVAL_REASONS_QUERY } from './removal-reasons.graphql';

type Reason = RemovalReasonFieldsFragment;

const searchParamsSchema = z.object({ archived: z.literal('1').optional() });
const SEARCH_PARAMS_DEFAULTS: z.output<typeof searchParamsSchema> = {};

const SKELETON_CARD_COUNT = 5;

function headingId(reasonId: string) {
  return `reason-${reasonId}`;
}

/** Takes a reason out of the stored active list; the list with the archived ones keeps it. */
function removeFromActiveList(cache: ApolloCache, reasonId: string) {
  cache.updateQuery(
    // Overwrite: a plain write warns that a shorter list can lose data.
    { query: REMOVAL_REASONS_QUERY, variables: { includeArchived: false }, overwrite: true },
    (data) =>
      data && { removalReasons: data.removalReasons.filter((reason) => reason.id !== reasonId) },
  );
}

/** The removal reasons screen: the list of the reasons, and the form that creates or edits one. */
export function ReasonsScreen() {
  // `reason` is null for a new one. The key changes each time the form opens, so it starts anew.
  const [form, setForm] = useState<{ key: number; open: boolean; reason: Reason | null }>({
    key: 0,
    open: false,
    reason: null,
  });
  const openerRef = useRef<HTMLElement | null>(null);

  function openForm(reason: Reason | null, opener: HTMLElement) {
    openerRef.current = opener;
    setForm(({ key }) => ({ key: key + 1, open: true, reason }));
  }

  return (
    <>
      <PageHeader
        title="Removal reasons"
        actions={
          <Button variant="primary" onClick={(event) => openForm(null, event.currentTarget)}>
            New reason
          </Button>
        }
      />
      {/* The list reads the URL (useSearchParams): the server renders the skeleton in its place. */}
      <Suspense fallback={<ReasonListSkeleton />}>
        <ReasonList onEdit={openForm} />
      </Suspense>
      <ReasonFormDialog
        key={form.key}
        open={form.open}
        reason={form.reason}
        onOpenChange={(open) => setForm((current) => ({ ...current, open }))}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          openerRef.current?.focus();
        }}
      />
    </>
  );
}

/** The "Show archived" switch, and the reasons with their loading, empty and error states. */
function ReasonList({ onEdit }: { onEdit: (reason: Reason, opener: HTMLElement) => void }) {
  const [params, setParams] = useUrlState(searchParamsSchema, {
    defaults: SEARCH_PARAMS_DEFAULTS,
  });
  const showArchived = params.archived !== undefined;
  const { data, previousData, error, refetch } = useQuery(REMOVAL_REASONS_QUERY, {
    variables: { includeArchived: showArchived },
  });
  // After a switch, the list on screen stays until the other one has loaded.
  const reasons = (data ?? previousData)?.removalReasons;
  const [archiveReason] = useMutation(ARCHIVE_REMOVAL_REASON_MUTATION);
  const toast = useToast();
  const [archiveDialog, setArchiveDialog] = useState<{ open: boolean; reason: Reason | null }>({
    open: false,
    reason: null,
  });
  // The Archive button that opened the dialog; null after the moderator confirmed.
  const openerRef = useRef<HTMLElement | null>(null);
  // After the moderator confirmed: the reasons whose card can get the focus, the best one first.
  const nextFocusIdsRef = useRef<string[]>([]);
  const emptyStateRef = useRef<HTMLHeadingElement>(null);

  function openArchiveDialog(reason: Reason, opener: HTMLElement) {
    openerRef.current = opener;
    setArchiveDialog({ open: true, reason });
  }

  async function archive(reason: Reason) {
    try {
      await archiveReason({
        variables: { id: reason.id },
        optimisticResponse: {
          archiveRemovalReason: { ...reason, archivedAt: new Date().toISOString() },
        },
        update: (cache) => removeFromActiveList(cache, reason.id),
      });
    } catch (archiveError) {
      // Apollo has dropped the optimistic response, so the reason is as it was.
      const isGone = isReasonGone(archiveError);
      toast.show({
        title: "Couldn't archive the reason.",
        description: isGone ? REASON_GONE_MESSAGE : "It's back in the list.",
        variant: 'danger',
        action: isGone ? undefined : { label: 'Retry', onClick: () => void archive(reason) },
      });
      return;
    }
    toast.show({ title: 'Reason archived', variant: 'success' });
  }

  function confirmArchive() {
    const { reason } = archiveDialog;
    if (!reason || !reasons) return;
    const index = reasons.findIndex(({ id }) => id === reason.id);
    const neighbour = reasons[index + 1] ?? reasons[index - 1];
    // The archived reason first: its card stays while the archived ones show.
    nextFocusIdsRef.current = neighbour ? [reason.id, neighbour.id] : [reason.id];
    openerRef.current = null;
    void archive(reason);
  }

  function focusAfterArchiveDialog(event: Event) {
    event.preventDefault();
    const card = nextFocusIdsRef.current
      .map((id) => document.getElementById(headingId(id)))
      .find((heading) => heading !== null);
    (openerRef.current ?? card ?? emptyStateRef.current)?.focus();
  }

  function renderReasons() {
    if (error) {
      return (
        <ErrorState
          title="Couldn't load the removal reasons"
          description="Check your connection, then retry."
          // The query result gives a refetch error as `error`, and Apollo handles the rejection.
          onRetry={() => void refetch()}
        />
      );
    }
    if (!reasons) return <ReasonCardsSkeleton />;
    if (reasons.length === 0) {
      return (
        <EmptyState
          title="No removal reasons"
          description="Moderators need a reason to remove a report. Add one with New reason."
          headingRef={emptyStateRef}
        />
      );
    }
    return (
      <ul aria-label="Removal reasons" className="flex flex-col gap-3">
        {reasons.map((reason) => (
          <ReasonCard
            key={reason.id}
            reason={reason}
            onEdit={(opener) => onEdit(reason, opener)}
            onArchive={(opener) => openArchiveDialog(reason, opener)}
          />
        ))}
      </ul>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Switch
        label="Show archived"
        checked={showArchived}
        onCheckedChange={(checked) =>
          // A history entry, like a filter of the queue: Back takes it back.
          setParams({ archived: checked ? '1' : undefined }, { history: 'push' })
        }
        className="self-start"
      />
      {renderReasons()}
      <ArchiveReasonDialog
        open={archiveDialog.open}
        title={archiveDialog.reason?.title ?? ''}
        onOpenChange={(open) => setArchiveDialog((current) => ({ ...current, open }))}
        onConfirm={confirmArchive}
        onCloseAutoFocus={focusAfterArchiveDialog}
      />
    </div>
  );
}

type ReasonCardProps = {
  reason: Reason;
  onEdit: (opener: HTMLElement) => void;
  onArchive: (opener: HTMLElement) => void;
};

function ReasonCard({ reason, onEdit, onArchive }: ReasonCardProps) {
  const isArchived = reason.archivedAt !== null;
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4 md:flex-row md:items-start md:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          {/* -1: the focus moves here after an archive. */}
          <h2
            id={headingId(reason.id)}
            tabIndex={-1}
            className="min-w-0 text-base font-medium wrap-anywhere"
          >
            {reason.title}
          </h2>
          {isArchived && <Badge>Archived</Badge>}
        </div>
        <p className="line-clamp-2 max-w-[70ch] text-sm wrap-anywhere text-fg-muted">
          {reason.messageTemplate}
        </p>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button
          size="sm"
          aria-label={`Edit ${reason.title}`}
          onClick={(event) => onEdit(event.currentTarget)}
        >
          Edit
        </Button>
        {!isArchived && (
          <Button
            size="sm"
            aria-label={`Archive ${reason.title}`}
            onClick={(event) => onArchive(event.currentTarget)}
          >
            Archive
          </Button>
        )}
      </div>
    </li>
  );
}

/** The list until it reads the URL: the sizes of its switch and its cards. */
function ReasonListSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-5 w-36" />
      <ReasonCardsSkeleton />
    </div>
  );
}

function ReasonCardsSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      <VisuallyHidden role="status">Loading the removal reasons</VisuallyHidden>
      {Array.from({ length: SKELETON_CARD_COUNT }, (_, index) => (
        <div
          key={index}
          className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4 md:flex-row md:justify-between"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-10 w-full max-w-[70ch]" />
          </div>
          <Skeleton className="h-8 w-36" />
        </div>
      ))}
    </div>
  );
}
