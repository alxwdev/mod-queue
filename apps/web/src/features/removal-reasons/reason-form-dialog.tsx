'use client';

import type { ApolloCache, Reference } from '@apollo/client';
import { useMutation } from '@apollo/client/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  formatBanDuration,
  removalReasonSchema,
  TEMPLATE_PLACEHOLDERS,
  type TemplatePlaceholder,
} from '@modqueue/shared';
import { useId } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { MessagePreview } from '@/features/moderation-form/message-preview';
import type { RemovalReasonFieldsFragment, RemovalReasonInput } from '@/gql/graphql';
import { isReasonGone, readFieldErrors, REASON_GONE_MESSAGE } from './reason-errors';
import {
  CREATE_REMOVAL_REASON_MUTATION,
  UPDATE_REMOVAL_REASON_MUTATION,
} from './removal-reasons.graphql';

const PLACEHOLDER_HELP: Record<TemplatePlaceholder, string> = {
  username: 'the name of the author',
  community: 'the name of the community',
  reason: 'the title of this reason',
  duration: 'the length of a ban; a removal leaves it as it is',
};

const SAMPLE_VARS = {
  username: 'sample_user',
  community: 'Home Gardening',
  duration: formatBanDuration(7),
};

/** Puts a new reason at the end of every stored list, as the API orders it. */
function addToLists(cache: ApolloCache, reason: RemovalReasonFieldsFragment) {
  cache.modify<{ removalReasons: Reference[] }>({
    fields: {
      removalReasons(existing, { toReference }) {
        const reference = toReference(reason);
        return reference ? [...existing, reference] : existing;
      },
    },
  });
}

type ReasonFormDialogProps = {
  open: boolean;
  /** The reason to edit, or null for a new one. The fields take it once: a change needs a `key`. */
  reason: RemovalReasonFieldsFragment | null;
  onOpenChange: (open: boolean) => void;
  /** Moves the focus when the dialog has closed. */
  onCloseAutoFocus: (event: Event) => void;
};

/** The dialog that creates or edits a removal reason; it stays open until the server answers. */
export function ReasonFormDialog({
  open,
  reason,
  onOpenChange,
  onCloseAutoFocus,
}: ReasonFormDialogProps) {
  const formId = useId();
  const helpId = useId();
  const helpHeadingId = useId();
  const toast = useToast();
  const [createReason] = useMutation(CREATE_REMOVAL_REASON_MUTATION, {
    update: (cache, { data }) => {
      if (data) addToLists(cache, data.createRemovalReason);
    },
  });
  const [updateReason] = useMutation(UPDATE_REMOVAL_REASON_MUTATION);
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RemovalReasonInput>({
    resolver: zodResolver(removalReasonSchema),
    defaultValues: {
      title: reason?.title ?? '',
      messageTemplate: reason?.messageTemplate ?? '',
    },
    mode: 'onTouched',
  });
  const [title, messageTemplate] = useWatch({ control, name: ['title', 'messageTemplate'] });

  function showError(error: unknown) {
    const fieldErrors = readFieldErrors(error);
    const invalidFields = (['title', 'messageTemplate'] as const).filter(
      (name) => fieldErrors[name] !== undefined,
    );
    for (const [index, name] of invalidFields.entries()) {
      setError(name, { message: fieldErrors[name]?.join(' ') }, { shouldFocus: index === 0 });
    }
    if (invalidFields.length > 0) return;
    setError('root', {
      message: isReasonGone(error)
        ? REASON_GONE_MESSAGE
        : "Couldn't save the reason. Check your connection, then try again.",
    });
  }

  async function save(input: RemovalReasonInput) {
    try {
      if (reason) await updateReason({ variables: { id: reason.id, input } });
      else await createReason({ variables: { input } });
    } catch (error) {
      showError(error);
      return;
    }
    onOpenChange(false);
    toast.show({ title: reason ? 'Reason saved' : 'Reason created', variant: 'success' });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        // The server can still refuse the values, and then the form shows why.
        if (!isSubmitting) onOpenChange(nextOpen);
      }}
      title={reason ? 'Edit reason' : 'New reason'}
      size="lg"
      onCloseAutoFocus={onCloseAutoFocus}
      footer={
        <>
          {errors.root && (
            <p role="alert" className="w-full text-sm text-danger">
              {errors.root.message}
            </p>
          )}
          <Button
            type="submit"
            form={formId}
            variant="primary"
            loading={isSubmitting}
            // On phone the footer is the bottom bar of the full-screen dialog.
            className="max-md:h-11 max-md:flex-1"
          >
            {reason ? 'Save' : 'Create reason'}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event) => {
          // Enter in the title submits also while the request is on its way and while the dialog
          // fades out: the same form must not be sent again.
          if (!open || isSubmitting) event.preventDefault();
          else void handleSubmit(save)(event);
        }}
        className="flex flex-col gap-5"
      >
        {/* Controllers: RHF focuses the first invalid field in the order of registration. */}
        <Controller
          control={control}
          name="title"
          render={({ field, fieldState: { error } }) => (
            <Field label="Title" error={error?.message}>
              <Input autoComplete="off" {...field} />
            </Field>
          )}
        />
        {/* Side by side from md: the preview stays in view while the moderator types. */}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 md:gap-4">
          <div className="flex flex-col gap-3">
            <Controller
              control={control}
              name="messageTemplate"
              render={({ field, fieldState: { error } }) => (
                <Field label="Message template" error={error?.message}>
                  <Textarea rows={6} aria-describedby={helpId} {...field} />
                </Field>
              )}
            />
            <div className="flex flex-col gap-1">
              <h3 id={helpHeadingId} className="text-sm font-medium">
                Placeholders
              </h3>
              <ul
                id={helpId}
                aria-labelledby={helpHeadingId}
                className="flex flex-col gap-1 text-xs text-fg-muted"
              >
                {TEMPLATE_PLACEHOLDERS.map((name) => (
                  <li key={name}>
                    <code className="font-mono text-fg">{`{{${name}}}`}</code>:{' '}
                    {PLACEHOLDER_HELP[name]}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <MessagePreview
            message={messageTemplate}
            vars={{ ...SAMPLE_VARS, reason: title.trim() || undefined }}
            isBulk={false}
          />
        </div>
      </form>
    </Dialog>
  );
}
