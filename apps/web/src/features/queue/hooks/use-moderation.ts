import {
  type ApolloCache,
  type ApolloClient,
  CombinedGraphQLErrors,
  type ErrorLike,
  type ObservableQuery,
} from '@apollo/client';
import { toErrorLike } from '@apollo/client/errors';
import { useApolloClient } from '@apollo/client/react';
import {
  type BanFormValues,
  type RemoveFormValues,
  toBanInput,
  toRemoveInput,
  UNDO_WINDOW_MS,
} from '@modqueue/shared';
import { useEffect, useMemo, useRef } from 'react';
import { z } from 'zod';
import { toastListOf, useToast } from '@/components/ui/toast';
import {
  APPROVE_CONTENT_MUTATION,
  BAN_AUTHOR_MUTATION,
  REMOVE_CONTENT_MUTATION,
  UNDO_MODERATION_MUTATION,
} from '@/features/queue/graphql/queue.graphql';
import { type UndoEntry, useUndoStack } from '@/features/queue/hooks/use-undo-stack';
import {
  evictQueueAggregates,
  readQueueItems,
  removeFromQueue,
  restoreToQueue,
} from '@/features/queue/lib/queue-cache';
import { REMOVAL_REASONS_QUERY } from '@/features/removal-reasons/removal-reasons.graphql';
import { useSettings } from '@/features/settings/use-settings';
import type {
  ContentStatus,
  ModerationPayloadFieldsFragment,
  QueueItemFieldsFragment,
  QueueQueryVariables,
  UndoModerationMutation,
} from '@/gql/graphql';
import { formatCount } from '@/lib/format/number';
import { useLayoutMode } from '@/lib/hooks/use-layout-mode';

type ModerationPayload = ModerationPayloadFieldsFragment;

export type ModerationResult =
  | { ok: true; batchId: string | null; results: ModerationPayload['results'] }
  | { ok: false; error: ErrorLike };

export type UndoResult = { ok: true; restoredIds: string[] } | { ok: false; error: ErrorLike };

type Command =
  | { kind: 'approve'; ids: readonly string[] }
  | { kind: 'remove'; ids: readonly string[]; values: RemoveFormValues }
  | { kind: 'ban'; ids: readonly string[]; values: BanFormValues };

// The batch id of the optimistic response; the server's results always carry a real one or null.
const OPTIMISTIC_BATCH_ID = 'optimistic';

const statusAfter: Record<Command['kind'], ContentStatus> = {
  approve: 'APPROVED',
  remove: 'REMOVED',
  ban: 'REMOVED',
};

// The API refuses these undos for good, so a retry cannot help.
const undoRefusals: Record<string, string> = {
  UNDO_EXPIRED: `The ${UNDO_WINDOW_MS / 60_000}-minute undo window has passed.`,
  FORBIDDEN: 'Only the moderator who made it can undo it.',
  NOT_FOUND: 'It was already undone.',
};

const listFormat = new Intl.ListFormat('en-US');

function optimisticPayload(command: Command): ModerationPayload {
  // The cache needs the type names to store the objects; the generated types leave them out.
  const payload = {
    __typename: 'ModerationPayload',
    batchId: OPTIMISTIC_BATCH_ID,
    results: command.ids.map((contentId) => ({
      __typename: 'ModerationItemResult',
      contentId,
      outcome: 'APPLIED' as const,
      handledBy: null,
      content: { __typename: 'Content', id: contentId, status: statusAfter[command.kind] },
    })),
  };
  return payload;
}

// Runs for the optimistic response (every item APPLIED) and again for the server's results.
function updateQueue(
  cache: ApolloCache,
  payload: ModerationPayload | undefined,
  snapshots: readonly QueueItemFieldsFragment[],
) {
  if (!payload) return;
  removeFromQueue(
    cache,
    payload.results
      .filter((result) => result.outcome !== 'NOT_FOUND')
      .map((result) => result.contentId),
    snapshots,
    new Date(),
  );
  if (payload.batchId !== OPTIMISTIC_BATCH_ID) evictQueueAggregates(cache);
}

/**
 * Loads the count of the navigation badge again after every action and undo. By default, Apollo
 * does not do it while a request for the count is in flight (its answer can be from before the
 * action) and after one that failed.
 */
function refetchPendingCount(query: ObservableQuery) {
  if (query.queryName !== 'QueuePendingCount') return;
  // Not `refetch()`, which lets an older request answer later. The error link reports an error.
  void query.reobserve({ fetchPolicy: 'network-only' });
}

// With the app's error policy ('none'), a mutation without data rejects; the type allows `undefined`
// because a client can set another policy.
function dataOf<T>(data: T | undefined): T {
  if (data === undefined) throw new Error('The mutation returned no data.');
  return data;
}

async function sendCommand(
  client: ApolloClient,
  command: Command,
  snapshots: readonly QueueItemFieldsFragment[],
): Promise<ModerationPayload> {
  const contentIds = [...command.ids];
  const optimistic = optimisticPayload(command);
  switch (command.kind) {
    case 'approve': {
      const { data } = await client.mutate({
        mutation: APPROVE_CONTENT_MUTATION,
        variables: { input: { contentIds } },
        optimisticResponse: { approveContent: optimistic },
        update: (cache, result) => updateQueue(cache, result.data?.approveContent, snapshots),
        onQueryUpdated: refetchPendingCount,
      });
      return dataOf(data).approveContent;
    }
    case 'remove': {
      const { data } = await client.mutate({
        mutation: REMOVE_CONTENT_MUTATION,
        variables: { input: toRemoveInput(contentIds, command.values) },
        optimisticResponse: { removeContent: optimistic },
        update: (cache, result) => updateQueue(cache, result.data?.removeContent, snapshots),
        onQueryUpdated: refetchPendingCount,
      });
      return dataOf(data).removeContent;
    }
    case 'ban': {
      const { data } = await client.mutate({
        mutation: BAN_AUTHOR_MUTATION,
        variables: { input: toBanInput(contentIds, command.values) },
        optimisticResponse: { banAuthor: optimistic },
        update: (cache, result) => updateQueue(cache, result.data?.banAuthor, snapshots),
        onQueryUpdated: refetchPendingCount,
      });
      return dataOf(data).banAuthor;
    }
  }
}

function optimisticUndo(entry: UndoEntry): UndoModerationMutation {
  // The snapshots are cache objects with their type names; a spread keeps them.
  const data = {
    undoModeration: {
      __typename: 'UndoPayload',
      batchId: OPTIMISTIC_BATCH_ID,
      restored: entry.items.map((item) => ({ ...item, status: 'PENDING' as const })),
    },
  };
  return data;
}

function successLabel(
  kind: Command['kind'],
  appliedCount: number,
  items: readonly QueueItemFieldsFragment[],
) {
  if (kind === 'ban') {
    const authors = new Map(items.map((item) => [item.author.id, item.author.username]));
    const [onlyAuthor] = authors.values();
    return authors.size === 1 && onlyAuthor
      ? `Banned ${onlyAuthor}`
      : `Banned ${formatCount(authors.size, 'author')}`;
  }
  const verb = kind === 'approve' ? 'Approved' : 'Removed';
  return appliedCount === 1 ? verb : `${verb} ${formatCount(appliedCount, 'item')}`;
}

function failureTitle({ kind, ids }: Command) {
  const items = formatCount(ids.length, 'item');
  if (kind === 'ban')
    return `Couldn't ban the ${ids.length === 1 ? 'author' : 'authors'} of ${items}.`;
  return `Couldn't ${kind} ${items}.`;
}

function alreadyHandledMessage(results: ModerationPayload['results']) {
  const count = formatCount(results.length, 'item');
  const verb = results.length === 1 ? 'was' : 'were';
  const usernames = results.map((result) => result.handledBy?.username);
  // An item can be handled without an action that names a moderator (`handledBy` is null).
  const by = usernames.every((username) => username !== undefined)
    ? ` by ${listFormat.format(new Set(usernames))}`
    : '';
  return `${count} ${verb} already handled${by}.`;
}

function errorCode(error: unknown) {
  if (!CombinedGraphQLErrors.is(error)) return undefined;
  return String(error.errors[0]?.extensions?.code);
}

const fieldErrorsSchema = z.record(z.string(), z.array(z.string()));

/**
 * The fields and messages of input that the API refuses (`BAD_USER_INPUT`), such as a removal
 * reason that another moderator archived: a retry with the same input fails the same way.
 */
function refusedInput(error: unknown) {
  if (errorCode(error) !== 'BAD_USER_INPUT' || !CombinedGraphQLErrors.is(error)) return undefined;
  const fieldErrors = fieldErrorsSchema.safeParse(error.errors[0]?.extensions?.fieldErrors).data;
  return {
    fields: Object.keys(fieldErrors ?? {}),
    message:
      Object.values(fieldErrors ?? {})
        .flat()
        .join(' ') || error.errors[0]?.message,
  };
}

type ModerationContext = {
  client: ApolloClient;
  toast: ReturnType<typeof useToast>;
  undoStack: Pick<ReturnType<typeof useUndoStack>, 'push' | 'take'>;
  /**
   * How the success toast says to undo: Z, Ctrl + Z with single-key shortcuts off, or the button on
   * a phone.
   */
  undoHint: string;
  /** A ref: an undo from an older toast must restore into the list on screen now. */
  queueVariables: { readonly current: QueueQueryVariables };
  /** A ref, as `queueVariables`. */
  onToastUndo: { readonly current: ToastUndoHandler | undefined };
};

type ToastUndoHandler = (restoredIds: string[], focused: Element | null) => void;

// Module functions, not hook callbacks: a Retry calls the function that showed it.

async function undoEntry(context: ModerationContext, entry: UndoEntry): Promise<UndoResult> {
  const { client, toast } = context;
  try {
    const { data } = await client.mutate({
      mutation: UNDO_MODERATION_MUTATION,
      variables: { batchId: entry.batchId },
      // From the snapshots, not the cache: `gc()` dropped the items that no list holds.
      optimisticResponse: optimisticUndo(entry),
      update: (cache, result) => {
        if (!result.data) return;
        const { batchId, restored } = result.data.undoModeration;
        restoreToQueue(cache, context.queueVariables.current, restored, new Date());
        // The mod log can be on screen: the toast of an action stays open on the other screens.
        if (batchId !== OPTIMISTIC_BATCH_ID) evictQueueAggregates(cache);
      },
      onQueryUpdated: refetchPendingCount,
    });
    const restoredIds = dataOf(data).undoModeration.restored.map((item) => item.id);
    const verb = restoredIds.length === 1 ? 'is' : 'are';
    toast.show({
      title: 'Undone',
      description: `${formatCount(restoredIds.length, 'item')} ${verb} back in the queue.`,
      variant: 'success',
    });
    return { ok: true, restoredIds };
  } catch (error) {
    const refusal = undoRefusals[errorCode(error) ?? ''];
    toast.show({
      title: `Couldn't undo "${entry.label}".`,
      description: refusal ?? 'Check your connection, then retry.',
      variant: 'danger',
      action: refusal
        ? undefined
        : { label: 'Retry', onClick: () => void undoEntry(context, entry) },
    });
    return { ok: false, error: toErrorLike(error) };
  }
}

function undoBatch(context: ModerationContext, batchId: string) {
  // Nothing to do when Z undid the batch already, or the moderator changed.
  const entry = context.undoStack.take(batchId);
  if (!entry) return;
  // Radix moves the focus from the toast, which closes now, to the list of toasts.
  const focused = toastListOf(document.activeElement) ?? document.activeElement;
  void undoEntry(context, entry).then((result) => {
    if (result.ok) context.onToastUndo.current?.(result.restoredIds, focused);
  });
}

async function runCommand(context: ModerationContext, command: Command): Promise<ModerationResult> {
  const { client, toast } = context;
  // Before the mutation: its optimistic response takes the items out of the lists, and `gc()`
  // drops them from the cache after the response.
  const snapshots = readQueueItems(client.cache, command.ids);
  let payload: ModerationPayload;
  try {
    payload = await sendCommand(client, command, snapshots);
  } catch (error) {
    const refusal = refusedInput(error);
    if (refusal?.fields.includes('removalReasonId')) {
      // The dialog reads the reasons from the cache: without the archived one, it cannot be chosen
      // again. The error link reports a failure.
      client
        .query({ query: REMOVAL_REASONS_QUERY, fetchPolicy: 'network-only' })
        .catch(() => undefined);
    }
    // Apollo has dropped the optimistic layer, so the items are in the lists again.
    toast.show({
      title: failureTitle(command),
      description:
        refusal?.message ??
        (command.ids.length === 1 ? "It's back in the queue." : "They're back in the queue."),
      variant: 'danger',
      action: refusal
        ? undefined
        : { label: 'Retry', onClick: () => void runCommand(context, command) },
    });
    return { ok: false, error: toErrorLike(error) };
  }

  const { batchId, results } = payload;
  const appliedIds = new Set(
    results.filter((result) => result.outcome === 'APPLIED').map((result) => result.contentId),
  );
  if (batchId !== null && appliedIds.size > 0) {
    const items = snapshots.filter((item) => appliedIds.has(item.id));
    const label = successLabel(command.kind, appliedIds.size, items);
    context.undoStack.push({ batchId, items, label });
    toast.show({
      title: label,
      description: context.undoHint,
      variant: 'success',
      action: { label: 'Undo', onClick: () => undoBatch(context, batchId) },
    });
  }

  const alreadyHandled = results.filter((result) => result.outcome === 'ALREADY_HANDLED');
  if (alreadyHandled.length > 0) {
    toast.show({ title: alreadyHandledMessage(alreadyHandled), variant: 'warning' });
  }

  const notFoundIds = results
    .filter((result) => result.outcome === 'NOT_FOUND')
    .map((result) => result.contentId);
  if (notFoundIds.length > 0 && process.env.NODE_ENV === 'development') {
    // The API does not know the items (a demo reset, or reported in the future): nothing to tell.
    console.warn('Moderation skipped items that do not exist:', notFoundIds);
  }

  return { ok: true, batchId, results };
}

/**
 * Approves, removes and bans queue items optimistically, with toasts, Retry and an undo stack;
 * undo puts the items back into the queue list of `queueVariables`. After an Undo in a toast has
 * restored items, `onToastUndo` gets their ids and the element that had the focus at the click.
 */
export function useModeration({
  queueVariables,
  onToastUndo,
}: {
  queueVariables: QueueQueryVariables;
  onToastUndo?: ToastUndoHandler;
}) {
  const client = useApolloClient();
  const toast = useToast();
  const { shortcutsEnabled } = useSettings();
  // A phone has no Z key (B8). The layout, not the pointer: a tablet with a touch screen can
  // have a keyboard, and the item sheet takes the keys there.
  const isPhone = useLayoutMode() === 'phone';
  // Ctrl + Z is not a single key: the setting leaves it on.
  const undoHint = isPhone
    ? 'Select Undo to revert.'
    : shortcutsEnabled
      ? 'Press Z to undo.'
      : 'Press Ctrl+Z to undo.';
  const { canUndo, push, pop, take } = useUndoStack();

  const queueVariablesRef = useRef(queueVariables);
  const onToastUndoRef = useRef(onToastUndo);
  useEffect(() => {
    queueVariablesRef.current = queueVariables;
    onToastUndoRef.current = onToastUndo;
  });
  // The actions without a response yet: a batch joins the undo stack only with the response.
  const inFlightRef = useRef(new Set<Promise<ModerationResult>>());

  return useMemo(() => {
    const context: ModerationContext = {
      client,
      toast,
      undoStack: { push, take },
      undoHint,
      queueVariables: queueVariablesRef,
      onToastUndo: onToastUndoRef,
    };
    function track(command: Command) {
      const running = runCommand(context, command);
      const inFlight = inFlightRef.current;
      inFlight.add(running);
      const forget = () => inFlight.delete(running);
      void running.then(forget, forget);
      return running;
    }
    return {
      approve: (ids: readonly string[]) => track({ kind: 'approve', ids }),
      remove: (ids: readonly string[], values: RemoveFormValues) =>
        track({ kind: 'remove', ids, values }),
      ban: (ids: readonly string[], values: BanFormValues) => track({ kind: 'ban', ids, values }),
      undoLast: async (): Promise<UndoResult | null> => {
        // `z` right after `a` undoes that approve, not the action before it: wait for its batch.
        await Promise.allSettled(inFlightRef.current);
        const entry = pop();
        return entry ? undoEntry(context, entry) : null;
      },
      canUndo,
    };
  }, [client, toast, push, pop, take, undoHint, canUndo]);
}
